import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const source=(await readFile(new URL('../web/voice.js',import.meta.url),'utf8')).split('const jobs=')[0];
function setup(options={}){
 const phases=[],audio=[],errors=[],tracks={stopped:0};let resolveStream,rec;
 const stream={getTracks:()=>[{stop(){tracks.stopped++;}}]};
 const context=vm.createContext({Blob,Date,setTimeout,clearTimeout,Error});vm.runInContext(source,context);
 const recorder=context.createHoldRecorder({getStream:()=>options.delayed?new Promise(r=>resolveStream=r):options.denied?Promise.reject(Object.assign(Error('denied'),{name:'NotAllowedError'})):Promise.resolve(stream),makeRecorder(){rec={state:'inactive',mimeType:'audio/webm',start(){this.state='recording';},stop(){this.state='inactive';if(!options.empty)this.ondataavailable({data:new Blob(['recorded audio'])});this.onstop();}};return rec;},onState:s=>phases.push(s),onAudio:a=>audio.push(a),onError:e=>errors.push(e),maxMs:options.maxMs||180000});
 return {recorder,phases,audio,errors,tracks,resolve:()=>resolveStream(stream)};
}
test('releasing a hold during the permission prompt never records later',async()=>{const s=setup({delayed:true});const start=s.recorder.start();s.recorder.finish();s.resolve();await start;assert.equal(s.audio.length,0);assert.equal(s.tracks.stopped,1);assert.equal(s.recorder.isRecording(),false);});
test('drag cancellation discards all buffered audio and stops microphone tracks',async()=>{const s=setup();await s.recorder.start('existing');s.recorder.finish(true);assert.equal(s.audio.length,0);assert.equal(s.tracks.stopped,1);assert.equal(s.phases.at(-1),'idle');});
test('release saves one blob with its replacement target and supports the next hold',async()=>{const s=setup();await s.recorder.start('existing');s.recorder.finish();assert.equal(s.audio.length,1);assert.equal(s.audio[0].target,'existing');assert.ok(s.audio[0].blob.size);await s.recorder.start();s.recorder.finish();assert.equal(s.audio.length,2);assert.equal(s.tracks.stopped,2);});
test('denied permission resets the recorder and reports the error',async()=>{const s=setup({denied:true});await s.recorder.start();assert.equal(s.errors[0].name,'NotAllowedError');assert.equal(s.phases.at(-1),'idle');assert.equal(s.recorder.isPending(),false);});
test('empty recordings do not create phantom notes',async()=>{const s=setup({empty:true});await s.recorder.start();s.recorder.finish();assert.equal(s.audio.length,0);});
test('time limit finalizes a held recording and releases the microphone',async()=>{const s=setup({maxMs:8});await s.recorder.start();await new Promise(r=>setTimeout(r,20));assert.equal(s.audio.length,1);assert.equal(s.recorder.isRecording(),false);assert.equal(s.tracks.stopped,1);});
