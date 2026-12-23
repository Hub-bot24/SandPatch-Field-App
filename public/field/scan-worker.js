'use strict';
importScripts('engine.js','quality.js','burst.js');
self.onmessage=event=>{
 const {data,w,h}=event.data;
 try{self.postMessage(analyseBurstFrame(data,w,h))}
 catch(err){self.postMessage({error:true})}
};
