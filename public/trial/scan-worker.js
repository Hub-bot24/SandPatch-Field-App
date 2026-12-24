'use strict';
importScripts('engine.js','quality.js','spreader.js','burst.js');
self.onmessage=event=>{
 const {data,w,h,tool}=event.data;
 try{self.postMessage(analyseBurstFrame(data,w,h,tool))}
 catch(err){self.postMessage({error:true})}
};
