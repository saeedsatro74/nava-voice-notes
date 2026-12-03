import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../worker/index.mjs';
const origin='https://nava.test',key='test-gemini-secret-key-not-a-real-key',model='gemini-3.5-flash-lite';
const headers={origin,'oai-authenticated-user-id':'owner'};
const generated=text=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text}]}}]});
const connect=(values={},extraHeaders={})=>new Request(origin+'/api/gemini/connect',{method:'POST',headers:{...headers,'content-type':'application/json',...extraHeaders},body:JSON.stringify({apiKey:key,model,...values})});
function audio({type='audio/webm',apiKey=key,modelName=model}={}){const data=new FormData();data.append('file',new Blob(['actual-audio-bytes'],{type}),'note.webm');data.append('provider','gemini');data.append('apiKey',apiKey);data.append('model',modelName);return new Request(origin+'/api/transcribe',{method:'POST',headers,body:data});}
test('connection runs a genuine model request and never echoes the key',async()=>{
 let calls=0;
 const app=createApp({},async(url,options)=>{
  calls++;assert.equal(url,`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`);
  assert.ok(!url.includes(key));assert.equal(options.headers['x-goog-api-key'],key);
  const body=JSON.parse(options.body);assert.match(body.contents[0].parts[0].text,/connection test/);
  return generated('OK');
 });
 const response=await app.fetch(connect());assert.equal(response.status,200);const body=await response.text();
 assert.equal(JSON.parse(body).connected,true);assert.equal(JSON.parse(body).model,model);assert.ok(!body.includes(key));assert.equal(calls,1);
});
test('field presence never counts as a successful connection',async()=>{
 const app=createApp({},async()=>Response.json({candidates:[]}));
 const response=await app.fetch(connect());assert.equal(response.status,422);assert.notEqual((await response.json()).connected,true);
});
test('auth, origin and input validation reject before any Google request',async()=>{
 let calls=0;const app=createApp({},()=>{calls++;throw Error('must not run');});
 assert.equal((await app.fetch(connect({}, {'oai-authenticated-user-id':''}))).status,401);
 assert.equal((await app.fetch(connect({}, {origin:'https://other.test'}))).status,403);
 assert.equal((await app.fetch(connect({apiKey:'short'}))).status,400);
 assert.equal((await app.fetch(connect({model:'https://other.test/collect'}))).status,400);
 assert.equal((await app.fetch(connect({model:'gemini-model?key=leak'}))).status,400);assert.equal(calls,0);
 assert.equal((await app.fetch(connect({apiKey:'x'.repeat(5000)}))).status,413);assert.equal(calls,0);
});
test('API key, permissions, model and quota errors are actionable without reflecting provider secrets',async()=>{
 for(const [status,reason,error] of [[400,'API_KEY_INVALID','gemini_invalid_key'],[403,'API_KEY_SERVICE_BLOCKED','gemini_permission'],[404,null,'gemini_model'],[429,null,'gemini_quota'],[500,null,'gemini_provider_error']]){
  const app=createApp({},async()=>Response.json({error:{message:'do not echo '+key,details:[{reason}]}},{status}));
  const response=await app.fetch(connect());const body=await response.text();assert.equal(JSON.parse(body).error,error);assert.ok(!body.includes(key));assert.notEqual(JSON.parse(body).connected,true);
 }
});
test('audio is sent to Google with the tested model and faithful Persian transcription instructions',async()=>{
 const app=createApp({},async(url,options)=>{
  assert.equal(url,`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`);
  assert.equal(options.headers['x-goog-api-key'],key);const body=JSON.parse(options.body);
  assert.match(body.contents[0].parts[0].text,/فقط گفتار واقعاً شنیده‌شده/);
  assert.match(body.contents[0].parts[0].text,/خلاصه/);
  const inline=body.contents[0].parts[1].inlineData;
  assert.equal(inline.mimeType,'audio/webm');assert.equal(Buffer.from(inline.data,'base64').toString(),'actual-audio-bytes');
  return generated('فردا عکس چیلر صفحهٔ محصولات را عوض کنم.');
 });
 const response=await app.fetch(audio());assert.equal(response.status,200);assert.deepEqual(await response.json(),{text:'فردا عکس چیلر صفحهٔ محصولات را عوض کنم.',engine:'gemini',model});
});
test('normalizes iPhone MIME types and does not fall back to OpenAI',async()=>{
 let calls=0;const app=createApp({},async(url,options)=>{calls++;assert.ok(url.startsWith('https://generativelanguage.googleapis.com/'));assert.equal(JSON.parse(options.body).contents[0].parts[1].inlineData.mimeType,'audio/m4a');return Response.json({error:{}},{status:429});});
 assert.equal((await app.fetch(audio({type:'audio/mp4'}),{OPENAI_API_KEY:'unused-key'})).status,429);assert.equal(calls,1);
});
test('missing credentials and invalid audio are not sent upstream',async()=>{
 let calls=0;const app=createApp({},()=>{calls++;});
 assert.equal((await app.fetch(audio({apiKey:''}))).status,400);
 assert.equal((await app.fetch(audio({type:'text/plain'}))).status,400);assert.equal(calls,0);
});
test('handles empty audio results, reported garbage and truncated responses without claiming success',async()=>{
 for(const response of [generated(''),generated('e-----e-----e------e------e-------'),Response.json({candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:'متن ناقص'}]}}]})]){
  const app=createApp({},async()=>response);assert.equal((await app.fetch(audio())).status,422);
 }
});
test('connection outage and failed connect release the per-user lock for retry',async()=>{
 let calls=0;const app=createApp({},async()=>{if(++calls===1)throw Error('network');return generated('OK');});
 assert.equal((await app.fetch(connect())).status,502);assert.equal((await app.fetch(connect())).status,200);
});
