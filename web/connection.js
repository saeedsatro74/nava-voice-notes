'use strict';
const GeminiConnection=(()=>{
 const sessionKey='nava-gemini-session-v1';
 let active=null,testing=false,revision=0,controller=null;
 const modelDefault='gemini-3.5-flash-lite';
 const validModel=m=>/^gemini-[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}$/.test(m);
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
  $('connectGemini').textContent=testing?'در حال تست اتصال…':'اتصال و تست';
  $('geminiKey').disabled=testing;$('geminiModel').disabled=testing;$('rememberGemini').disabled=testing;
 }
 function persistConnection(){
  clearSession();
  if(active&&$('rememberGemini').checked){try{sessionStorage.setItem(sessionKey,JSON.stringify({apiKey:active.apiKey,model:active.model}));}catch{$('geminiStatus').textContent='اتصال برقرار است؛ مرورگر اجازهٔ به‌خاطر سپردن کلید را نداد. کلید فقط در حافظهٔ این صفحه می‌ماند.';}}
 }
 function invalidate(message='اتصال نیاز به تست دوباره دارد.'){active=null;revision++;clearSession();$('geminiStatus').textContent=message;$('geminiStatus').dataset.state='error';emit();}
 function open(){
  if(recording()||requestingMic||converting){toast('ابتدا ضبط یا تبدیل فعلی را تمام کن.');return;}
  $('geminiDialog').showModal();render();
 }
 async function connect({apiKey,model,remember}){
  if(testing)return;
  if(typeof apiKey!=='string'||apiKey.trim().length<20||apiKey.length>512||/\s/.test(apiKey.trim())){$('geminiStatus').textContent='کلید کامل Google AI Studio را وارد کن.';$('geminiStatus').dataset.state='error';$('geminiKey').focus();return;}
  if(!validModel(model)){$('geminiStatus').textContent='نام مدل باید با gemini- شروع شود و فاصله نداشته باشد.';$('geminiStatus').dataset.state='error';return;}
  active=null;clearSession();const current=++revision;testing=true;controller=new AbortController();emit();
  $('geminiStatus').textContent='در حال ارسال درخواست تست واقعی به Google…';$('geminiStatus').dataset.state='pending';
  const timeout=setTimeout(()=>controller?.abort(),30000);
  try{
   const response=await fetch('/api/gemini/connect',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({apiKey:apiKey.trim(),model}),signal:controller.signal});
   let data;try{data=await response.json();}catch{throw Error('پاسخ اتصال خوانده نشد؛ ورود به حساب سایت و اینترنت را بررسی کن.');}
   if(!response.ok||data.connected!==true||data.model!==model)throw Error(data.message||'اتصال تأیید نشد؛ کلید و نام مدل را بررسی کن.');
   if(current!==revision)return;
   active={apiKey:apiKey.trim(),model};$('rememberGemini').checked=remember;persistConnection();$('geminiKey').value='';
   $('geminiStatus').textContent='اتصال و پاسخ‌گویی مدل تأیید شد؛ حالا می‌توانی صدایت را تبدیل کنی. تست اتصال، دقت رونویسی صوت را تضمین نمی‌کند.';$('geminiStatus').dataset.state='success';
  }catch(error){
   if(current===revision){active=null;clearSession();$('geminiStatus').textContent=error.name==='AbortError'?'تست اتصال متوقف شد یا زمانش تمام شد؛ دوباره تلاش کن.':error.message;$('geminiStatus').dataset.state='error';}
  }finally{clearTimeout(timeout);testing=false;controller=null;emit();}
 }
 $('geminiForm').onsubmit=e=>{e.preventDefault();connect({apiKey:$('geminiKey').value||active?.apiKey||'',model:$('geminiModel').value.trim(),remember:$('rememberGemini').checked});};
 $('disconnectGemini').onclick=()=>{controller?.abort();invalidate('اتصال قطع شد و کلید از حافظه و این تب پاک شد.');$('geminiKey').value='';$('rememberGemini').checked=false;};
 $('rememberGemini').onchange=persistConnection;
 function draftChanged(){if(active){$('geminiStatus').textContent='تنظیمات جدید فقط بعد از «اتصال و تست» اعمال می‌شوند؛ اتصال قبلی هنوز فعال است.';$('geminiStatus').dataset.state='pending';}}
 $('geminiKey').oninput=$('geminiModel').oninput=draftChanged;
 $('connectionBtn').onclick=$('voiceConnectionBtn').onclick=open;
 $('closeGemini').onclick=()=>{if(testing){revision++;controller?.abort();} $('geminiKey').value='';$('geminiDialog').close();};
 $('geminiDialog').addEventListener('cancel',e=>{e.preventDefault();$('closeGemini').click();});
 function restore(){
  try{const saved=JSON.parse(sessionStorage.getItem(sessionKey)||'null');if(saved&&typeof saved.apiKey==='string'&&validModel(saved.model)){$('geminiModel').value=saved.model;$('rememberGemini').checked=true;connect({...saved,remember:true});}}
  catch{clearSession();}
 }
 $('geminiModel').value=modelDefault;render();setTimeout(restore,0);
 return {open,get:()=>active?{...active}:null,invalidate,isTesting:()=>testing};
})();
