import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp,usableTranscript} from '../worker/index.mjs';
const origin='https://nava.test';
const env={OPENAI_API_KEY:'test-secret-never-returned'};
function audioRequest({authenticated=true,requestOrigin=origin,type='audio/webm',body}={}){
 const form=new FormData();form.append('provider','openai');form.append('file',new Blob(['audio-fixture'],{type}),'note.webm');
 const headers={origin:requestOrigin};if(authenticated)headers['oai-authenticated-user-id']='owner';
 return new Request(origin+'/api/transcribe',{method:'POST',headers,body:body||form});
}
test('reports inactive service without exposing configuration',async()=>{
 const app=createApp({});const response=await app.fetch(new Request(origin+'/api/speech/status'),{});
 assert.deepEqual(await response.json(),{ready:false,engine:'gemini',requiresKey:true,defaultModel:'gemini-3.5-flash-lite',maxBytes:12582912});
});
test('does not send audio without authentication, matching origin or a configured service',async()=>{
 let calls=0;const app=createApp({},()=>{calls++;throw Error('must not run');});
 assert.equal((await app.fetch(audioRequest({authenticated:false}),env)).status,401);
 assert.equal((await app.fetch(audioRequest({requestOrigin:'https://other.test'}),env)).status,403);
 const response=await app.fetch(audioRequest(),{});assert.equal(response.status,503);
 assert.match((await response.json()).message,/OpenAI/);assert.equal(calls,0);
});
test('sends recorded audio with a Persian hint to the transcription service',async()=>{
 const app=createApp({},async(url,options)=>{
  assert.equal(url,'https://api.openai.com/v1/audio/transcriptions');
  assert.equal(options.headers.authorization,'Bearer '+env.OPENAI_API_KEY);
  assert.equal(options.body.get('model'),'gpt-transcribe');
  assert.equal(options.body.get('languages[]'),'fa');assert.equal(options.body.get('language'),null);
  assert.equal(await options.body.get('file').text(),'audio-fixture');
  return Response.json({text:'فردا عکس چیلر صفحهٔ محصولات را عوض کنم.'});
 });
 const response=await app.fetch(audioRequest(),env);assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{text:'فردا عکس چیلر صفحهٔ محصولات را عوض کنم.',engine:'server'});
});
test('rejects the exact reported garbage and keeps natural mixed-language text',async()=>{
 const failure='-e---e--e---------------e-e--e--e--e--ra---e----------e--e------------------------';
 assert.equal(usableTranscript(failure),false);assert.equal(usableTranscript('فردا عکس Chiller را عوض کنم'),true);
 const app=createApp({},async()=>Response.json({text:failure}));
 const response=await app.fetch(audioRequest(),env);assert.equal(response.status,422);
 assert.doesNotMatch(JSON.stringify(await response.json()),new RegExp(failure));
});
test('bounds uploads and refuses non-audio data before contacting provider',async()=>{
 let calls=0;const app=createApp({},()=>{calls++;});
 assert.equal((await app.fetch(audioRequest({type:'text/plain'}),env)).status,400);
 const req=audioRequest();req.headers.set('content-length',String(13*1024*1024));
 assert.equal((await app.fetch(req,env)).status,413);assert.equal(calls,0);
});
test('does not leak upstream failures or a service key and permits retry',async()=>{
 let calls=0;const app=createApp({},async()=>{calls++;return calls===1?new Response('private debug '+env.OPENAI_API_KEY,{status:401}):Response.json({text:'متن تلاش دوباره'});});
 const response=await app.fetch(audioRequest(),env);assert.equal(response.status,502);
 assert.doesNotMatch(await response.text(),/test-secret|private debug/);
 assert.equal((await app.fetch(audioRequest(),env)).status,200);
});
test('handles a provider outage and invalid JSON without discarding server availability',async()=>{
 const outage=createApp({},async()=>{throw Error('network');});
 assert.equal((await outage.fetch(audioRequest(),env)).status,502);
 const malformed=createApp({},async()=>new Response('invalid JSON'));
 assert.equal((await malformed.fetch(audioRequest(),env)).status,502);
});
test('distinguishes exhausted credits from temporary capacity and gives an actionable error',async()=>{
 const app=createApp({},async()=>Response.json({error:{code:'credit_balance_exhausted'}},{status:429}));
 const response=await app.fetch(audioRequest(),env);assert.equal(response.status,429);
 const result=await response.json();assert.equal(result.error,'speech_credit_exhausted');assert.match(result.message,/باید شارژ شود/);
 const rateLimited=createApp({},async()=>Response.json({error:{code:'rate_limit_exceeded'}},{status:429}));
 assert.equal((await (await rateLimited.fetch(audioRequest(),env)).json()).error,'speech_capacity');
});
test('refuses concurrent processing and releases the lock on completion',async()=>{
 let finish;const pending=new Promise(resolve=>{finish=resolve;});
 const app=createApp({},async()=>{await pending;return Response.json({text:'متن فارسی ضبط شده'});});
 const first=app.fetch(audioRequest(),env);
 assert.equal((await app.fetch(audioRequest(),env)).status,429);
 finish();assert.equal((await first).status,200);
 assert.equal((await app.fetch(audioRequest(),env)).status,200);
});
test('serves embedded assets and does not expose arbitrary files',async()=>{
 const app=createApp({'/index.html':{body:'<html lang="fa"></html>',type:'text/html'}});
 assert.equal((await app.fetch(new Request(origin+'/'))).status,200);
 assert.equal((await app.fetch(new Request(origin+'/.env'))).status,404);
});
