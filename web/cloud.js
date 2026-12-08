'use strict';
window.NavaCloud=(()=>{
 const config=window.NAVA_CLOUD_CONFIG,preview=location.pathname==='/__preview/compact';
 const enabled=!!config?.enabled&&!preview;
 let client,uid=null,epoch=0,ready=false,loading=false,syncing=false,pulling=false,timer,poll,channel;
 let baseline=new Map(),dirty=new Map(),lastLocal=new Map(),uploading=new Map(),garbage=new Set();
 const NS=()=>`nava-account-${uid}`;
 const active=()=>enabled&&!!uid&&ready;
 const dataMap=()=>new Map([...state.folders.map(f=>['folder:'+f.id,{id:f.id,kind:'folder',payload:NavaSync.payload('folder',f)}]),...state.notes.map(n=>['note:'+n.id,{id:n.id,kind:'note',payload:NavaSync.payload('note',n)}])]);
 function cache(){if(!uid)return;try{localStorage.setItem(NS()+'-outbox',JSON.stringify([...dirty]));localStorage.setItem(NS()+'-garbage',JSON.stringify([...garbage]));localStorage.setItem(storageKey,JSON.stringify(state));}catch{syncState('error');toast('مرورگر اجازهٔ نگه‌داری تغییرات ذخیره‌نشده را نداد.');}}
 function syncState(value){const el=$('syncBtn');if(!el)return;el.dataset.state=value;el.classList.toggle('spin',value==='saving');el.setAttribute('aria-label',value==='error'?'تلاش دوباره برای همگام‌سازی':value==='saving'?'در حال همگام‌سازی':'همگام‌سازی حساب');el.title=value==='error'?'تغییرات هنوز روی حساب ذخیره نشده‌اند':value==='saving'?'در حال ذخیره در حساب':'ذخیره در حساب';}
 function snapshot(){lastLocal=dataMap();cache();}
 function schedule(){if(!active())return;clearTimeout(timer);timer=setTimeout(()=>flush(),650);}
 function changed(){if(!active()||loading)return;const next=dataMap();for(const [key,value]of next){if(!NavaSync.equal(value.payload,lastLocal.get(key)?.payload)){const old=dirty.get(key);dirty.set(key,{...value,baseVersion:old?.baseVersion??baseline.get(key)?.version??0,basePayload:old?.basePayload??baseline.get(key)?.payload??{},deleted:false});}}
  for(const [key,value]of lastLocal)if(!next.has(key)){const old=dirty.get(key);dirty.set(key,{id:value.id,kind:value.kind,payload:{},baseVersion:old?.baseVersion??baseline.get(key)?.version??0,basePayload:old?.basePayload??baseline.get(key)?.payload??{},deleted:true});}
  lastLocal=next;cache();if(dirty.size){syncState('saving');schedule();}
 }
 function applyRows(){const rows=new Map(baseline);for(const [key,d]of dirty)rows.set(key,{...d,version:d.baseVersion});const folders=[],notes=[];for(const row of rows.values()){if(row.deleted)continue;const item={...row.payload,id:row.id};if(item.status==='pending'&&!jobs.has(item.id)&&Date.now()-(item.recordedAt||Date.parse(row.updated_at)||Date.now())>180000){item.status='error';item.error='تبدیل قطع شده؛ دوباره تلاش کن.';}if(row.kind==='folder')folders.push(item);else notes.push(item);}
  const focused=document.activeElement?.tagName==='TEXTAREA'?document.activeElement.closest('.note')?.dataset.id:null;sortNotes(notes);
  state={version:1,categories:[],folders,notes};normalizeFolders(state);if(focused){const card=[...$('notes').children].find(c=>c.dataset.id===focused);const value=card?.querySelector('textarea')?.value;const n=state.notes.find(n=>n.id===focused);if(n&&typeof value==='string')n.body=value;}
  if(!recording()&&!requestingMic){if(!focused)render();else{renderFolders();for(const n of notes)if(n.id!==focused)updateCard(n.id);}}
  snapshot();
 }
 async function pull(){if(!active()||pulling||syncing)return;pulling=true;const e=epoch;try{const {data,error}=await client.from('nava_items').select('id,kind,payload,version,deleted,updated_at').eq('user_id',uid);if(error)throw error;if(e!==epoch)return;baseline=new Map(data.map(r=>[r.kind+':'+r.id,r]));applyRows();syncState(dirty.size?'saving':'saved');}catch{syncState('error');}finally{pulling=false;}}
 async function flush(){if(!active()||syncing||pulling){if(active())schedule();return;}syncing=true;const e=epoch;syncState('saving');
  try{
   for(const [key,d]of [...dirty]){if(e!==epoch)return;if(d.kind==='note'&&uploading.has(d.id))continue;
    if(d.kind==='note'&&!d.deleted&&d.payload.hasAudio&&!d.payload.audioPath){const blob=await audioOp('get',cacheKey(d.id)).catch(()=>null);if(blob){await uploadAudio(d.id,blob);continue;}throw Error('audio not uploaded');}
    const {data,error}=await client.rpc('nava_save_item',{p_id:d.id,p_kind:d.kind,p_payload:d.payload,p_version:d.baseVersion,p_deleted:d.deleted});if(e!==epoch)return;
    if(error){if(error.code!=='40001')throw error;
     const remote=await client.from('nava_items').select('id,kind,payload,version,deleted').eq('user_id',uid).eq('id',d.id).maybeSingle();if(remote.error||!remote.data)throw error;
     const r=remote.data;baseline.set(key,r);const merged=!d.deleted&&!r.deleted?NavaSync.merge(d.basePayload,d.payload,r.payload):null;
     if(merged){const latest=dirty.get(key);if(latest===d)dirty.set(key,{...d,payload:merged,baseVersion:r.version,basePayload:r.payload});}
     else{dirty.delete(key);if(!d.deleted){const id=crypto.randomUUID();dirty.set(d.kind+':'+id,{...d,id,baseVersion:0,basePayload:{}});toast('ویرایش هم‌زمان بود؛ نسخهٔ تو جداگانه حفظ شد.');}else toast('یادداشت روی دستگاه دیگر تغییر کرده؛ برای حذف دوباره بررسی کن.');}
     applyRows();continue;
    }
    const row=Array.isArray(data)?data[0]:data;if(!row?.version)throw Error('save not confirmed');baseline.set(key,row);
    if(d.kind==='note'&&d.basePayload?.audioPath&&d.basePayload.audioPath!==d.payload.audioPath)garbage.add(d.basePayload.audioPath);
    if(dirty.get(key)===d)dirty.delete(key);else{const latest=dirty.get(key);if(latest)dirty.set(key,{...latest,baseVersion:row.version,basePayload:row.payload});}
   }
   const references=new Set([...baseline.values()].filter(r=>r.kind==='note'&&!r.deleted).map(r=>r.payload.audioPath).concat(state.notes.map(n=>n.audioPath)));
   const obsolete=[...garbage].filter(p=>p?.startsWith(uid+'/')&&!references.has(p));if(obsolete.length){const {error}=await client.storage.from('nava-audio').remove(obsolete);if(!error)obsolete.forEach(p=>garbage.delete(p));}
   cache();syncState(dirty.size?'saving':'saved');
  }catch{syncState('error');toast('تغییرات روی این دستگاه محفوظ‌اند؛ همگام‌سازی هنوز کامل نشده.');cache();}
  finally{syncing=false;if(dirty.size&&$('syncBtn').dataset.state!=='error')schedule();}
 }
 function cacheKey(id){return uid?uid+'/'+id:id;}
 async function uploadAudio(id,blob){if(!active())return false;const revision=state.notes.find(n=>n.id===id)?.revision||0;const previous=uploading.get(id);if(previous?.revision===revision)return previous.task;const e=epoch,owner=uid;
  const task=(async()=>{const extension=blob.type.includes('mp4')?'m4a':blob.type.includes('ogg')?'ogg':'webm';const path=owner+'/'+encodeURIComponent(id)+'/'+crypto.randomUUID()+'.'+extension;
   const {error}=await client.storage.from('nava-audio').upload(path,blob,{contentType:blob.type.split(';')[0]||'audio/webm',upsert:false});if(error)throw error;
   if(e!==epoch)return false;const n=state.notes.find(n=>n.id===id);if(!n||!n.hasAudio||(n.revision||0)!==revision){garbage.add(path);return false;}if(n.audioPath)garbage.add(n.audioPath);n.audioPath=path;persist();return true;
  })();const job={revision,task};uploading.set(id,job);try{return await task;}catch{syncState('error');toast('صدا روی این دستگاه ماند؛ بارگذاری در حساب انجام نشد.');return false;}finally{if(uploading.get(id)===job)uploading.delete(id);schedule();}
 }
 async function downloadAudio(id){if(!active())return null;const n=state.notes.find(n=>n.id===id);if(!n?.audioPath)return null;const {data,error}=await client.storage.from('nava-audio').download(n.audioPath);return error?null:data;}
 function removeAudio(id){const n=state.notes.find(n=>n.id===id);const path=n?.audioPath||baseline.get('note:'+id)?.payload?.audioPath;if(path)garbage.add(path);if(n)n.audioPath=null;cache();}
 async function request(path,init={}){if(!enabled)return fetch(path,init);const {data:{session}}=await client.auth.getSession();if(!session||!uid)throw Error('اول وارد حسابت شو.');const headers=new Headers(init.headers);headers.set('authorization','Bearer '+session.access_token);headers.set('apikey',config.key);return fetch(config.url+'/functions/v1/nava-api'+path,{...init,headers});}
 async function restoreConnection(){if(!active())return;try{const res=await request('/connection');const saved=await res.json();if(saved.stored)await GeminiConnection.restoreSaved(saved);}catch{toast('تنظیمات Gemini از حساب خوانده نشد.');}}
 async function removeConnection(){const res=await request('/connection',{method:'DELETE'});if(!res.ok)throw Error('پاک کردن کلید از حساب انجام نشد.');}
 function showLogin(message=''){if($('composerText'))$('composerText').value='';if($('sendNote'))$('sendNote').disabled=true;ready=false;$('workspace').hidden=true;$('authGate').hidden=false;$('authStatus').textContent=message;}
 async function loadUser(user){if(uid===user?.id&&(ready||loading))return;const e=++epoch;ready=false;loading=true;uid=user.id;$('authStatus').textContent='در حال باز کردن یادداشت‌ها…';$('authSubmit').disabled=true;
  clearInterval(poll);if(channel)client.removeChannel(channel);stopPlayback();if(typeof holdRecorder!=='undefined')holdRecorder.finish(true);audioMemory.clear();for(const id of jobs.keys())cancelTranscription(id);GeminiConnection.resetForAccount();
  storageKey=NS()+'-notes';try{dirty=new Map(JSON.parse(localStorage.getItem(NS()+'-outbox')||'[]'));garbage=new Set(JSON.parse(localStorage.getItem(NS()+'-garbage')||'[]'));}catch{dirty=new Map();garbage=new Set();}
  state={version:1,categories:[],folders:[],notes:[]};currentFolderId='';
  try{const {data,error}=await client.from('nava_items').select('id,kind,payload,version,deleted,updated_at').eq('user_id',uid);if(error)throw error;if(e!==epoch)return;baseline=new Map(data.map(r=>[r.kind+':'+r.id,r]));ready=true;loading=false;storageBroken=false;applyRows();
   const legacyOwner=localStorage.getItem('nava-legacy-cloud-owner');if(!legacyOwner){const legacy=JSON.parse(localStorage.getItem('nava-notes-v1')||'null');if(legacy?.notes?.some(n=>!n.sample)){localStorage.setItem('nava-legacy-cloud-owner',uid);normalizeFolders(legacy);for(const f of legacy.folders)if(!state.folders.some(x=>x.id===f.id))state.folders.push(f);for(const n of legacy.notes.filter(n=>!n.sample))if(!state.notes.some(x=>x.id===n.id))state.notes.push({...n,status:'ready',hasAudio:!!n.hasAudio,audioPath:null});persist();render();for(const n of state.notes.filter(n=>n.hasAudio&&!n.audioPath)){const blob=await audioOp('get',n.id).catch(()=>null);if(blob){await audioOp('put',cacheKey(n.id),blob).catch(()=>{});await uploadAudio(n.id,blob);}else{n.hasAudio=false;persist();}}}}
   $('authGate').hidden=true;$('workspace').hidden=false;$('accountEmail').textContent=user.email||'';$('authSubmit').disabled=false;render();snapshot();await restoreConnection();schedule();
   channel=client.channel('nava-'+uid).on('postgres_changes',{event:'*',schema:'public',table:'nava_items',filter:'user_id=eq.'+uid},()=>setTimeout(()=>pull(),500)).subscribe();poll=setInterval(()=>{if(!document.hidden){if(dirty.size)flush();else pull();}},10000);
  }catch{loading=false;showLogin('حساب باز شد، ولی یادداشت‌ها بارگیری نشدند. دوباره تلاش کن.');$('authSubmit').disabled=false;}
 }
 async function boot(){if(!enabled){$('workspace').hidden=false;$('authGate').hidden=true;$('accountBtn').hidden=true;$('syncBtn').hidden=true;return;}
  if(!window.supabase?.createClient){showLogin('بخش ورود بارگیری نشد؛ صفحه را تازه‌سازی کن.');return;}
  client=window.supabase.createClient(config.url,config.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}});
  $('authForm').onsubmit=async event=>{event.preventDefault();$('authSubmit').disabled=true;$('authStatus').textContent='';try{const {data,error}=await client.auth.signInWithPassword({email:$('authEmail').value.trim(),password:$('authPassword').value});if(error){const messages={invalid_credentials:'ایمیل یا رمز عبور درست نیست.',email_not_confirmed:'ایمیل حساب هنوز تأیید نشده است.',over_request_rate_limit:'تعداد تلاش‌ها زیاد شد؛ کمی بعد دوباره امتحان کن.',user_banned:'این حساب اجازهٔ ورود ندارد.'};throw Error(messages[error.code]||'ورود انجام نشد؛ اتصال اینترنت و اطلاعات حساب را بررسی کن.');}$('authPassword').value='';if(data.user)await loadUser(data.user);}catch(error){$('authPassword').value='';$('authStatus').textContent=error.message||'ورود انجام نشد.';}finally{$('authSubmit').disabled=false;}};
  $('accountBtn').onclick=()=>$('accountDialog').showModal();$('closeAccount').onclick=()=>$('accountDialog').close();$('syncBtn').onclick=async()=>{await flush();await pull();};
  $('signOut').onclick=async()=>{await flush();if(dirty.size){toast('چند تغییر هنوز همگام نشده؛ اول دکمهٔ همگام‌سازی را بزن.');return;}$('accountDialog').close();await client.auth.signOut({scope:'local'});};
  client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'){++epoch;ready=false;uid=null;clearInterval(poll);if(channel)client.removeChannel(channel);stopPlayback();if(typeof holdRecorder!=='undefined')holdRecorder.finish(true);audioMemory.clear();for(const id of jobs.keys())cancelTranscription(id);GeminiConnection.resetForAccount();state={version:1,categories:[],folders:[],notes:[]};render();showLogin();}else if(session?.user)setTimeout(()=>loadUser(session.user),0);});
  const {data:{session}}=await client.auth.getSession();if(session){const {data:{user},error}=await client.auth.getUser();if(!error&&user)await loadUser(user);else showLogin('دوباره وارد حسابت شو.');}else showLogin();
 }
 addEventListener('online',()=>{if(active()){flush();pull();}});document.addEventListener('visibilitychange',()=>{if(!document.hidden&&active()){flush();pull();}});addEventListener('DOMContentLoaded',()=>boot());
 return {enabled:()=>enabled,active,userId:()=>uid,changed,request,removeConnection,cacheKey,uploadAudio,downloadAudio,removeAudio,flush};
})();
