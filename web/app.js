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
function noteOrder(n){return Number.isFinite(n.order)?n.order:-(Number(n.created)||0);}
function sortNotes(notes){return notes.sort((a,b)=>noteOrder(a)-noteOrder(b)||String(a.id).localeCompare(String(b.id)));}
function reorderNote(data,id,targetId,after=false){
 const n=data.notes.find(n=>n.id===id),target=data.notes.find(n=>n.id===targetId);if(!n||!target||id===targetId)return false;
 const list=sortNotes(data.notes.filter(x=>x.id!==id));let at=list.indexOf(target)+(after?1:0);
 const lo=at?noteOrder(list[at-1]):noteOrder(list[0])-2048,hi=at<list.length?noteOrder(list[at]):lo+2048;
 list.splice(at,0,n);if(hi-lo<0.001){const start=-Date.now();list.forEach((item,i)=>item.order=start+i*1024);}else n.order=(lo+hi)/2;data.notes=list;return true;
}
function addTextNote(data,body,folderId,id,created){if(!body.trim())return null;const n={id,body:body.trim(),title:body.trim().slice(0,40),created,folderId:data.folders.some(f=>f.id===folderId)?folderId:'',source:'text',revision:0,status:'ready',hasAudio:false};data.notes.unshift(n);sortNotes(data.notes);return n;}
function duplicateNote(data,snapshot,folderId,id,created){
 if(!snapshot||typeof snapshot.body!=='string')return null;
 const n={id,body:snapshot.body,title:snapshot.body.slice(0,40),created,folderId:data.folders.some(f=>f.id===folderId)?folderId:'',source:snapshot.source==='voice'?'voice':'text',revision:0,status:'ready',hasAudio:false,duration:Number(snapshot.duration)||0};data.notes.unshift(n);sortNotes(data.notes);return n;
}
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
function cardMarkup(n){const busy=n.status==='pending';return `<div class="note-top"><button class="icon-btn drag-handle" data-action="drag" aria-label="گرفتن و جابه‌جایی یادداشت" title="بگیر و جابه‌جا کن؛ با کلیدهای جهت هم می‌شود">${icons('grip')}</button><time class="note-stamp" datetime="${Number.isFinite(Number(n.created))?new Date(Number(n.created)).toISOString():''}">${escapeHTML(noteStamp(n.created))}</time></div><textarea aria-label="متن یادداشت" spellcheck="false" ${busy?'disabled':''}>${escapeHTML(n.body)}</textarea><div class="note-controls"><button class="icon-btn ${n.status==='error'?'danger':''} ${busy?'spin':''}" data-action="${busy?'pending':n.status==='error'?'retry':'play'}" aria-label="${busy?'در حال تبدیل':n.status==='error'?'تلاش دوباره برای تبدیل':'پخش صدا'}" title="${escapeHTML(n.error||'پخش صدا')}" ${busy||(!n.hasAudio&&n.status!=='error')?'disabled':''}>${icons(busy?'loader':n.status==='error'?'retry':playingId===n.id?'pause':'play')}</button><button class="icon-btn" data-action="remove-audio" aria-label="حذف صدا و نگه داشتن متن" title="حذف صدا" ${!n.hasAudio?'disabled':''}>${icons('muted')}</button><button class="icon-btn note-mic" data-action="record" aria-label="برای ضبط جایگزین نگه دار" title="ضبط جایگزین؛ نگه دار">${icons('mic')}</button><button class="icon-btn ${n.folderId?'filed':''}" data-action="move" aria-label="انتقال به پوشه" title="${escapeHTML(state.folders.find(f=>f.id===n.folderId)?.name||'انتقال به پوشه')}">${icons('folder')}</button><button class="icon-btn" data-action="copy" aria-label="کپی یادداشت" title="کپی یادداشت" ${!n.body&&!n.hasAudio?'disabled':''}>${icons('copy')}</button><button class="icon-btn danger" data-action="delete" aria-label="حذف یادداشت" title="حذف یادداشت">${icons('trash')}</button><time class="note-time">${n.duration?fa(Math.floor(n.duration/60))+':'+String(Math.round(n.duration%60)).padStart(2,'0').replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]):''}</time></div>`;}
function noteTone(id){let hash=0;for(const c of id)hash=(hash*31+c.charCodeAt(0))|0;return String((hash>>>0)%5);}
let renderedIds=new Set(),hasRendered=false;
function updateCard(id){if(globalThis.NavaDragging)return;const n=state.notes.find(n=>n.id===id),card=[...$('notes').children].find(el=>el.dataset.id===id);if(!n||!card)return;const focused=card.querySelector('textarea')===document.activeElement;if(!focused)card.innerHTML=cardMarkup(n);card.className='note '+(n.status||'ready')+(playingId===id?' playing':'');card.dataset.tone=noteTone(n.folderId||id);}
function render(){if(globalThis.NavaDragging)return;sortNotes(state.notes);renderFolders();const root=$('notes');root.replaceChildren();for(const n of state.notes.filter(n=>!currentFolderId||n.folderId===currentFolderId)){const card=document.createElement('article');card.className='note '+(n.status||'ready')+(hasRendered&&!renderedIds.has(n.id)?' note-enter':'');card.dataset.id=n.id;card.dataset.tone=noteTone(n.folderId||n.id);card.innerHTML=cardMarkup(n);root.append(card);}renderedIds=new Set(state.notes.map(n=>n.id));hasRendered=true;}
$('notes').addEventListener('input',e=>{if(e.target.tagName!=='TEXTAREA')return;const n=state.notes.find(n=>n.id===e.target.closest('.note').dataset.id);if(n){n.body=e.target.value;n.title=n.body.slice(0,40);persist();}});
$('notes').addEventListener('focusout',e=>{const card=e.target.closest('.note');if(card)setTimeout(()=>updateCard(card.dataset.id),0);});
$('notes').addEventListener('click',async e=>{const btn=e.target.closest('[data-action]');if(!btn)return;const card=btn.closest('.note'),id=card.dataset.id,n=state.notes.find(n=>n.id===id);if(!n)return;
if(btn.dataset.action==='copy')await copyNote(n);
if(btn.dataset.action==='play')playNote(id);
if(btn.dataset.action==='move')openMove(id);
if(btn.dataset.action==='retry'){if(n.hasAudio)queueTranscription(id);else toast(n.error||'صدای این یادداشت موجود نیست.');}
if(btn.dataset.action==='remove-audio'){n.revision++;cancelTranscription(id);if(playingId===id)stopPlayback();n.hasAudio=false;n.status='ready';await removeAudio(id);persist();updateCard(id);}
if(btn.dataset.action==='delete'){cancelTranscription(id);if(playingId===id)stopPlayback();state.notes=state.notes.filter(n=>n.id!==id);persist();card.remove();renderFolders();await removeAudio(id);}
});
function renderFolders(){
 updatePasteAvailability();
 if(currentFolderId&&!state.folders.some(f=>f.id===currentFolderId))currentFolderId='';
 $('allFolders').classList.toggle('selected',!currentFolderId);$('allFolders').setAttribute('aria-pressed',String(!currentFolderId));$('renameFolder').hidden=!currentFolderId;
 $('folderTabs').innerHTML=state.folders.map(f=>`<button class="folder-tab ${f.id===currentFolderId?'selected':''}" data-folder="${escapeHTML(f.id)}" data-tone="${noteTone(f.id)}" aria-pressed="${f.id===currentFolderId}">${icons('folder')}<span>${escapeHTML(f.name)}</span><small>${fa(state.notes.filter(n=>n.folderId===f.id).length)}</small></button>`).join('');
}
function chooseFolder(id){hidePasteMenu();stopPlayback();currentFolderId=id;render();window.scrollTo(0,0);}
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


// Text entry shares the same notes, folders and account sync as recordings.
$('composerText').addEventListener('input',()=>{$('sendNote').disabled=!$('composerText').value.trim();$('composerText').style.height='auto';$('composerText').style.height=Math.min(150,$('composerText').scrollHeight)+'px';});
$('composerForm').onsubmit=e=>{e.preventDefault();const n=addTextNote(state,$('composerText').value,currentFolderId,crypto.randomUUID(),Date.now());if(!n)return;if(!persist()){state.notes=state.notes.filter(x=>x!==n);return;}$('composerText').value='';$('composerText').style.height='';$('sendNote').disabled=true;render();$('composerText').focus();};
$('composerText').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(pointer:fine)').matches){e.preventDefault();$('composerForm').requestSubmit();}});
// The app clipboard keeps a snapshot, including audio, while navigating folders.
let copiedNote=null,pastingNote=false;
const clipboardOwner=()=>globalThis.NavaCloud?.userId()||'local';
function clipboardAvailable(){return !!copiedNote&&copiedNote.owner===clipboardOwner();}
function updatePasteAvailability(){if($('pasteNote'))$('pasteNote').disabled=pastingNote||!clipboardAvailable();}
function hidePasteMenu(){if($('pasteMenu'))$('pasteMenu').hidden=true;}
window.NavaClipboard={clear(){copiedNote=null;hidePasteMenu();updatePasteAvailability();}};
async function copyNote(n){
 const entry={owner:clipboardOwner(),snapshot:{body:n.body,source:n.source,duration:n.duration,hasAudio:n.hasAudio},audio:n.hasAudio?getAudio(n.id).catch(()=>null):Promise.resolve(null)};copiedNote=entry;updatePasteAvailability();
 try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(n.body||'');else{const el=document.createElement('textarea');el.value=n.body||'';el.style.cssText='position:fixed;opacity:0';document.body.append(el);el.select();document.execCommand('copy');el.remove();}}catch{} // In-app paste works even when the OS clipboard is unavailable.
 if(copiedNote===entry&&clipboardAvailable())toast('کپی شد؛ داخل پوشه جایگذاری کن.');
}
async function pasteCopiedNote(){
 hidePasteMenu();if(pastingNote||!clipboardAvailable())return;
 const entry=copiedNote,owner=clipboardOwner(),folderId=currentFolderId;pastingNote=true;updatePasteAvailability();
 try{const blob=entry.snapshot.hasAudio?await entry.audio:null;if(owner!==clipboardOwner()||copiedNote!==entry)return;
 if(entry.snapshot.hasAudio&&!blob){toast('صدا بارگیری نشد؛ دوباره یادداشت را کپی کن.');return;}
 if(folderId&&!state.folders.some(f=>f.id===folderId)){toast('پوشهٔ مقصد دیگر موجود نیست.');return;}
 const n=duplicateNote(state,entry.snapshot,folderId,crypto.randomUUID(),Date.now());if(!n)return;
 if(!persist()){state.notes=state.notes.filter(x=>x!==n);return;}render();
 let audioPending=false;if(blob){n.hasAudio=true;n.recordedAt=Date.now();n.revision=1;persist();const saved=await putAudio(n.id,blob);audioPending=!saved;if(owner!==clipboardOwner())return;if(state.notes.includes(n)){persist();updateCard(n.id);}}
 if(owner===clipboardOwner())toast(audioPending?'متن جایگذاری شد؛ صدا هنوز همگام نشده است.':'یادداشت جایگذاری شد.');
 }catch{toast('جایگذاری کامل نشد؛ اتصال را بررسی کن.');}finally{pastingNote=false;updatePasteAvailability();}
}
function openPasteMenu(x,y){if(!clipboardAvailable()){toast('اول یک یادداشت را کپی کن.');return;}const menu=$('pasteMenu');menu.hidden=false;menu.style.left=Math.max(8,Math.min(x,innerWidth-menu.offsetWidth-8))+'px';menu.style.top=Math.max(8,Math.min(y,innerHeight-menu.offsetHeight-16))+'px';$('pasteHere').focus({preventScroll:true});}
$('pasteNote').onclick=pasteCopiedNote;$('pasteHere').onclick=pasteCopiedNote;
let blankHold=null;
function cancelBlankHold(){if(blankHold)clearTimeout(blankHold.timer);blankHold=null;}
$('notes').addEventListener('pointerdown',e=>{if(e.target!==$('notes')||e.button!==0)return;cancelBlankHold();const hold={id:e.pointerId,x:e.clientX,y:e.clientY};hold.timer=setTimeout(()=>{if(blankHold===hold){blankHold=null;openPasteMenu(hold.x,hold.y);}},550);blankHold=hold;});
document.addEventListener('pointermove',e=>{if(blankHold&&Math.hypot(e.clientX-blankHold.x,e.clientY-blankHold.y)>10)cancelBlankHold();});
document.addEventListener('pointerup',cancelBlankHold);document.addEventListener('pointercancel',cancelBlankHold);
$('notes').addEventListener('contextmenu',e=>{if(e.target!==$('notes'))return;e.preventDefault();cancelBlankHold();openPasteMenu(e.clientX,e.clientY);});
$('notes').addEventListener('keydown',e=>{if(e.target!==$('notes'))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='v'){e.preventDefault();pasteCopiedNote();}if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'){e.preventDefault();const r=$('notes').getBoundingClientRect();openPasteMenu(r.left+20,Math.max(20,r.top+20));}});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#pasteMenu'))hidePasteMenu();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')hidePasteMenu();});
window.addEventListener('scroll',()=>{cancelBlankHold();hidePasteMenu();},{passive:true});window.addEventListener('blur',cancelBlankHold);
let noteDrag=null;
function clearDropHints(){document.querySelectorAll('.drop-folder,.drop-before,.drop-after').forEach(el=>el.classList.remove('drop-folder','drop-before','drop-after'));}
function dragDestination(x,y){const el=document.elementFromPoint(x,y),folder=el?.closest('[data-folder],#allFolders');if(folder)return {folderId:folder.id==='allFolders'?'':folder.dataset.folder,el:folder};const card=el?.closest('.note');if(card&&card.dataset.id!==noteDrag.id){const r=card.getBoundingClientRect();return {targetId:card.dataset.id,after:y>r.top+r.height/2,el:card};}return null;}
$('notes').addEventListener('pointerdown',e=>{const handle=e.target.closest('.drag-handle');if(!handle||e.button!==0||noteDrag)return;e.preventDefault();globalThis.NavaDragging=true;const card=handle.closest('.note');noteDrag={id:card.dataset.id,pointer:e.pointerId,x:e.clientX,y:e.clientY,handle,card,active:false,destination:null};handle.setPointerCapture(e.pointerId);});
document.addEventListener('pointermove',e=>{if(!noteDrag||e.pointerId!==noteDrag.pointer)return;const d=noteDrag;if(!d.active&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<7)return;if(!d.active){d.active=true;globalThis.NavaDragging=true;d.card.classList.add('dragging');d.ghost=document.createElement('div');d.ghost.className='drag-ghost';d.ghost.textContent=state.notes.find(n=>n.id===d.id)?.body.slice(0,70)||'یادداشت صوتی';document.body.append(d.ghost);}d.ghost.style.left=e.clientX+'px';d.ghost.style.top=e.clientY+'px';clearDropHints();d.destination=dragDestination(e.clientX,e.clientY);if(d.destination)d.destination.el.classList.add('folderId' in d.destination?'drop-folder':d.destination.after?'drop-after':'drop-before');if(e.clientY<90)window.scrollBy(0,-12);else if(e.clientY>innerHeight-180)window.scrollBy(0,12);});
function endNoteDrag(cancel=false){const d=noteDrag;if(!d)return;noteDrag=null;globalThis.NavaDragging=false;d.ghost?.remove();d.card.classList.remove('dragging');clearDropHints();if(d.active&&!cancel&&d.destination){const dest=d.destination;if('folderId' in dest){moveNoteToFolder(state,d.id,dest.folderId);toast(dest.folderId?'به پوشه منتقل شد.':'از پوشه خارج شد.');}else reorderNote(state,d.id,dest.targetId,dest.after);persist();}render();}
document.addEventListener('pointerup',e=>{if(noteDrag?.pointer===e.pointerId)endNoteDrag();});
document.addEventListener('pointercancel',e=>{if(noteDrag?.pointer===e.pointerId)endNoteDrag(true);});
document.addEventListener('lostpointercapture',e=>{if(noteDrag?.pointer===e.pointerId)endNoteDrag(true);});
window.addEventListener('blur',()=>endNoteDrag(true));
document.addEventListener('keydown',e=>{if(e.key==='Escape')endNoteDrag(true);const h=e.target.closest?.('.drag-handle');if(!h||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const notes=state.notes.filter(n=>!currentFolderId||n.folderId===currentFolderId),id=h.closest('.note').dataset.id,index=notes.findIndex(n=>n.id===id),after=['ArrowDown','ArrowLeft'].includes(e.key),target=notes[index+(after?1:-1)];if(target&&reorderNote(state,id,target.id,after)){persist();render();[...$('notes').children].find(c=>c.dataset.id===id)?.querySelector('.drag-handle').focus();}});

render();if(storageBroken)setTimeout(()=>toast('داده‌های قبلی خوانده نشد؛ برای محافظت از آن‌ها ذخیره‌سازی متوقف است.'),0);

if(window.ResizeObserver)new ResizeObserver(entries=>document.body.style.setProperty('--dock-height',entries[0].target.getBoundingClientRect().height+'px')).observe(document.querySelector('.dock'));
