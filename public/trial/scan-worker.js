'use strict';
importScripts('engine.js','sandweights.js','sandconv.js','sandnet.js','quality.js','floorweights.js','floor.js','marksmap.js','marks.js','spreader.js','burst.js');
self.onmessage=event=>{
 const {data,w,h,tool}=event.data;
 try{self.postMessage(analyseBurstFrame(data,w,h,tool))}
 catch(err){self.postMessage({error:true})}
};
