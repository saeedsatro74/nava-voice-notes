'use strict';
// Capture the actual audio. Browser SpeechRecognition is deliberately not used.
let recorder=null,micStream=null,audioBlob=null,audioURL=null,recordClock=null,recordingStarted=0,requestingMic=false,converting=false,conversionController=null,speechReady=false,audioContext=null,meterFrame=null,audioVersion=0,recordingError=false;
const MAX_AUDIO_BYTES=4*1024*1024;
function voiceStatus(message){$('voiceStatus').textContent=message;}
function voiceTimer(seconds){$('timer').textContent=fa(Math.floor(seconds/60)).padStart(2,'۰')+':'+fa(seconds%60).padStart(2,'۰');}
function recording(){return recorder?.state==='recording';}
function updateVoiceButtons(){
 const busy=recording()||requestingMic||converting;
 $('toggleVoice').disabled=!window.MediaRecorder||!navigator.mediaDevices?.getUserMedia||requestingMic||converting||!!audioBlob&&!recording();
 $('toggleVoice').setAttribute('aria-label',recording()?'توقف ضبط صدا':'شروع ضبط صدا');
 $('retryTranscribe').disabled=busy||!audioBlob||!speechReady;
 $('uploadAudio').disabled=busy;$('newRecording').disabled=busy;
 $('saveVoice').disabled=busy;$('transcript').readOnly=busy;
 $('audioReview').hidden=!audioBlob;
 $('voiceDialog').classList.toggle('listening',recording());
}
async function checkSpeechService(){
 const connection=GeminiConnection.get();speechReady=!!connection;
 $('speechService').textContent=connection?`Gemini متصل است · ${connection.model} · بعد از ضبط «تبدیل به متن» را بزن.`:GeminiConnection.isTesting()?'در حال تست واقعی اتصال Gemini…':'برای تبدیل صدا، کلید Google AI Studio را در «تنظیم اتصال Gemini» وارد و تست کن. ضبط و دانلود بدون اتصال هم کار می‌کند.';
 updateVoiceButtons();
}
function openVoice(){
 if(!audioBlob&&!recording()){$('transcript').value='';voiceTimer(0);voiceStatus('برای شروع، میکروفون را بزن');}
 $('voiceDialog').showModal();checkSpeechService();
 if(!window.MediaRecorder||!navigator.mediaDevices?.getUserMedia){$('toggleVoice').disabled=true;voiceStatus('ضبط در این مرورگر در دسترس نیست؛ فایل صوتی انتخاب کن یا در مرورگر گوشی باز کن.');}
}
['recordBtn','mobileRecord'].forEach(id=>$(id).onclick=openVoice);
function stopMic(){
 if(micStream){micStream.getTracks().forEach(track=>track.stop());micStream=null;}
 clearInterval(recordClock);cancelAnimationFrame(meterFrame);$('micMeter').hidden=true;
 if(audioContext){audioContext.close().catch(()=>{});audioContext=null;}
}
function showAudio(blob){
 audioVersion++;audioBlob=blob;if(audioURL)URL.revokeObjectURL(audioURL);
 audioURL=URL.createObjectURL(blob);$('recordedAudio').src=audioURL;
 $('interim').textContent='صدای خودت را بازپخش کن؛ سپس تبدیل به متن را بزن.';updateVoiceButtons();
}
function startMeter(stream){
 try{
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
  audioContext=new AC();audioContext.resume().catch(()=>{});
  const analyser=audioContext.createAnalyser();analyser.fftSize=256;
  audioContext.createMediaStreamSource(stream).connect(analyser);
  const data=new Uint8Array(analyser.fftSize);$('micMeter').hidden=false;
  const tick=()=>{analyser.getByteTimeDomainData(data);let energy=0;for(const value of data)energy+=((value-128)/128)**2;
   $('micLevel').style.width=Math.min(100,Math.sqrt(energy/data.length)*400)+'%';meterFrame=requestAnimationFrame(tick);};tick();
 }catch{/* Meter is optional; the recording still works. */}
}
async function startRecording(){
 if(requestingMic||recording()||converting||audioBlob)return;
 if(!window.MediaRecorder||!navigator.mediaDevices?.getUserMedia){voiceStatus('ضبط صدا پشتیبانی نمی‌شود؛ فایل صوتی انتخاب کن.');return;}
 requestingMic=true;recordingError=false;updateVoiceButtons();voiceStatus('منتظر اجازهٔ دسترسی به میکروفون…');
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
  if(!$('voiceDialog').open){stream.getTracks().forEach(t=>t.stop());return;}
  micStream=stream;const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
  const current=new MediaRecorder(stream,mime?{mimeType:mime,audioBitsPerSecond:64000}:undefined);recorder=current;
  const chunks=[];let bytes=0;
  current.ondataavailable=e=>{if(e.data.size){chunks.push(e.data);bytes+=e.data.size;if(bytes>=MAX_AUDIO_BYTES&&current.state==='recording')current.stop();}};
  current.onerror=()=>{recordingError=true;voiceStatus('ضبط کامل نشد؛ اگر صدایی گرفته شده باشد می‌توانی بازپخشش کنی.');stopMic();updateVoiceButtons();};
  current.onstop=()=>{
   stopMic();recorder=null;
   const blob=new Blob(chunks,{type:current.mimeType||mime||'audio/webm'});
   if(blob.size){showAudio(blob);voiceStatus(recordingError?'ضبط ناقص است؛ قبل از تبدیل، صدا را بازپخش کن.':'صدایت ضبط شد؛ بازپخش کن و «تبدیل به متن» را بزن.');}
   else voiceStatus('فایل صوتی خالی بود؛ دوباره ضبط کن.');
   updateVoiceButtons();
  };
  current.start(1000);recordingStarted=Date.now();voiceTimer(0);startMeter(stream);voiceStatus('در حال ضبط صدا؛ برای پایان میکروفون را بزن');
  recordClock=setInterval(()=>{const seconds=Math.floor((Date.now()-recordingStarted)/1000);voiceTimer(seconds);if(seconds>=180&&current.state==='recording')current.stop();},250);
 }catch(error){
  stopMic();recorder=null;
  voiceStatus(error.name==='NotAllowedError'?'دسترسی به میکروفون داده نشد. در مرورگر گوشی باز کن یا فایل صوتی انتخاب کن.':error.name==='NotFoundError'?'میکروفون پیدا نشد؛ اتصالش را بررسی کن.':'ضبط شروع نشد؛ فایل صوتی انتخاب کن یا در مرورگر گوشی امتحان کن.');
 }finally{requestingMic=false;updateVoiceButtons();}
}
$('toggleVoice').onclick=()=>{if(recording()){voiceStatus('در حال آماده‌کردن فایل صوتی…');recorder.stop();}else startRecording();};
function resetRecording(){
 if(converting||recording()||requestingMic)return;
 $('recordedAudio').pause();$('recordedAudio').removeAttribute('src');$('recordedAudio').load();
 if(audioURL)URL.revokeObjectURL(audioURL);audioURL=null;audioBlob=null;audioVersion++;
 $('transcript').value='';$('interim').textContent='';voiceTimer(0);voiceStatus('برای ضبط تازه، میکروفون را بزن');updateVoiceButtons();
}
$('newRecording').onclick=resetRecording;
async function transcribeAudio(){
 if(!audioBlob||converting||recording()||requestingMic)return;
 const connection=GeminiConnection.get();
 if(!connection){voiceStatus('اول کلید Gemini را در تنظیمات اتصال وارد و تست کن. ضبطت حفظ شده است.');GeminiConnection.open();return;}
 if(audioBlob.size>MAX_AUDIO_BYTES){voiceStatus('فایل بزرگ‌تر از ۴ مگابایت است؛ یک ضبط کوتاه‌تر انتخاب کن.');return;}
 converting=true;conversionController=new AbortController();const version=audioVersion;
 updateVoiceButtons();voiceStatus('در حال تبدیل صدای ضبط‌شده به متن فارسی…');$('interim').textContent='تا پایان تبدیل، ضبطت همین‌جا می‌ماند.';
 const form=new FormData();form.append('file',audioBlob,'note.'+(audioBlob.type.includes('mp4')?'m4a':audioBlob.type.includes('mpeg')?'mp3':audioBlob.type.includes('ogg')?'ogg':audioBlob.type.includes('wav')?'wav':'webm'));
 form.append('provider','gemini');form.append('apiKey',connection.apiKey);form.append('model',connection.model);
 const timeout=setTimeout(()=>conversionController?.abort(),100000);
 try{
  const res=await fetch('/api/transcribe',{method:'POST',body:form,signal:conversionController.signal});
  if(res.status===413)throw Error('فایل برای این میزبان بزرگ است؛ یک فایل کوچک‌تر از ۴ مگابایت انتخاب کن.');
  let data;try{data=await res.json();}catch{throw Error('پاسخ سرویس قابل خواندن نبود؛ ورود به حساب و اتصال اینترنت را بررسی کن.');}
  if(!res.ok){if(['gemini_invalid_key','gemini_permission','gemini_model','gemini_not_connected'].includes(data.error))GeminiConnection.invalidate(data.message);throw Error(data.message||'تبدیل صدا انجام نشد؛ دوباره تلاش کن.');}
  if(typeof data.text!=='string'||!data.text.trim())throw Error('متنی از صدا دریافت نشد؛ ضبط را بازپخش کن.');
  if(version===audioVersion){$('transcript').value=data.text;voiceStatus('متن آماده شد؛ بررسی و اصلاحش کن.');$('interim').textContent='متن از صدای ضبط‌شده تبدیل شد؛ دقت آن را پیش از ذخیره بررسی کن.';}
 }catch(error){voiceStatus(error.name==='AbortError'?'تبدیل متوقف شد؛ ضبطت حفظ شده و می‌توانی دوباره تلاش کنی.':error.message);$('interim').textContent='ضبطت از بین نرفته؛ می‌توانی آن را بازپخش یا دانلود کنی.';}
 finally{clearTimeout(timeout);conversionController=null;converting=false;updateVoiceButtons();}
}
$('retryTranscribe').onclick=transcribeAudio;
$('downloadAudio').onclick=()=>{if(!audioURL)return;const a=document.createElement('a');a.href=audioURL;a.download='nava-voice-'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+(audioBlob.type.includes('mp4')?'m4a':audioBlob.type.includes('mpeg')?'mp3':audioBlob.type.includes('ogg')?'ogg':audioBlob.type.includes('wav')?'wav':'webm');a.click();};
$('uploadAudio').onclick=()=>$('audioFile').click();
$('audioFile').onchange=e=>{const file=e.target.files[0];e.target.value='';if(!file||converting||recording())return;
 if(file.size>MAX_AUDIO_BYTES){voiceStatus('حداکثر اندازهٔ فایل ۴ مگابایت است.');return;}
 if(!file.type.startsWith('audio/')&&!/\.(webm|m4a|mp3|wav|ogg)$/i.test(file.name)){voiceStatus('یک فایل صوتی انتخاب کن.');return;}
 const ext=file.name.split('.').at(-1).toLowerCase();const type=file.type||({m4a:'audio/mp4',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',webm:'audio/webm'}[ext]);
 showAudio(file.type?file:new Blob([file],{type}));$('transcript').value='';voiceStatus('فایل صوتی آماده است؛ بازپخش کن و تبدیل به متن را بزن.');
};
$('saveVoice').onclick=()=>{if(converting||recording())return;const body=$('transcript').value.trim();if(!body){voiceStatus('هنوز متنی آماده نیست؛ صدا را تبدیل کن یا متنت را بنویس.');$('transcript').focus();return;}$('recordedAudio').pause();$('voiceDialog').close();openEditor(null,{body,title:body.split('\n')[0].slice(0,40),source:audioBlob?'voice':'text'});};
function closeVoice(){if(recording())recorder.stop();if(conversionController)conversionController.abort();$('recordedAudio').pause();$('voiceDialog').close();}
$('closeVoice').onclick=closeVoice;$('voiceDialog').addEventListener('cancel',e=>{e.preventDefault();closeVoice();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&recording())recorder.stop();});
window.addEventListener('gemini-connection-change',checkSpeechService);
