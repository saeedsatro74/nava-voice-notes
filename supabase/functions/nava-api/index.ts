import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { createApp } from './core.mjs';
const origins=new Set(['https://nava-voice-notes.vercel.app','http://localhost:4173','http://127.0.0.1:4173']);
const app=createApp({},fetch,{requireIdentity:true,allowOpenAI:false,maxAudioBytes:4*1024*1024});
function json(value,status=200){return Response.json(value,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});}
async function bounded(req,max){const reader=req.body?.getReader();if(!reader)throw Error('empty');let size=0;const chunks=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw RangeError('size');}chunks.push(value);}return new Blob(chunks);}
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 const headers={'access-control-allow-origin':origins.has(origin)?origin:'https://nava-voice-notes.vercel.app','access-control-allow-headers':'authorization, apikey, content-type, x-client-info','access-control-allow-methods':'GET,POST,DELETE,OPTIONS',vary:'Origin'};
 const reply=(response)=>{for(const [key,value]of Object.entries(headers))response.headers.set(key,value);return response;};
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(origin&&!origins.has(origin))return reply(json({error:'invalid_origin',message:'آدرس سایت مجاز نیست.'},403));
 try{
  const token=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'');if(!token)return reply(json({error:'sign_in_required',message:'وارد حسابت شو.'},401));
  const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error}=await admin.auth.getUser(token);if(error||!user||user.is_anonymous)return reply(json({error:'sign_in_required',message:'نشست ورود منقضی شده؛ دوباره وارد شو.'},401));
  const route=new URL(req.url).pathname.split('/nava-api')[1]||'';
  const stored=async()=>{const {data,error}=await admin.rpc('nava_key_get',{p_user_id:user.id});if(error)throw Error('vault');return data;};
  if(route==='/connection'&&req.method==='GET'){const key=await stored();return reply(json({stored:!!key,model:key?.model||null,testedAt:key?.testedAt||null}));}
  if(route==='/connection'&&req.method==='DELETE'){const {error}=await admin.rpc('nava_key_delete',{p_user_id:user.id});if(error)throw Error('vault');return reply(json({deleted:true}));}
  if(route==='/api/gemini/connect'&&req.method==='POST'){
   const blob=await bounded(req,4096);let body;try{body=JSON.parse(await blob.text());}catch{return reply(json({error:'invalid_request',message:'اطلاعات کلید خوانده نشد.'},400));}
   const saved=!body.apiKey?await stored():null;const key=body.apiKey||saved?.apiKey;
   const response=await app.fetch(new Request('https://nava.internal/api/gemini/connect',{method:'POST',headers:{origin:'https://nava.internal','oai-authenticated-user-id':user.id,'content-type':'application/json'},body:JSON.stringify({apiKey:key,model:body.model||saved?.model})}));
   if(!response.ok)return reply(response);const result=await response.json();
   if(body.remember!==false){const {error}=await admin.rpc('nava_key_set',{p_user_id:user.id,p_api_key:key,p_model:result.model});if(error)return reply(json({error:'vault_unavailable',message:'تست موفق بود ولی ذخیرهٔ امن کلید انجام نشد؛ دوباره تلاش کن.'},503));}
   if(body.remember===false){const {error}=await admin.rpc('nava_key_delete',{p_user_id:user.id});if(error)throw Error('vault');}
   return reply(json({...result,stored:body.remember!==false}));
  }
  if(route==='/api/transcribe'&&req.method==='POST'){
   const raw=await bounded(req,4*1024*1024+65536);const form=await new Response(raw,{headers:{'content-type':req.headers.get('content-type')||''}}).formData();
   if(!form.get('apiKey')){const key=await stored();if(!key)return reply(json({error:'gemini_not_connected',message:'یک‌بار کلید Gemini را در حسابت ذخیره کن.'},400));form.set('apiKey',key.apiKey);form.set('model',key.model);}
   form.set('provider','gemini');return reply(await app.fetch(new Request('https://nava.internal/api/transcribe',{method:'POST',headers:{origin:'https://nava.internal','oai-authenticated-user-id':user.id},body:form})));
  }
  return reply(json({error:'not_found'},404));
 }catch(error){return reply(json({error:error instanceof RangeError?'audio_too_large':'cloud_unavailable',message:error instanceof RangeError?'فایل بزرگ‌تر از حد مجاز است.':'ارتباط با بخش خصوصی حساب انجام نشد؛ دوباره تلاش کن.'},error instanceof RangeError?413:503));}
});
