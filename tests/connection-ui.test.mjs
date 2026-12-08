import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../web/connection.js',import.meta.url),'utf8');
const testKey='test-gemini-secret-key-not-a-real-key';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function setup(fetchImpl,stored=null,cloudAPI=null){
 const nodes=new Map(),session=new Map(stored?[['nava-gemini-session-v1',JSON.stringify(stored)]]:[]),events=[];
 const $=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',value:'',checked:false,hidden:false,disabled:false,dataset:{},classList:{toggle(){}},focus(){},showModal(){this.open=true;},close(){this.open=false;},addEventListener(){},click(){this.onclick?.();}});return nodes.get(id);};
 const window={dispatchEvent:e=>events.push(e.type)};
 const context=vm.createContext({NavaCloud:cloudAPI,$,window,Event:class{constructor(type){this.type=type;}},AbortController,JSON,Error,setTimeout,clearTimeout,fetch:fetchImpl,sessionStorage:{getItem:k=>session.get(k)||null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)},icons:()=>'',recording:()=>false,requestingMic:false,converting:false,toast(){}});
 vm.runInContext(source,context);await new Promise(r=>setTimeout(r,5));
 return {$,session,events,get:()=>vm.runInContext('GeminiConnection.get()',context),submit:async({key=testKey,model='gemini-3.5-flash-lite',remember=false}={})=>{$('geminiKey').value=key;$('geminiModel').value=model;$('rememberGemini').checked=remember;$('geminiForm').onsubmit({preventDefault(){}});await flush();}};
}
test('connect UI waits for the real response; default storage never retains the key',async()=>{
 let resolve;const pending=new Promise(r=>{resolve=r;});let request;
 const ui=await setup(async(url,options)=>{request={url,body:JSON.parse(options.body)};return pending;});
 await ui.submit();assert.equal(ui.get(),null);assert.equal(ui.$('connectGemini').disabled,true);
 assert.equal(request.url,'/api/gemini/connect');assert.equal(request.body.apiKey,testKey);
 resolve(Response.json({connected:true,model:'gemini-3.5-flash-lite'}));await flush();
 assert.equal(ui.get().apiKey,testKey);assert.equal(ui.$('geminiKey').value,'');assert.equal(ui.session.size,0);assert.equal(ui.$('geminiStatus').dataset.state,'success');
});
test('failure leaves connection inactive and shows the actual safe error',async()=>{
 const ui=await setup(async()=>Response.json({error:'gemini_quota',message:'سهمیهٔ Gemini کافی نیست.'},{status:429}));
 await ui.submit();assert.equal(ui.get(),null);assert.equal(ui.$('geminiStatus').textContent,'سهمیهٔ Gemini کافی نیست.');assert.equal(ui.$('geminiStatus').dataset.state,'error');assert.equal(ui.session.size,0);
});
test('remembering is opt-in and disconnect clears session credentials and input',async()=>{
 const ui=await setup(async()=>Response.json({connected:true,model:'gemini-3.5-flash-lite'}));
 await ui.submit({remember:true});assert.equal(JSON.parse(ui.session.get('nava-gemini-session-v1')).apiKey,testKey);
 ui.$('disconnectGemini').onclick();assert.equal(ui.get(),null);assert.equal(ui.session.size,0);assert.equal(ui.$('geminiKey').value,'');
});
test('session restore revalidates instead of trusting an old success flag',async()=>{
 let resolve,calls=0;const pending=new Promise(r=>{resolve=r;});
 const ui=await setup(async()=>{calls++;return pending;},{apiKey:testKey,model:'gemini-3.5-flash-lite'});
 assert.equal(calls,1);assert.equal(ui.get(),null);
 resolve(Response.json({connected:true,model:'gemini-3.5-flash-lite'}));await flush();assert.equal(ui.get().apiKey,testKey);
});
test('changing model requires a fresh test and can reuse the active in-memory key',async()=>{
 const requests=[];const ui=await setup(async(url,options)=>{const body=JSON.parse(options.body);requests.push(body);return Response.json({connected:true,model:body.model});});
 await ui.submit();await ui.submit({key:'',model:'gemini-3.6-flash'});assert.equal(requests[1].apiKey,testKey);assert.equal(ui.get().model,'gemini-3.6-flash');
});

test('origin rejection without a server message has an actionable diagnostic',async()=>{
 const ui=await setup(async()=>Response.json({error:'invalid_origin'},{status:403}));
 await ui.submit();assert.equal(ui.get(),null);assert.match(ui.$('geminiStatus').textContent,/آدرس صفحه و API/);assert.equal(ui.$('geminiDiagnostic').textContent,'HTTP 403 · invalid_origin');
});
test('unexpected success payload is not mistaken for a working key',async()=>{
 const ui=await setup(async()=>Response.json({ok:true}));await ui.submit();assert.equal(ui.get(),null);assert.equal(ui.$('geminiDiagnostic').textContent,'HTTP 200 · unexpected_response');assert.equal(ui.$('geminiStatus').dataset.state,'error');
});
test('provider messages cannot expose the submitted key in the connection dialog',async()=>{
 const ui=await setup(async()=>Response.json({error:'gemini_invalid_key',message:'Rejected '+testKey},{status:401}));await ui.submit();assert.equal(ui.get(),null);assert.ok(!ui.$('geminiStatus').textContent.includes(testKey));assert.match(ui.$('geminiStatus').textContent,/کلید/);
});

test('account-saved Gemini keys are not retained in browser session storage or returned as plaintext',async()=>{const requests=[];const cloud={enabled:()=>true,request:async(url,options)=>{requests.push(JSON.parse(options.body));return Response.json({connected:true,model:'gemini-3.5-flash-lite',stored:true});}};const ui=await setup(()=>{throw Error('must use authenticated cloud endpoint');},null,cloud);await ui.submit({remember:true});assert.equal(ui.get().stored,true);assert.equal(ui.get().apiKey,'');assert.equal(ui.session.size,0);await ui.submit({key:'',remember:true});assert.equal(requests[1].apiKey,'');assert.equal(ui.$('geminiStatus').dataset.state,'success');});
