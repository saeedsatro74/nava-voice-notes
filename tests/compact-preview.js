// Served only by the local development server. No real microphone or API calls.
const fixtureNotes=Array.from({length:20},(_,i)=>({id:'preview-'+i,body:['فردا عکس چیلر صفحه محصولات را عوض کنم.','متن معرفی محصول را کوتاه‌تر کنم.','برای جلسهٔ بعد زمان هماهنگ کنم.','قیمت‌ها را تا آخر هفته بررسی کنم.'][i%4],title:'',created:Date.now(),source:'voice',duration:5+i,hasAudio:false,revision:0}));
localStorage.setItem('nava-preview-notes',JSON.stringify({version:1,categories:[],notes:fixtureNotes}));
const mockStream=()=>({getTracks:()=>[{stop(){}}]});
Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:()=>Promise.resolve(mockStream())}});
window.MediaRecorder=class{
 static isTypeSupported(){return true;}
 constructor(){this.mimeType='audio/webm';this.state='inactive';}
 start(){this.state='recording';}
 stop(){this.state='inactive';queueMicrotask(()=>{this.ondataavailable?.({data:new Blob(['synthetic fixture'],{type:this.mimeType})});this.onstop?.();});}
};
const originalFetch=window.fetch.bind(window);
window.fetch=async(url,init)=>{
 if(String(url).startsWith('/api/')){await new Promise(r=>setTimeout(r,450));if(init?.signal?.aborted)throw new DOMException('Aborted','AbortError');return Response.json(String(url).includes('connect')?{connected:true,model:JSON.parse(init.body).model}:{text:'فردا عکس چیلر صفحهٔ محصولات را جایگزین کنم.'});}
 return originalFetch(url,init);
};
window.addEventListener('load',()=>{GeminiConnection.get=()=>({apiKey:'synthetic-fixture-only-not-a-real-key',model:'gemini-test'});});
