'use strict';
const GeminiConnection=(()=>{
 const sessionKey='nava-gemini-session-v1';
 let active=null,testing=false,revision=0,controller=null;
 const modelDefault='gemini-3.5-flash-lite';
 const cloud=()=>!!globalThis.NavaCloud?.enabled();
 const validModel=m=>/^gemini-[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}$/.test(m);
 const failureMessages={invalid_origin:'آدرس صفحه و API هم‌خوانی ندارند؛ سایت را با آدرس اصلی باز کن و دوباره تست کن.',sign_in_required:'ورود به سایت نیاز به تمدید دارد.',busy:'درخواست قبلی هنوز تمام نشده؛ چند لحظه بعد تست کن.',gemini_invalid_key:'کلید معتبر نیست یا منقضی شده است.',gemini_permission:'Google دسترسی پروژه، محدودیت کلید یا منطقهٔ سرور را نپذیرفت.',gemini_model:'مدل برای این کلید در دسترس نیست؛ نام مدل را تغییر بده.',gemini_quota:'سهمیهٔ پروژه کافی نیست یا محدودیت تعداد درخواست فعال است.',gemini_unavailable:'سرور نتوانست به Google وصل شود؛ کمی بعد دوباره تست کن.'};
 function diagnostic(status,code){$('geminiDiagnostic').hidden=false;$('geminiDiagnostic').textContent=`HTTP ${status} · ${code}`;}
 function safeFailure(data,status,key){const code=typeof data?.error==='string'?data.error:'';const known=failureMessages[code];const message=typeof data?.message==='string'?data.message:'';return message&&!message.includes(key)&&message.length<500?message:known||(status===404?'مسیر API پیدا نشد؛ استقرار سایت را بررسی کن.':`تست اتصال موفق نشد (HTTP ${status}).`);}
 function emit(){window.dispatchEvent(new Event('gemini-connection-change'));render();}
 function clearSession(){try{sessionStorage.removeItem(sessionKey);}catch{}}
 function render(){
  const connected=!!active;
  $('connectionLabel').textContent=connected?'Gemini متصل':'اتصال Gemini';
  $('connectionBtn').classList.toggle('connected',connected);
  $('geminiCurrent').hidden=!connected;
  if(connected)$('geminiCurrent').textContent=`متصل به ${active.model} · تست واقعی موفق`;
  $('disconnectGemini').hidden=!connected;
  $('connectGemini').disabled=testing;
  $('connectGemini').innerHTML=icons(testing?'loader':'check')+(testing?'در حال تست…':'تست API');
  $('connectGemini').classList.toggle('spin',testing);
  $('geminiKey').disabled=testing;$('geminiModel').disabled=testing;$('rememberGemini').disabled=testing;
 }
 function persistConnection(){
  clearSession();
  if(cloud())return;
  if(active&&$('rememberGemini').checked){try{sessionStorage.setItem(sessionKey,JSON.stringify({apiKey:active.apiKey,model:active.model}));}catch{$('geminiStatus').textContent='اتصال برقرار است؛ مرورگر اجازهٔ به‌خاطر سپردن کلید را نداد. کلید فقط در حافظهٔ این صفحه می‌ماند.';}}
 }
 function invalidate(message='اتصال نیاز به تست دوباره دارد.'){active=null;revision++;clearSession();$('geminiStatus').textContent=message;$('geminiStatus').dataset.state='error';emit();}
 function open(){
  if(recording()||requestingMic||converting){toast('ابتدا ضبط یا تبدیل فعلی را تمام کن.');return;}
  $('geminiDialog').showModal();render();
 }
 async function connect({apiKey,model,remember,saved=false}){
  if(testing)return;
  if(!(cloud()&&remember&&(saved||active?.stored)&&!apiKey)&&(typeof apiKey!=='string'||apiKey.trim().length<20||apiKey.length>512||/\s/.test(apiKey.trim()))){$('geminiStatus').textContent='کلید کامل Google AI Studio را وارد کن.';$('geminiStatus').dataset.state='error';$('geminiKey').focus();return;}
  if(!validModel(model)){$('geminiStatus').textContent='نام مدل باید با gemini- شروع شود و فاصله نداشته باشد.';$('geminiStatus').dataset.state='error';return;}
  active=null;clearSession();const current=++revision;testing=true;controller=new AbortController();emit();
  $('geminiDiagnostic').hidden=true;
  $('geminiStatus').textContent='در حال ارسال درخواست تست واقعی به Google…';$('geminiStatus').dataset.state='pending';
  const timeout=setTimeout(()=>controller?.abort(),30000);
  try{
   const response=await (cloud()?NavaCloud.request.bind(NavaCloud):fetch)('/api/gemini/connect',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({apiKey:apiKey.trim(),model,remember}),signal:controller.signal});
   let data;try{data=await response.json();}catch{diagnostic(response.status,'invalid_response');throw Error(`پاسخ API خوانده نشد (HTTP ${response.status})؛ آدرس سایت و استقرار سرور را بررسی کن.`);}
   const code=typeof data?.error==='string'&&/^[a-z_]{1,60}$/.test(data.error)?data.error:'unexpected_response';
   diagnostic(response.status,response.ok&&data.connected===true&&data.model===model?'connected':code);
   if(!response.ok)throw Error(safeFailure(data,response.status,apiKey.trim()));
   if(data.connected!==true||data.model!==model)throw Error('پاسخ API، اتصال و مدل انتخاب‌شده را تأیید نکرد؛ سایت را تازه‌سازی کن.');
   if(current!==revision)return;
   active={apiKey:cloud()&&data.stored?'':apiKey.trim(),model,stored:!!data.stored};$('rememberGemini').checked=remember;persistConnection();$('geminiKey').value='';
   $('geminiStatus').textContent=`تست موفق · ${model} پاسخ داد.`;$('geminiStatus').dataset.state='success';
  }catch(error){
   if(current===revision){active=null;clearSession();$('geminiStatus').textContent=error.name==='AbortError'?'مهلت تست تمام شد؛ دوباره تلاش کن.':error instanceof TypeError?'درخواست به API نرسید؛ اینترنت یا آدرس سایت را بررسی کن.':error.message;$('geminiStatus').dataset.state='error';}
  }finally{clearTimeout(timeout);testing=false;controller=null;emit();}
 }
 $('geminiForm').onsubmit=e=>{e.preventDefault();connect({apiKey:$('geminiKey').value||active?.apiKey||'',model:$('geminiModel').value.trim(),remember:$('rememberGemini').checked});};
 $('disconnectGemini').onclick=async()=>{if(cloud()){try{await NavaCloud.removeConnection();}catch(error){$('geminiStatus').textContent=error.message;$('geminiStatus').dataset.state='error';return;}}controller?.abort();invalidate('اتصال قطع شد و کلید از حافظه و این تب پاک شد.');$('geminiKey').value='';$('rememberGemini').checked=false;};
 $('rememberGemini').onchange=()=>{if(cloud()){$('geminiStatus').textContent='تغییر ذخیرهٔ کلید بعد از تست API اعمال می‌شود.';}else persistConnection();};
 function draftChanged(){if(active){$('geminiStatus').textContent='تنظیمات جدید فقط بعد از «اتصال و تست» اعمال می‌شوند؛ اتصال قبلی هنوز فعال است.';$('geminiStatus').dataset.state='pending';}}
 $('geminiKey').oninput=$('geminiModel').oninput=draftChanged;
 $('connectionBtn').onclick=open;
 $('closeGemini').onclick=()=>{if(testing){revision++;controller?.abort();} $('geminiKey').value='';$('geminiDialog').close();};
 $('geminiDialog').addEventListener('cancel',e=>{e.preventDefault();$('closeGemini').click();});
 function restore(){
  if(cloud())return;
  try{const saved=JSON.parse(sessionStorage.getItem(sessionKey)||'null');if(saved&&typeof saved.apiKey==='string'&&validModel(saved.model)){$('geminiModel').value=saved.model;$('rememberGemini').checked=true;connect({...saved,remember:true});}}
  catch{clearSession();}
 }
 $('geminiModel').value=modelDefault;if(cloud())$('rememberGemini').checked=true;render();setTimeout(restore,0);
 return {open,get:()=>active?{...active}:null,invalidate,isTesting:()=>testing,restoreSaved:saved=>connect({apiKey:'',model:saved.model,remember:true,saved:true}),resetForAccount:()=>{revision++;controller?.abort();active=null;clearSession();$('geminiKey').value='';emit();}};
})();
