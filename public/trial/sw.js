'use strict';
// Cache only the fixed application resources. Photos, location and exports stay out.
// The app may be hosted in a folder, such as /SandPatch-Pro/ on GitHub Pages, so
// every request is matched relative to where this file is served from.
// Change version whenever any listed file changes. tests/offline.cjs checks it.
const assets=['index.html','style.css','field.css','premium.css','engine.js','sandweights.js','sandconv.js','sandnet.js','quality.js','allowance.js','floorweights.js','floor.js','marksmap.js','marks.js','spreader.js','app.js','photos.js','reserve.js','field.js','equipment.js','feedback.js','storage.js','cloud.js','excel.js','export.js','list.js','route.js','odd.js','place.js','bend.js','km.js','finish.js','burst.js','capture.js','circle.js','scan-worker.js','spreader.svg','patch.svg','field.jpg','SandPatch-Frame.svg','SandPatch-Pair.svg','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
const version='sandpatch-trial-c2b00bab5f6c';
const base=new URL(self.registration.scope).pathname;
function assetKey(address){
 const u=new URL(address);
 if(u.origin!==location.origin||!u.pathname.startsWith(base))return null;
 const key=decodeURIComponent(u.pathname.slice(base.length))||'index.html';
 return assets.includes(key)?key:null
}
async function store(cache,paths){
 for(const path of paths){
  const response=await fetch(path,{cache:'reload'});
  if(!response.ok||response.redirected||(!path.endsWith('.html')&&/text\/html/.test(response.headers.get('content-type')||'')))throw Error(path);
  if(path.endsWith('.html')&&!(await response.clone().text()).includes('id="runTurn"'))throw Error('missing shell');
  await cache.put(path,response)
 }
}
self.addEventListener('install',event=>event.waitUntil(caches.open(version).then(cache=>store(cache,assets))));
// Another app on the same web address can clear every cache, including this one.
// Fetch lost files again, but only while the site still serves this version.
async function repair(){
 const cache=await caches.open(version),lost=[];
 for(const k of assets)if(!await cache.match(k))lost.push(k);
 if(lost.length)try{
  const latest=await fetch('sw.js',{cache:'no-store'});
  if(latest.ok&&(await latest.text()).includes("'"+version+"'"))await store(cache,lost)
 }catch{}
 for(const k of lost)if(!await cache.match(k))return false;
 return true
}
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 await self.clients.claim();
 for(const k of await caches.keys())if(k.startsWith('sandpatch-trial-')&&k!==version)await caches.delete(k)
})()));
self.addEventListener('message',e=>{
 // The page asks for a waiting update only when no test is open.
 if(e.data==='activate')return void self.skipWaiting();
 if(e.data==='check'&&e.ports[0])e.waitUntil((async()=>{
  const complete=await repair();
  // Also prove that the address this page was opened from would be answered.
  e.ports[0].postMessage(complete&&!!e.source?.url&&assetKey(e.source.url)==='index.html')
 })())
});
self.addEventListener('fetch',event=>{
 const key=event.request.method==='GET'?assetKey(event.request.url):null;
 if(!key)return;
 event.respondWith((async()=>{
 const cache=await caches.open(version);
 return await cache.match(key)||fetch(event.request)
 })())
});
