import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const source=await readFile(new URL('../web/voice.js',import.meta.url),'utf8');
const fn=source.slice(source.indexOf('async function transcribe(job)'),source.lastIndexOf("window.addEventListener('gemini-connection-change'"));
const flush=()=>new Promise(r=>setImmediate(r));
function setup(){
 let resolve;const pending=new Promise(r=>resolve=r),note={id:'note',revision:1,body:'متن قبلی',hasAudio:true,status:'pending'},state={notes:[note]};
 const context=vm.createContext({state,Blob,FormData,AbortController,Error,setTimeout,clearTimeout,getAudio:async()=>new Blob(['test'],{type:'audio/webm'}),GeminiConnection:{get:()=>({apiKey:'fake-test-key',model:'gemini-test'}),invalidate(){}},fetch:()=>pending,persist(){},updateCard(){},toast(){}});
 vm.runInContext(fn,context);const job={id:'note',revision:1,cancelled:false};
 return {note,state,job,run:()=>context.transcribe(job),resolve};
}
test('late transcript from an older recording cannot overwrite its replacement',async()=>{const s=setup(),done=s.run();await flush();s.note.revision++;s.note.body='متن ضبط جدید';s.resolve(Response.json({text:'پاسخ ضبط قدیمی'}));await done;assert.equal(s.note.body,'متن ضبط جدید');});
test('deleting a note while conversion is pending never resurrects it',async()=>{const s=setup(),done=s.run();await flush();s.state.notes=[];s.resolve(Response.json({text:'متن دیررس'}));await done;assert.equal(s.state.notes.length,0);});
test('conversion failure keeps the original transcript and audio retryable',async()=>{const s=setup(),done=s.run();await flush();s.resolve(Response.json({message:'quota'},{status:429}));await done;assert.equal(s.note.body,'متن قبلی');assert.equal(s.note.hasAudio,true);assert.equal(s.note.status,'error');assert.equal(s.note.error,'quota');});
