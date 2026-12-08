'use strict';
window.NavaSync={
 payload(kind,item){if(kind==='folder')return {name:item.name};return {body:item.body||'',title:item.title||'',folderId:item.folderId||'',created:Number(item.created)||Date.now(),order:Number.isFinite(item.order)?item.order:-(Number(item.created)||0),duration:Number(item.duration)||0,recordedAt:Number(item.recordedAt)||Number(item.created)||0,hasAudio:!!item.hasAudio,audioPath:item.audioPath||null,revision:Number(item.revision)||0,source:item.source==='voice'?'voice':'text',status:['pending','error'].includes(item.status)?item.status:'ready',error:item.error||''};},
 equal(a,b){return JSON.stringify(a)===JSON.stringify(b);},
 merge(base,local,remote){const result={...remote};for(const key of new Set([...Object.keys(base||{}),...Object.keys(local||{})])){if(JSON.stringify(base?.[key])===JSON.stringify(local?.[key]))continue;if(JSON.stringify(remote?.[key])!==JSON.stringify(base?.[key])&&JSON.stringify(remote?.[key])!==JSON.stringify(local?.[key]))return null;result[key]=local?.[key];}return result;}
};
