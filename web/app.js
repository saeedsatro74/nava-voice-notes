'use strict';
const $=id=>document.getElementById(id);
const icons=name=>`<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const fa=n=>Number(n).toLocaleString('fa-IR');
const escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Folder helpers: data operations do not touch audio or transcription revisions.
function normalizeFolders(data){
 const seen=new Set();data.folders=(Array.isArray(data.folders)?data.folders:[]).filter(f=>f&&typeof f.id==='string'&&f.id&&typeof f.name==='string'&&f.name.trim()&&!seen.has(f.id)&&(seen.add(f.id),true)).map(f=>({id:f.id,name:f.name.trim().slice(0,40)}));
 const ids=new Set(data.folders.map(f=>f.id));for(const n of data.notes)n.folderId=ids.has(n.folderId)?n.folderId:'';return data;
}
function folderNameKey(name){return name.trim().replace(/\s+/g,' ').replace(/ي/g,'ی').replace(/ك/g,'ک').toLowerCase();}
function saveFolder(data,name,id){name=name.trim().replace(/\s+/g,' ');if(!name||name.length>40)return 'نام پوشه را تا ۴۰ حرف وارد کن.';if(data.folders.some(f=>f.id!==id&&folderNameKey(f.name)===folderNameKey(name)))return 'پوشه‌ای با این نام هست.';const f=data.folders.find(f=>f.id===id);if(f)f.name=name;else data.folders.push({id,name});return null;}
function moveNoteToFolder(data,noteId,folderId){if(folderId&&!data.folders.some(f=>f.id===folderId))return false;const n=data.notes.find(n=>n.id===noteId);if(!n)return false;n.folderId=folderId;return true;}
function deleteFolderPreservingNotes(data,id){data.folders=data.folders.filter(f=>f.id!==id);for(const n of data.notes)if(n.folderId===id)n.folderId='';}
// Folder helpers end.
let storageKey=location.pathname==='/__preview/compact'?'nava-preview-notes':'nava-notes-v1';
let state={version:1,categories:[],folders:[],notes:[]},storageBroken=false;
let currentFolderId='',editingFolderId=null,movingNoteId=null;
try{const raw=localStorage.getItem(storageKey);if(raw){const data=JSON.parse(raw);if(!Array.isArray(data.notes))throw Error();if(storageKey==='nava-notes-v1'&&!localStorage.getItem('nava-before-compact-v1'))localStorage.setItem('nava-before-compact-v1',raw);state={...data,notes:data.notes.filter(n=>!n.sample&&typeof n.id==='string'&&typeof n.body==='string').map(n=>({...n,status:n.hasAudio&&['pending','error'].includes(n.status)?'error':'ready',error:n.status==='pending'?'تبدیل قطع شده؛ دوباره تلاش کن.':n.error,revision:Number(n.revision)||0}))};}}catch{storageBroken=true;}
normalizeFolders(state);
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,5000);}
function persist(){if(storageBroken){toast('یادداشت‌ها در این مرورگر ذخیره نشدند.');return false;}try{localStorage.setItem(storageKey,JSON.stringify(state));globalThis.NavaCloud?.changed();return true;}catch{toast('فضای ذخیره‌سازی مرورگر کافی نیست.');return false;}}
const audioMemory=new Map();let dbPromise;
function audioDB(){if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{const req=indexedDB.open('nava-audio-v1',1);req.onupgradeneeded=()=>req.result.createObjectStore('audio');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});return dbPromise;}
async function audioOp(action,id,blob){const db=await audioDB();return new Promise((resolve,reject)=>{const tx=db.transaction('audio',action==='get'?'readonly':'readwrite'),store=tx.objectStore('audio');const req=action==='get'?store.get(id):action==='put'?store.put(blob,id):store.delete(id);tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('ذخیرهٔ صدا انجام نشد.'));});}
async function putAudio(id,blob){const key=globalThis.NavaCloud?.cacheKey(id)||id;audioMemory.set(key,blob);let saved=true;try{await audioOp('put',key,blob);}catch{saved=false;toast('نسخهٔ محلی صدا ذخیره نشد.');}if(globalThis.NavaCloud?.active())return await NavaCloud.uploadAudio(id,blob);return saved;}
async function getAudio(id){const key=globalThis.NavaCloud?.cacheKey(id)||id;const local=audioMemory.get(key)||await audioOp('get',key).catch(()=>null);if(local)return local;const remote=await globalThis.NavaCloud?.downloadAudio(id);if(remote){audioMemory.set(key,remote);audioOp('put',key,remote).catch(()=>{});}return remote||null;}
async function removeAudio(id){const key=globalThis.NavaCloud?.cacheKey(id)||id;audioMemory.delete(key);globalThis.NavaCloud?.removeAudio(id);await audioOp('delete',key).catch(()=>toast('پاک کردن صدای ذخیره‌شده انجام نشد.'));}
let playbackURL=null,playingId=null;
function stopPlayback(){const previous=playingId;$('player').pause();$('player').removeAttribute('src');if(playbackURL)URL.revokeObjectURL(playbackURL);playbackURL=null;playingId=null;if(previous)updateCard(previous);}
async function playNote(id){if(playingId===id){stopPlayback();return;}stopPlayback();const blob=await getAudio(id);if(!blob){toast('صدای این یادداشت در مرورگر موجود نیست.');return;}if(!state.notes.some(n=>n.id===id))return;playingId=id;playbackURL=URL.createObjectURL(blob);$('player').src=playbackURL;updateCard(id);try{await $('player').play();}catch{stopPlayback();toast('بازپخش صدا شروع نشد.');}}
$('player').onended=stopPlayback;
function noteStamp(created){const d=new Date(created);if(!Number.isFinite(d.getTime()))return '';return d.toLocaleDateString('fa-IR',{year:'numeric',month:'2-digit',day:'2-digit'})+' · '+d.toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit',hour12:false});}
function cardMarkup(n){const busy=n.status==='pending';return `<time class="note-stamp" datetime="${Number.isFinite(Number(n.created))?new Date(Number(n.created)).toISOString():''}">${escapeHTML(noteStamp(n.created))}</time><textarea aria-label="متن یادداشت" spellcheck="false" ${busy?'disabled':''}>${escapeHTML(n.body)}</textarea><div class="note-controls"><button class="icon-btn ${n.status==='error'?'danger':''} ${busy?'spin':''}" data-action="${busy?'pending':n.status==='error'?'retry':'play'}" aria-label="${busy?'در حال تبدیل':n.status==='error'?'تلاش دوباره برای تبدیل':'پخش صدا'}" title="${escapeHTML(n.error||'پخش صدا')}" ${busy||(!n.hasAudio&&n.status!=='error')?'disabled':''}>${icons(busy?'loader':n.status==='error'?'retry':playingId===n.id?'pause':'play')}</button><button class="icon-btn" data-action="remove-audio" aria-label="حذف صدا و نگه داشتن متن" title="حذف صدا" ${!n.hasAudio?'disabled':''}>${icons('muted')}</button><button class="icon-btn note-mic" data-action="record" aria-label="برای ضبط جایگزین نگه دار" title="ضبط جایگزین؛ نگه دار">${icons('mic')}</button><button class="icon-btn ${n.folderId?'filed':''}" data-action="move" aria-label="انتقال به پوشه" title="${escapeHTML(state.folders.find(f=>f.id===n.folderId)?.name||'انتقال به پوشه')}">${icons('folder')}</button><button class="icon-btn danger" data-action="delete" aria-label="حذف یادداشت" title="حذف یادداشت">${icons('trash')}</button><time class="note-time">${n.duration?fa(Math.floor(n.duration/60))+':'+String(Math.round(n.duration%60)).padStart(2,'0').replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]):''}</time></div>`;}
function noteTone(id){let hash=0;for(const c of id)hash=(hash*31+c.charCodeAt(0))|0;return String((hash>>>0)%5);}
let renderedIds=new Set(),hasRendered=false;
function updateCard(id){const n=state.notes.find(n=>n.id===id),card=[...$('notes').children].find(el=>el.dataset.id===id);if(!n||!card)return;const focused=card.querySelector('textarea')===document.activeElement;if(!focused)card.innerHTML=cardMarkup(n);card.className='note '+(n.status||'ready')+(playingId===id?' playing':'');card.dataset.tone=noteTone(id);}
function render(){renderFolders();const root=$('notes');root.replaceChildren();for(const n of state.notes.filter(n=>!currentFolderId||n.folderId===currentFolderId)){const card=document.createElement('article');card.className='note '+(n.status||'ready')+(hasRendered&&!renderedIds.has(n.id)?' note-enter':'');card.dataset.id=n.id;card.dataset.tone=noteTone(n.id);card.innerHTML=cardMarkup(n);root.append(card);}renderedIds=new Set(state.notes.map(n=>n.id));hasRendered=true;}
$('notes').addEventListener('input',e=>{if(e.target.tagName!=='TEXTAREA')return;const n=state.notes.find(n=>n.id===e.target.closest('.note').dataset.id);if(n){n.body=e.target.value;n.title=n.body.slice(0,40);persist();}});
$('notes').addEventListener('focusout',e=>{const card=e.target.closest('.note');if(card)setTimeout(()=>updateCard(card.dataset.id),0);});
$('notes').addEventListener('click',async e=>{const btn=e.target.closest('[data-action]');if(!btn)return;const card=btn.closest('.note'),id=card.dataset.id,n=state.notes.find(n=>n.id===id);if(!n)return;
if(btn.dataset.action==='play')playNote(id);
if(btn.dataset.action==='move')openMove(id);
if(btn.dataset.action==='retry'){if(n.hasAudio)queueTranscription(id);else toast(n.error||'صدای این یادداشت موجود نیست.');}
if(btn.dataset.action==='remove-audio'){n.revision++;cancelTranscription(id);if(playingId===id)stopPlayback();n.hasAudio=false;n.status='ready';await removeAudio(id);persist();updateCard(id);}
if(btn.dataset.action==='delete'){cancelTranscription(id);if(playingId===id)stopPlayback();state.notes=state.notes.filter(n=>n.id!==id);persist();card.remove();renderFolders();await removeAudio(id);}
});
function renderFolders(){
 if(currentFolderId&&!state.folders.some(f=>f.id===currentFolderId))currentFolderId='';
 $('allFolders').classList.toggle('selected',!currentFolderId);$('allFolders').setAttribute('aria-pressed',String(!currentFolderId));$('renameFolder').hidden=!currentFolderId;
 $('folderTabs').innerHTML=state.folders.map(f=>`<button class="folder-tab ${f.id===currentFolderId?'selected':''}" data-folder="${escapeHTML(f.id)}" aria-pressed="${f.id===currentFolderId}">${icons('folder')}<span>${escapeHTML(f.name)}</span><small>${fa(state.notes.filter(n=>n.folderId===f.id).length)}</small></button>`).join('');
}
function chooseFolder(id){stopPlayback();currentFolderId=id;render();window.scrollTo(0,0);}
$('allFolders').onclick=()=>chooseFolder('');$('folderTabs').onclick=e=>{const b=e.target.closest('[data-folder]');if(b)chooseFolder(b.dataset.folder);};
function openFolder(id=null){$('folderName').setCustomValidity('');editingFolderId=id;$('folderHeading').textContent=id?'ویرایش پوشه':'پوشهٔ جدید';$('folderName').value=state.folders.find(f=>f.id===id)?.name||'';$('deleteFolder').hidden=!id;$('folderDialog').showModal();$('folderName').focus();}
$('folderName').oninput=()=>$('folderName').setCustomValidity('');
$('newFolder').onclick=()=>{movingNoteId=null;openFolder();};$('renameFolder').onclick=()=>{movingNoteId=null;openFolder(currentFolderId);};
$('folderForm').onsubmit=e=>{e.preventDefault();const id=editingFolderId||crypto.randomUUID();const error=saveFolder(state,$('folderName').value,id);if(error){$('folderName').setCustomValidity(error);$('folderName').reportValidity();return;}if(movingNoteId)moveNoteToFolder(state,movingNoteId,id);movingNoteId=null;persist();$('folderDialog').close();chooseFolder(id);};
$('deleteFolder').onclick=()=>{deleteFolderPreservingNotes(state,editingFolderId);persist();$('folderDialog').close();chooseFolder('');toast('پوشه حذف شد؛ یادداشت‌ها باقی ماندند.');};
function openMove(id){movingNoteId=id;const n=state.notes.find(n=>n.id===id);$('moveTargets').innerHTML=[{id:'',name:'بدون پوشه'},...state.folders].map(f=>`<button class="move-target ${n.folderId===f.id?'selected':''}" data-destination="${escapeHTML(f.id)}">${icons('folder')}<span>${escapeHTML(f.name)}</span>${n.folderId===f.id?icons('check'):''}</button>`).join('');$('moveDialog').showModal();}
$('moveTargets').onclick=e=>{const b=e.target.closest('[data-destination]');if(!b)return;moveNoteToFolder(state,movingNoteId,b.dataset.destination);persist();$('moveDialog').close();movingNoteId=null;render();};
$('moveNewFolder').onclick=()=>{$('moveDialog').close();openFolder();};
document.addEventListener('click',e=>{const b=e.target.closest('[data-close]');if(b){$(b.dataset.close).close();movingNoteId=null;}});
render();if(storageBroken)setTimeout(()=>toast('داده‌های قبلی خوانده نشد؛ برای محافظت از آن‌ها ذخیره‌سازی متوقف است.'),0);
