'use strict';
// One shutter action, three independently calibrated frames. Only the best
// representative image and the measurement audit stay in the field record.
let captureSession=null;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function disposeCamera(s){
 if(!s)return;
 s.stream?.getTracks().forEach(t=>t.stop());
 if(s.video)s.video.srcObject=null;
 s.stream=null;
}
function endCapture(s=captureSession){
 if(!s)return;
 disposeCamera(s);s.cancelled=true;clearInterval(s.aim);if(!s.locator?.shot)s.locator?.finish();s.worker?.terminate();s.worker=null;s.abort?.();s.pool?.forEach(p=>{clearTimeout(p.timer);p.worker.terminate()});s.pool=null;s.live?.good.forEach(g=>{g.canvas.width=0});if(s.live?.last)s.live.last.canvas.width=0;s.awake?.release?.().catch(()=>{});
 if(captureSession===s){captureSession=null;$('scanner').close()}
}
function alive(s){
 if(s.cancelled||s!==captureSession)throw Error('cancelled')
}
// The normal test: leave the spreader standing in the middle of the patch and
// hold the phone over it. The spreader is the scale, so nothing is printed
// and nothing is typed.
function openScanner(){
 if(busy)return toast('Wait for the current scan to finish.');
 circleRetry=false;replace(()=>stoneFirst(startShot))
}
// Every patch checked against a ruler was read from a photo of the phone's own
// camera, while live video has read one 3% wide and can fail in bright sun. So
// that camera opens first. Live video, which shows how to line up, is left for
// when two photos in a row could not be read.
let phoneOpen=false;
function openPhone(){phoneOpen=true;cameraNote(true);$('camera').click()}
// The phone may close the page while its camera is open, or before the photo has
// been measured. So the place is noted when the camera opens, and the photo is
// stored the moment it arrives. Both are cleared once its test is saved.
const stopOf=s=>s?s.id+'|'+s.station:'';
const cameraKey='sandpatch.camera.v1',arrivedKey=stamp=>'arrived-'+stamp;
function cameraNote(open){
 persist(cameraKey,open?JSON.stringify({at:Date.now(),position:routeProgress?.slot?.position||positionNow(),spot:routeProgress?.slot?.key||''}):'')
}
// Where the next photo belongs. An old test open on the screen says nothing about it.
const placeNow=()=>Object.fromEntries(placeFields.map(k=>[k,(roadMemory?.road.trim()&&!pendingPosition?roadMemory:{})[k]??$(k).value]));
const positionNow=()=>pendingPosition||(m&&(m.sample||!recordId&&!values(m).depth)?m.position:'');
let arrivedChain=Promise.resolve();
// Changes the kept photo with this stamp. A refused one gives way to the next
// photo; one that was never measured stays until it is measured or discarded.
function arrivedStore(stamp,change){
 return arrivedChain=arrivedChain.catch(()=>{}).then(async()=>{
  const tx=await storeTx('drafts','readwrite');
  await new Promise((ok,bad)=>{
   const tab=tx.objectStore('drafts'),key=arrivedKey(stamp),old=tab.get(key);
   old.onsuccess=()=>{const next=change(old.result);if(next)tab.put(next,key);else if(next===null)tab.delete(key)};
   tx.oncomplete=ok;tx.onabort=tx.onerror=()=>bad(tx.error)
  })
 })
}
async function arrivedAll(){
 const tx=await storeTx('drafts','readonly');
 return new Promise((ok,bad)=>{const q=tx.objectStore('drafts').getAll(IDBKeyRange.bound('arrived-','arrived-~'));q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error)})
}
// Photos kept from before, oldest first. Those that were refused come last.
let arrivedPhotos=[];
function arrivedClear(stamp){
 arrivedPhotos=arrivedPhotos.filter(a=>a.stamp!==stamp);fieldStatus();
 return arrivedStore(stamp,()=>null).catch(()=>{})
}
// A refused photo makes room for the next one, but is not thrown away: the last
// few go into the Finish day file. They are the first to go when space is short.
const refusedMost=8,refusedRange=()=>IDBKeyRange.bound('refused-','refused-~');
async function refusedKeep(a){
 const e=await navigator.storage?.estimate?.().catch(()=>null);
 if(e?.quota&&e.quota-e.usage<3e8)return arrivedClear(a.stamp);
 arrivedPhotos=arrivedPhotos.filter(x=>x.stamp!==a.stamp);fieldStatus();
 try{
  const tx=await storeTx('drafts','readwrite');
  await new Promise((ok,bad)=>{
   const tab=tx.objectStore('drafts'),keys=tab.getAllKeys(refusedRange());
   // A photo that has just been measured after all is gone, and stays gone.
   const now=tab.get(arrivedKey(a.stamp));
   now.onsuccess=()=>{if(!now.result)return;tab.put(now.result,'refused-'+a.stamp);tab.delete(arrivedKey(a.stamp));keys.result.slice(0,Math.max(0,keys.result.length+1-refusedMost)).forEach(k=>tab.delete(k))};
   tx.oncomplete=ok;tx.onabort=tx.onerror=()=>bad(tx.error)
  })
 }catch(e){console.error('Refused photo',e);return arrivedClear(a.stamp)}
}
async function refusedFiles(since){
 const tx=await storeTx('drafts','readonly');
 const all=await new Promise((ok,bad)=>{const out=[],q=tx.objectStore('drafts').openCursor();q.onerror=()=>bad(q.error);
  q.onsuccess=()=>{const c=q.result;if(!c)return ok(out);const v=c.value;if(/^(refused|arrived)-/.test(c.key)&&v.refused&&v.stamp>since)out.push({...v,bytes:new Blob([v.bytes],{type:v.type})});c.continue()}});
 return all.sort((a,b)=>a.stamp-b.stamp).map((a,i)=>{
  const stop=a.place.chain?'CH'+a.place.chain.replace('.','p'):a.spot?'Stop'+(+a.spot.split('-')[0]+1):'';
  return ['Not read/'+[a.capturedAt.replace(/:/g,'').replace('T','_'),jobSlug(a.place.road),stop,jobSlug(a.position,32),i+1].filter(Boolean).join('_')+'.'+(/hei[cf]/.test(a.type)?'heic':/png/.test(a.type)?'png':'jpg'),a.bytes]
 })
}
async function refusedTidy(before=Infinity){
 const tx=await storeTx('drafts','readwrite');
 return new Promise((ok,bad)=>{const tab=tx.objectStore('drafts'),q=tab.getAllKeys(refusedRange());q.onsuccess=()=>q.result.forEach(k=>{if(+String(k).slice(8)<before)tab.delete(k)});tx.oncomplete=ok;tx.onabort=tx.onerror=()=>bad(tx.error)})
}
// With the storage nearly full a test can hold only a small picture while the
// photo itself is still kept here. It goes into the test before it is let go.
async function arrivedWhole(a){
 const row=records.find(r=>r.m.burst?.arrived===a.stamp),size=row?.m.burst.picture;
 if(row&&keptRows.has(row.id))return false;
 if(!row?.small||!size)return true;
 const url=URL.createObjectURL(photoMade(a.bytes,a.type)),img=new Image();
 try{
  img.src=url;await img.decode();
  const c=canvasFor(...size);c.getContext('2d').drawImage(img,0,0,...size);
  const blob=await photoFrom(c,.92);c.width=0;if(!blob)return false;
  const {small,...whole}=row,copy=await storeRow('swap',{...whole,blob,fields:{...row.fields,notes:row.fields.notes.replace(keptWords,'').trim()}},was=>was?.time===row.time&&was.small);
  records=records.map(r=>r.id===row.id?copy:r);fileMissed(row.id);return true
 }catch(e){console.error('Full photo',e);return false}
 finally{URL.revokeObjectURL(url)}
}
async function arrivedRecover(){
 let note=null;try{note=JSON.parse(pref(cameraKey)||'null')}catch{}
 persist(cameraKey,'');
 try{
  arrivedPhotos=(await arrivedAll()).sort((a,b)=>!!a.refused-!!b.refused||a.stamp-b.stamp);
  for(const a of [...arrivedPhotos])if([...records,...keptDrafts.map(x=>x.draft)].some(r=>r?.m?.burst?.arrived===a.stamp)){
   arrivedPhotos=arrivedPhotos.filter(x=>x!==a);if(await arrivedWhole(a))arrivedClear(a.stamp)
  }
 }catch(e){console.error('Kept photos',e)}
 // One that could not be read is only listed: it would not read now either.
 if(arrivedPhotos.length)return arrivedPhotos[0].refused?fieldStatus():arrivedOffer();
 if(!note||Date.now()-note.at>3600000||!m?.welcome||busy||captureSession||$('modal').open||outcome.open)return;
 const here=()=>{if(!routeActive()&&note.position){m.position=note.position;roadView()}};here();
 displayOutcome('retry','Take the photo again','The phone closed SandPatch while its camera was open, so the photo did not arrive.'+(note.position?' Position: '+note.position+'.':''),'Open the camera',startShot);$('outSecondary').textContent='Not now'
}
function arrivedOffer(){
 const a=arrivedPhotos[0];fieldStatus();if(!a||!m?.welcome||busy||captureSession||$('modal').open)return;
 modal('Photo not measured yet','<p>SandPatch closed before this photo was saved as a test ('+esc(a.capturedAt.replace('T',' '))+').</p><p><b>'+esc([a.place.road,a.place.chain&&'CH '+a.place.chain,a.position].filter(Boolean).join(' · ')||'No position recorded')+'</b></p><div class="actions"><button class="btn primary" id="arrivedOpen">Measure it now</button><button class="btn" id="arrivedDrop">Discard</button></div>');
 on('arrivedOpen',()=>{
  if(a.spot&&routeActive()?.id===a.run&&routeProgress?.done.has(a.spot))return toast('This spot already has a saved test, so this photo is not needed. Tap Discard.');
  closeM();
  // Back to the spot it was taken at, whatever comes next in the run by now.
  if(a.spot){
   if(routeActive()?.id!==a.run)return toast('Open the run on '+a.place.road+' first. The photo is still kept.');
   if(!routeOrder(routeActive(),+a.spot.split('-')[0]).some(s=>s.key===a.spot))return toast('The lanes were changed, so the spot of this photo is not in the run any more. Put the lanes back to measure it. The photo is still kept.');
   try{if(routeProgress?.slot?.key!==a.spot&&routePickSpot(a.spot)===false)return}catch(e){return toast(e.message)}
  }else{
   if(routeActive())return toast('This photo was taken outside the run. Finish the run first. The photo is still kept.');
   for(const k of placeFields)$(k).value=a.place[k]||'';pendingPosition=a.position
  }
  arrivedPhotos=arrivedPhotos.filter(x=>x!==a);fieldStatus();phoneShot(photoMade(a.bytes,a.type),a)
 });
 on('arrivedDrop',()=>confirmM('Discard this photo?','It cannot be brought back.','Discard',()=>arrivedClear(a.stamp)))
}
function startShot(){
 // A photo with the circle that failed is taken again with it, once.
 if(circleRetry){circleRetry=false;if(failedShots<2)return circleShot();if(!captureSession&&routeCanStart()){rulerNext=false;openPhone()}return}
 if(failedShots>=2&&navigator.mediaDevices?.getUserMedia)return launchScanner(false);
 if(captureSession||!routeCanStart())return;
 rulerNext=false;openPhone()
}
function resetScanner(s){
 $('processing').hidden=true;$('scanner').classList.remove('aimed');
 $('liveMessage').textContent='Starting rear camera…';
 $('liveMode').textContent='Camera';
 $('shutter').disabled=true;
 $('shutter').hidden=false;
 $('workBar').hidden=true;
 
 $('nativeShot').hidden=!!s.simulation;$('liveView').hidden=false;
 $('livePreview').hidden=true;
 $('liveTips').textContent=s.slot?routeLine(s.slot)+' · '+s.slot.number+' of '+s.slot.total+' · '+stepNote(routeProgress.group,s.slot):'Stand the spreader in the middle of the patch. Hold the phone above it and look straight down the tube.';
 $('liveCounter').textContent='';
 
 $('shots').innerHTML=[1,2,3].map(i=>'<div id="shot'+i+'"><span>'+i+'</span></div>').join('');
 $('scanner').showModal();
}
// This phone's own view, learnt from the tests saved on it, newest first.
function phoneLens(){
 const tests=records.filter(r=>!r.m.sample&&['Live check','Phone photo'].includes(r.m.burst?.mode)).sort((a,b)=>b.time-a.time).map(r=>r.m.burst);
 // Video can show a little less than a photo, so the circle camera learns its own.
 const circle=records.filter(r=>!r.m.sample&&r.m.burst?.mode==='Circle camera').sort((a,b)=>b.time-a.time).map(r=>r.m.burst);
 return {still:learntLens(tests,true),live:learntLens(tests,false),circle:learntLens(circle,true)}
}
async function launchScanner(simulation){
 if(captureSession)return;
 if(!simulation&&!routeCanStart())return;
 const s={slot:simulation?null:routeProgress?.slot,tool:currentTool(),video:$('liveView'),simulation,worker:null,auto:pref('autoShot')!=='0'};
 s.lens=phoneLens();captureSession=s;resetScanner(s);
 if(simulation)return takeSeries(s);
 s.locator=pref('autoGPS')==='0'?null:startLocator(stopOf(routeProgress?.slot));
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('unavailable');
  const stream=await navigator.mediaDevices.getUserMedia({
    audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}}
  });
  if(s.cancelled){stream.getTracks().forEach(t=>t.stop());return}
  s.stream=stream;s.track=stream.getVideoTracks()[0];
  s.video.srcObject=stream;
  await s.video.play();alive(s);await newFrame(s);alive(s);
  if(s.track.getSettings?.().facingMode==='user')throw Error('front');
  try{s.plan=exposurePlan(s.track.getCapabilities?.(),s.track.getSettings?.())}catch{}
  $('liveMode').textContent='Patch camera';
  $('liveMessage').textContent='Point at the spreader on the sand';
  $('shutter').disabled=false;
  s.track.onmute=()=>{if(s.stream&&!s.taking){$('shutter').disabled=true;$('liveMessage').textContent='Camera paused by the phone…'}};
  s.track.onunmute=()=>{if(s.stream&&!s.taking){$('shutter').disabled=false;s.video.play().catch(()=>{})}};
  // Keep the screen on while the phone is held over the patch.
  try{navigator.wakeLock?.request('screen').then(lock=>{if(s.cancelled)lock.release();else s.awake=lock},()=>{})}catch{}
  s.camera={name:s.track.label||'',...(({width,height,frameRate,zoom})=>({width,height,frameRate,zoom}))(s.track.getSettings?.()||{})};
  aimGuide(s);
  s.track.onended=()=>{if(!s.cancelled&&s.stream)cameraError(s,Error('ended'))};
 }catch(e){if(!s.cancelled)cameraError(s,e)}
}
function cameraError(s,err){
 endCapture(s);
 if(s.simulation)return toast('Could not complete the test sequence.');
 modal('Live capture unavailable','<p>'+(
  err.name==='NotAllowedError'?'Camera access is blocked. On your iPhone open Settings, find Safari, tap Camera and choose Allow. Then come back and tap Try again.':
  err.message==='front'?'The browser offered the front camera. Use the phone camera to select the rear lens.':
  err.message==='duplicate'?'The camera returned a frozen image. Hold the phone steady and retry.':
  err.message==='resolution'?'The camera changed orientation or resolution. Keep the phone in one orientation and try again.':
  'The camera did not start. Close other apps that use the camera, then tap Try again.')+'</p><p>You can also take the photo with the normal phone camera.</p><div class="actions"><button id="reopen" class="btn primary">Try again</button><button id="native" class="btn">Single photo</button><button id="chooseExisting" class="btn">Import</button></div>');
 on('reopen',()=>{closeM();launchScanner(false)});
 on('native',()=>{closeM();openPhone()});
 on('chooseExisting',()=>{closeM();$('file').click()})
}
// Tell the tester how to line up over the spreader, and take the shots as
// soon as the phone is lined up and still. This is a guide only: the full
// checks still run on every photo.
function aimGuide(s){
 const small=canvasFor(1,1),g=small.getContext('2d',{willReadFrequently:true});let wait=0,still=0,last=null,sign=0,fresh=performance.now();
 s.aim=setInterval(()=>{
  if(s.cancelled||s.taking||!s.stream)return clearInterval(s.aim);
  if(wait-->0||s.video.readyState<2||s.track.muted)return;
  const began=performance.now(),k=Math.min(1,960/Math.max(s.video.videoWidth,s.video.videoHeight)),w=Math.round(s.video.videoWidth*k),h=Math.round(s.video.videoHeight*k);
  if(!w||!h)return;
  if(small.width!==w||small.height!==h){small.width=w;small.height=h}
  g.drawImage(s.video,0,0,w,h);
  // A camera picture is never twice the same. If it is, the phone has paused it:
  // start it again, and say so if that does not help.
  let data=null,hash=0;try{data=g.getImageData(0,0,w,h).data;for(let i=1;i<data.length;i+=4*97)hash=(hash*31+data[i])|0}catch{}
  if(hash!==sign){sign=hash;fresh=performance.now()}
  if(s.video.paused||performance.now()-fresh>2500)s.video.play().catch(()=>{});
  if(performance.now()-fresh>6000){$('scanner').classList.remove('aimed');$('liveMessage').textContent='Camera picture has stopped. Close the camera and open it again';return}
  let aim;try{aim=spreaderAim(data,w,h,s.tool)}catch{aim={ready:false,text:'Point at the spreader on the sand'}}
  still=aim.ready&&last&&Math.hypot(aim.at[0]-last[0],aim.at[1]-last[1])<Math.min(w,h)*.02?still+1:0;
  last=aim.ready?aim.at:null;
  $('scanner').classList.toggle('aimed',aim.ready);
  // With automatic capture the patch is measured while the phone is lined
  // up, and the shot finishes itself once the reading is sound. Without
  // workers to measure in, the earlier way: three shots once it is still.
  const live=s.auto&&liveLook(s,aim.ready||aim.usable);
  $('liveMessage').textContent=aim.ready?(live?s.live.hint||'Lined up. Hold still…':s.auto?'Lined up. Hold still…':'Lined up. Hold still and tap'):aim.text;
  if(aim.ready&&s.auto&&!live&&still>=2)return takeSeries(s);
  // Leave the phone most of the time to draw the camera.
  wait=Math.ceil((performance.now()-began)/100)
 },300)
}
// What to do about a full-size frame that could not be measured, in the few
// words the live view has room for.
const liveHints={bright:'Very bright sand. Hold the phone a little lower',shape:'Checking the edge. Keep holding',edge:'Checking the edge. Keep holding',shadow:'Reading the edge across the shadow. Keep holding',
 cut:'Lift the phone higher',angle:'Move over the tube',tubeAngle:'Look straight down the tube',noTube:'Look straight down the tube',outline:'Base not clear. Wipe sand off it',
 far:'Move closer',offCentre:'Bring the spreader to the middle',noSpreader:'Point at the spreader on the sand'};
// Measures full-size frames in the background while the phone is lined up.
// Two frames that pass and agree end the capture at once, so a photo is
// never taken and then refused. Returns false when this cannot run here.
function liveLook(s,ready){
 if(typeof Worker!=='function'||s.noWorker)return false;
 if(!s.live)s.live={good:[],hint:'',refused:0,began:performance.now()};
 if(!s.pool)s.pool=[];
 // The aim guide only saves work: every frame is checked by itself. So if it
 // has not been satisfied after a few seconds, measure all the same.
 const open=performance.now()-s.live.began;
 if(!ready&&!s.live.push&&open<6000||s.taking||s.video.readyState<2)return true;
 // After 20 seconds one worker carries on alone, so the phone stays cool.
 const most=open>20000?1:2;
 if(s.pool.length>most){const spare=s.pool.find(p=>!p.busy);if(spare){spare.worker.terminate();s.pool=s.pool.filter(p=>p!==spare)}}
 let slot=s.pool.find(p=>!p.busy);
 if(!slot&&s.pool.length<most){
  try{slot={worker:scanWorker(),busy:false};s.pool.push(slot)}catch{return s.pool.length>0}
 }
 if(!slot)return true;
 // The phone was turned: start again with frames of the new shape.
 if(s.dimensions&&s.dimensions!==frameSize(s.video).join('x')){s.dimensions=null;s.live.good.forEach(g=>{g.canvas.width=0});s.live.good=[]}
 let shot;try{shot=snapshotFrame(s,Math.min(s.live.good.length,2))}catch{return true}
 // A sparse copy of the picture, kept after the frame itself has gone to the
 // worker: a camera that hands over the same picture twice must not be
 // taken for two frames that agree.
 const step=Math.max(4,4*Math.floor(shot.data.length/16000)),mark=new Uint8Array(Math.floor(shot.data.length/step));
 for(let i=0;i<mark.length;i++)mark[i]=shot.data[i*step+1];
 const taken=performance.now(),free=()=>{slot.busy=false;clearTimeout(slot.timer)};
 // A worker that failed or went quiet is closed, so that a late answer never
 // reaches the next frame. After two in a row, measure without workers.
 const lost=()=>{
  free();shot.canvas.width=0;slot.worker.terminate();
  if(s.pool)s.pool=s.pool.filter(p=>p!==slot);
  if((s.lost=(s.lost||0)+1)>1)s.noWorker=true
 };
 slot.busy=true;
 slot.timer=setTimeout(lost,12000);
 slot.worker.onerror=event=>{event.preventDefault();lost()};
 slot.worker.onmessage=event=>{
  free();s.lost=0;
  if(s.cancelled||s.taking||s!==captureSession){shot.canvas.width=0;return}
  const {scan,sample,error}=event.data;
  if(error||!sample?.ds){
   // The last refused picture is kept, so that it can be sent in if the
   // camera is closed without a reading.
   if(s.live.last)s.live.last.canvas.width=0;
   s.live.refused++;s.live.last={canvas:shot.canvas,why:error||sample.reason};
   // One or two unclear ends: say which side of the sand.
   const sides=(sample?.reason==='shape'||sample?.reason==='edge')&&sample.weak?.length&&sample.weak.length<5&&typeof edgeSide==='function';
   s.live.hint=error?'':sides?(sample.over?.length?'Something is lying over the '+edgeSide(sample.over[0])+' edge':'Checking the '+edgeSide(sample.weak[0])+' edge. Keep holding'):liveHints[sample.reason]||'';
   return
  }
  s.live.hint='';
  // Only frames from the last few seconds may confirm each other.
  // Frames of one hold: the last 6 seconds, longer on a phone that measures slowly.
  const span=Math.max(6000,3*(performance.now()-taken));
  s.live.good=s.live.good.filter(g=>{const keep=taken-g.taken<span;if(!keep)g.canvas.width=0;return keep});
  const mine={...shot,scan,sample,taken,mark,ms:Math.round(performance.now()-taken)},agree=g=>g.w===shot.w&&g.h===shot.h&&g.mark.some((v,i)=>v!==mark[i])&&compareBurst([g.sample,sample,sample].map(r=>({...r,of:5})),s.tool.vol).ok,pair=s.live.good.find(agree);
  // A camera that keeps handing over one and the same picture has stopped.
  s.live.hint=s.live.good.length&&s.live.good.every(g=>!g.mark.some((v,i)=>v!==mark[i]))?'Camera picture has stopped. Close the camera and open it again':'';
  s.live.good.push(mine);
  // Next was tapped with the phone still over the patch just saved. Do not
  // file that patch again by itself; the button still takes it on purpose.
  if(pair&&!s.live.push&&samePatch(sample)){s.live.hint='Same patch as the last one. Go to the next, or tap to measure it again';return}
  if(pair)liveFinish(s,pair,mine)
 };
 slot.worker.postMessage({w:shot.w,h:shot.h,data:shot.data,tool:{...s.tool,lens:s.lens.live,trust:s.lens.live?2:0}},[shot.data.buffer]);
 return true
}
// The four diameters of the test saved last, within the last ten minutes. The
// phone may since have been turned a quarter, which swaps them in pairs.
function samePatch({ds,ring},limit=0){
 const last=records.filter(r=>!r.m.sample).reduce((a,r)=>!a||r.time>a.time?r:a,null);
 if(!last||Date.now()-last.time>600000||last.m.burst?.mode==='Simulation')return false;
 const row=last.m.burst?.rows.find(r=>r.ds),was=row?.ds;
 // Real patches seen again are within 1% whichever way the phone is turned;
 // different ones, even brought to one size, are over 1.5% apart. Just after
 // a save the phone is most likely still over the same one, so more is allowed.
 const rings=ring?(last.m.burst?.rows||[]).filter(r=>r.ring?.length===ring.length&&r.ds):[];
 if(rings.length)return rings.some(r=>ringGap(ring,r.ring)<(limit||(Date.now()-last.time<30000?.025:.013)));
 return !!was&&[0,2].some(turn=>ds.every((d,i)=>Math.abs(d-was[(i+turn)%4])<=MAX_AXIS_RANGE_MM))
}
// The button while the app measures by itself: keep measuring, also when the
// phone is not lined up or the patch is the one just saved. A burst of three
// taken in one second only gives the same picture three times over.
function pressShutter(s){
 if(!s||s.taking)return;
 if(!s.auto||s.simulation||s.noWorker||typeof Worker!=='function')return takeSeries(s);
 if(!s.live)s.live={good:[],hint:'',refused:0,began:performance.now()};
 s.live.push=true;s.live.hint='';
 $('liveMessage').textContent='Measuring. Keep holding…'
}
// The camera was closed after a while without a reading.
function offerPicture(last,refused){
 last.canvas.toBlob(picture=>{
  last.canvas.width=0;if(!picture||captureSession)return;
  offerFile(picture,'-not-read.jpg','No reading yet','The camera looked '+refused+' times and could not read this patch ('+(reasons[last.why]?.[0]||'not read').toLowerCase()+'). Nothing was saved. Send this picture in so it can be fixed. Version '+APP_VERSION+'.')
 },'image/jpeg',.95)
}
// Two workers started at once must not ask for the same address: with no signal
// Safari then sends the second request past the offline files, and it fails.
let scanWorkers=0;
function scanWorker(){return new Worker('scan-worker.js'+(scanWorkers++%2?'?2':''))}
// Workers for one photo, two at most: started while the photo is still being
// opened and used again for its next look, which is then quicker.
const stillWorkers=[];
function warmStill(tries=2){
 try{
  while(stillWorkers.length<2){
   const worker=scanWorker();stillWorkers.push(worker);
   // One that could not start is replaced before it is needed.
   worker.onerror=e=>{e.preventDefault();worker.terminate();const at=stillWorkers.indexOf(worker);if(at>=0)stillWorkers.splice(at,1);if(tries)setTimeout(warmStill,30,tries-1)}
  }
 }catch{}
}
// Measures one photo in a worker. No answer counts as not read.
function measureStill(s,shot){
 return new Promise(resolve=>{
  let worker,timer,tries=2;const end=answer=>{
   clearInterval(timer);
   if(worker&&answer?.sample&&stillWorkers.length<2){worker.onmessage=worker.onerror=null;stillWorkers.push(worker)}else worker?.terminate();
   resolve(answer?.sample?{...shot,data:null,...answer}:{...shot,data:null,sample:{ds:null,reason:'skipped'}})
  };
  const tool={...s.tool,lens:shot.view.lens,trust:shot.view.trust,still:1,whole:shot.whole?1:0};
  const pixels=()=>shot.canvas.getContext('2d').getImageData(0,0,shot.w,shot.h).data;
  // No worker will start at all: measure on the page itself.
  const here=()=>{worker?.terminate();worker=null;try{end(analyseBurstFrame(pixels(),shot.w,shot.h,tool))}catch{end()}};
  const begin=data=>{
   try{worker=stillWorkers.pop()||scanWorker()}catch{return here()}
   // A worker that did not start is tried again with the same picture.
   worker.onerror=e=>{
    e.preventDefault();if(!tries--)return here();
    worker.terminate();setTimeout(()=>{try{begin(pixels())}catch{end()}},30)
   };
   worker.onmessage=e=>end(e.data);
   worker.postMessage({w:shot.w,h:shot.h,data,tool},[data.buffer])
  };
  // Counted in seconds the app was running, so a call or a locked phone in the
  // middle does not refuse a good photo.
  let left=30;timer=setInterval(()=>{if(!--left)end()},1000);begin(shot.data)
 })
}
// One photo from the phone's own camera, measured and saved like the live
// check. It is measured at two sizes side by side, and they must agree. A size
// refused because of the spreader gets a second go at once; if the two still
// do not settle it, a third size may.
// A photo measured after a restart gets the GPS that was kept with it. The phone
// can be at the next stop by then, so its place now only counts in the first seconds.
async function phoneShot(photo,kept=null,camera=kept?.camera){
 if(busy||captureSession||!routeCanStart())return;
 if(photo.type&&!/^image\//i.test(photo.type))return toast('Take a photo, not a video.');
 const s={slot:routeProgress?.slot,tool:kept?.tool||currentTool(),lens:phoneLens(),locator:pref('autoGPS')==='0'||kept&&(kept.gps||Date.now()-kept.stamp>20000)?null:startLocator(stopOf(routeProgress?.slot))},capturedAt=kept?.capturedAt||now(),stamp=kept?.stamp||Date.now();
 const url=URL.createObjectURL(photo),img=new Image(),shots=[];let failed='';
 const unread=()=>arrivedStore(stamp,old=>old&&{...old,refused:true}).catch(()=>{});
 busy=true;$('loading').textContent='Measuring the photo…';$('loading').hidden=false;showWork();warmStill();
 try{
  const head=await photo.arrayBuffer(),stated=photoLens(head),gps=gpsFromJPEG(head);
  if(!kept)arrivedStore(stamp,()=>({...(camera?{camera}:{}),bytes:head,type:photo.type||'image/jpeg',capturedAt,stamp,position:s.slot?.position||positionNow(),place:placeNow(),tool:s.tool,run:s.slot?.id||'',spot:s.slot?.key||'',gps:s.locator?.best||null})).catch(e=>console.error('Keep photo',e)).then(()=>arrivedAll()).then(async all=>{for(const a of all)if(a.refused&&a.stamp<stamp)await refusedKeep(a)}).catch(()=>{});
  img.src=url;await img.decode();
  const W=img.naturalWidth,H=img.naturalHeight,long=Math.max(W,H),short=Math.min(W,H);
  if(stated&&!usualLens(stated))failed='The camera was zoomed. Set it to 1x and take the photo again.';
  else if(long<1200)failed='The photo is too small to measure. Take it again.';
  else{
   const view=photoView(W,H,stated,camera?s.lens.circle:s.lens.still);
   const thumb=canvasFor(126,92);thumb.getContext('2d').drawImage(img,0,0,126,92);
   const preview=thumb.toDataURL('image/jpeg',.8);
   const look=(size,whole=false)=>{
    const k=Math.min(1,size/long),w=Math.round(W*k),h=Math.round(H*k),canvas=canvasFor(w,h),g=canvas.getContext('2d',{willReadFrequently:true});
    g.imageSmoothingQuality='high';g.drawImage(img,0,0,w,h);
    return measureStill(s,{canvas,data:g.getImageData(0,0,w,h).data,w,h,preview,still:true,size:[W,H],stated,view,whole})
   };
   // Refused because of the spreader, mostly for a lean: look for it as a whole.
   const twice=async size=>{
    const first=await look(size);shots.push(first);
    if(!['angle','tubeAngle','noTube','outline','noSpreader'].includes(first.sample.reason))return;
    const again=await look(size,true);
    if(again.sample.ds)shots.push(again);else if(again.sample.alone)first.alone=true
   };
   await Promise.all([twice(1920),twice(1600)]);
   let found=phonePair(shots,s.tool.vol);
   if(!found&&shots.some(r=>r.sample.ds)){shots.push(await look(1760,!shots.some(r=>r.sample.ds&&!r.whole)));found=phonePair(shots,s.tool.vol)}
   // From high up over a very wide patch the spreader is small: look closer.
   if(!found&&long>=2400&&shots.some(r=>r.sample.height>550)&&!shots.every(r=>r.alone)){shots.push(await look(2560));found=phonePair(shots,s.tool.vol)}
   // What a plain look read has to be confirmed, never replaced.
   if(found&&shots.some(r=>r.sample.ds&&!r.whole&&!phonePair([r,found[0]],s.tool.vol)&&found.every(f=>f.whole)))found=null;
   if(!found&&shots.length&&shots.every(r=>r.alone))for(const r of shots)r.sample.reason='noSpreader';
   // The lens itself, whatever shape the photo was cut to.
   for(const r of shots)if(r.sample.lens)r.sample.lens=+(r.sample.lens/view.cut).toFixed(3);
   const pair=found||[shots.find(r=>!r.sample.ds)||shots[0],...shots.filter(r=>!r.sample.ds).slice(1,2)];
   const agreed=pair.length===2&&pair.every(r=>r.sample.ds),first=pair[0];
   const row=r=>({...r.sample,preview,of:5,still:true,size:r.size,...(r.stated?{stated:+r.stated.toFixed(3)}:{})});
   const spare={ds:null,reason:'skipped',preview,of:5,...(agreed?{unused:true}:{})};
   const rows=[row(first),pair[1]?row(pair[1]):spare,spare];
   // Readings that passed but differ are not a failed edge.
   if(!agreed&&first.sample.ds)rows[0]={...row(first),ds:null,reason:'incomplete'};
   const file=await photoFrom(shots[0].canvas,.92);if(!file)throw Error('encode');
   const fix=gps||kept?.gps?Promise.resolve(gps||kept.gps):s.locator?s.locator.take():null;
   if(!kept&&!gps)fix?.then(found=>found&&arrivedStore(stamp,old=>old&&{...old,gps:found})).catch(()=>{});
   const audit={mode:camera?'Circle camera':'Phone photo',...(camera?{camera}:{}),rows,pick:0,capturedAt,arrived:stamp,picture:[shots[0].w,shots[0].h],simulation:false,version:APP_VERSION,photos:shots.map(r=>(r.whole?'whole ':'')+(r.sample.ds?'read':r.sample.reason)),lens:s.lens};
   shots.forEach(r=>{r.canvas.width=0});
   busy=false;
   circleRetry=!!camera&&!agreed;
   if(!first.scan)failed='The photo could not be measured in time. Take it again.';
   else{
    $('loading').textContent='Reading photograph…';
    const save=()=>acceptFile(file,'camera',null,{slot:s.slot,audit,fix,tool:s.tool,scan:first.scan,w:first.w,h:first.h});
    if(!agreed)unread();
    if(!agreed||!samePatch(first.sample,.013))return save();
    $('loading').hidden=true;
    displayOutcome('verify','Same patch again?','This looks like the patch you saved last.','Go to the next patch',()=>{arrivedClear(stamp);startShot()});
    $('outSecondary').textContent='Save it again';$('outSecondary').onclick=()=>{outcome.close();save()};return
   }
  }
 }catch(e){console.error('Phone photo',e);failed='The photo could not be opened. Take it again.'}
 finally{URL.revokeObjectURL(url);stillWorkers.splice(0).forEach(w=>w.terminate());if(failed){busy=false;$('loading').hidden=true;$('loading').textContent='Reading photograph…'}}
 s.locator?.finish();failedShots++;unread();circleRetry=!!camera;
 displayOutcome('retry','Retake',failed,'Retake now',startShot);$('outSecondary').hidden=true
}
// Two sizes of one photo that both read and give the same diameters.
function phonePair(shots,vol){
 const read=shots.filter(r=>r.sample.ds).sort((a,b)=>!!a.whole-!!b.whole||b.w-a.w);
 for(let i=1;i<read.length;i++)for(let j=0;j<i;j++)if(compareBurst([read[j].sample,read[i].sample,read[i].sample].map(r=>({...r,of:5})),vol).ok)return [read[j],read[i]];
 return null
}
async function liveFinish(s,a,b){
 if(s.taking)return;
 s.taking=true;clearInterval(s.aim);
 try{
  $('shutter').disabled=true;$('shutter').hidden=true;
  $('liveMessage').textContent='Measured';
  const frozen=$('livePreview');frozen.width=a.w;frozen.height=a.h;frozen.getContext('2d').drawImage(a.canvas,0,0);frozen.hidden=false;s.video.hidden=true;
  disposeCamera(s);
  const fix=s.locator?s.locator.take():null;
  const row=g=>({...g.sample,preview:g.preview,of:5});
  // The third place of the record is a frame that was not needed.
  const rows=[row(a),row(b),{ds:null,reason:'skipped',preview:b.preview,of:5,unused:true}];
  for(const g of s.live.good)if(g!==a)g.canvas.width=0;
  s.live.good=[];
  const file=await photoFrom(a.canvas,.92);
  alive(s);if(!file)throw Error('encode');
  const audit={mode:'Live check',rows,pick:0,capturedAt:now(),simulation:false,version:APP_VERSION,camera:s.camera,lens:s.lens,refused:s.live.refused,ms:b.ms};
  endCapture(s);
  acceptFile(file,'camera',null,{slot:s.slot,audit,fix,tool:s.tool,scan:a.scan,w:a.w,h:a.h})
 }catch(e){if(!s.cancelled)cameraError(s,e)}
}
function newFrame(s){
 const video=s.video;
 return new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error('timeout')),2500);
  const done=()=>{clearTimeout(timeout);resolve()};
  if(video.requestVideoFrameCallback)video.requestVideoFrameCallback(done);
  else{
   const previous=video.currentTime,start=performance.now();
   function check(){
    if(video.readyState>=2&&video.currentTime>previous)return done();
    if(!s.cancelled&&performance.now()-start<2500)requestAnimationFrame(check)
   }
   check()
  }
 })
}
function canvasFor(w,h){const a=document.createElement('canvas');a.width=w;a.height=h;return a}
function frameSize(video){
 const ratio=Math.min(1,1920/Math.max(video.videoWidth,video.videoHeight));
 return [Math.round(ratio*video.videoWidth),Math.round(ratio*video.videoHeight)]
}
function snapshotFrame(s,index){
 let canvas,data,w,h;
 if(s.simulation){
  const name=(s.simulation==='fault'?['pair','pairBlocked','pairShade']:['pair','pairCloud','pairShade'])[index];
  ({data,w,h}=fixture(name));canvas=canvasFor(w,h);
  canvas.getContext('2d').putImageData(new ImageData(data,w,h),0,0)
 }else{
  const video=s.video;
  [w,h]=frameSize(video);
  if(!w||!h||s.dimensions&&s.dimensions!==w+'x'+h)throw Error('resolution');
  s.dimensions=w+'x'+h;
  canvas=canvasFor(w,h);const context=canvas.getContext('2d',{willReadFrequently:true});
  context.drawImage(video,0,0,w,h);
  data=context.getImageData(0,0,w,h).data
 }
 const thumb=canvasFor(126,92);
 thumb.getContext('2d').drawImage(canvas,0,0,126,92);
 const preview=thumb.toDataURL('image/jpeg',.8);
 const el=$('shot'+(index+1));if(el){el.style.backgroundImage='url('+preview+')';el.classList.add('taken')}
 return {canvas,data,w,h,preview}
}
function samePixels(a,b){
 if(a.length!==b.length)return false;
 for(let i=0;i<a.length;i+=4)if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2])return false;
 return true
}
async function expose(s,ev){
 await s.track.applyConstraints({advanced:[{exposureCompensation:ev}]});
 await pause(250);alive(s);await newFrame(s);
 const actual=s.track.getSettings().exposureCompensation;
 if(!Number.isFinite(actual)||Math.abs(actual-ev)>.08)throw Error('unsupported');
 return actual
}
async function collect(s){
 const frames=[];
 s.mode=s.simulation?'Simulation':'Automatic burst';
 if(s.plan){
  const original=s.plan[0];
  try{
   for(let i=0;i<3;i++){
    alive(s);$('liveMessage').textContent='Hold steady · '+(i+1)+' of 3';
    const ev=await expose(s,s.plan[i]);alive(s);
    frames.push({...snapshotFrame(s,i),ev})
   }
   s.mode='Exposure bracket';
   return frames
  }catch(e){
   alive(s);frames.length=0;s.plan=null;
   try{await expose(s,original)}catch{}
   $('liveMode').textContent='Automatic burst';
  }
 }
 // Two spare frames from the camera: three that pass are needed, and one
 // spoiled by a moving shadow or a shake should not cost a retake.
 const count=s.simulation?3:5;
 for(let i=0;i<count;i++){
  alive(s);$('liveMessage').textContent='Hold steady · '+(i+1)+' of '+count;
  if(!s.simulation){await pause(100);await newFrame(s);alive(s)}
  else await pause(90);
  alive(s);
  let shot=snapshotFrame(s,i);
  // The camera can hand over the same picture twice. Wait for a new one; only
  // a camera that stays frozen stops the capture.
  for(let k=0;k<5&&!s.simulation&&frames.some(f=>samePixels(f.data,shot.data));k++){
   await pause(120);await newFrame(s);alive(s);shot=snapshotFrame(s,i)
  }
  frames.push(shot)
 }
 return frames
}
function analyseOne(s,shot){
 return new Promise((resolve,reject)=>{
  if(!s.worker&&!s.noWorker){
   try{s.worker=scanWorker()}catch{}
  }
  const fallback=()=>{
   s.worker?.terminate();s.worker=null;
   if(s.cancelled)return reject(Error('cancelled'));
   try{const bytes=shot.data.byteLength?shot.data:shot.canvas.getContext('2d').getImageData(0,0,shot.w,shot.h).data;resolve(analyseBurstFrame(bytes,shot.w,shot.h,s.tool))}catch(e){reject(e)}
  };
  if(!s.worker)return fallback();
  let done=false;
  const timeout=setTimeout(()=>{if(!done){done=true;s.abort=null;s.noWorker=true;fallback()}},12000);
  s.abort=()=>{clearTimeout(timeout);reject(Error('cancelled'))};
  s.worker.onmessage=e=>{
   if(done)return;done=true;clearTimeout(timeout);s.abort=null;
   if(e.data.error)fallback();else resolve(e.data)
  };
  s.worker.onerror=event=>{event.preventDefault();if(!done){done=true;clearTimeout(timeout);s.abort=null;fallback()}};
  s.worker.postMessage({w:shot.w,h:shot.h,data:shot.data,tool:s.tool},[shot.data.buffer])
 })
}
async function takeSeries(s){
 if(!s||s.taking)return;
 s.taking=true;
 // Any live frames were of the phone as it was held then.
 s.dimensions=null;s.pool?.forEach(p=>{clearTimeout(p.timer);p.worker.terminate()});s.pool=null;
 if(!s.noWorker)try{s.worker=scanWorker()}catch{}
 $('shutter').disabled=true;$('shutter').hidden=true;$('workBar').hidden=false;
 $('workFill').style.width='5%';$('liveCounter').textContent='';
 if(s.simulation){$('liveMode').textContent='Simulated burst';$('liveView').hidden=true}
 try{
  const capturedAt=now(),frames=await collect(s);alive(s);
  if(!s.simulation&&frames.some((f,i)=>frames.slice(0,i).some(a=>samePixels(a.data,f.data))))throw Error('duplicate');
  $('processing').hidden=false;$('liveMessage').textContent='Checking photo…';
  const frozen=$('livePreview');frozen.width=frames[0].w;frozen.height=frames[0].h;
  frozen.getContext('2d').drawImage(frames[0].canvas,0,0);frozen.hidden=false;s.video.hidden=true;
  disposeCamera(s);
  const fix=s.locator?s.locator.take():null;
  $('liveMode').textContent=s.mode;
  $('liveTips').textContent=fix?'Photos taken. Stay at the patch for GPS.' : 'Photos taken. You can lower the phone.';
  // Frames are checked in turn until three have passed. With spare frames a
  // failed one is set aside; it is shown only if three cannot be found.
  const rows=[],scans=[],from=[],failed=[];let last=frames.length-1;
  for(let i=0;i<frames.length&&rows.length<3;i++){
   last=i;
   const slot=Math.min(rows.length+failed.length,2);
   $('liveMessage').textContent='Checking edges · '+(rows.length+1)+' of 3';
   $('workFill').style.width=(15+27*Math.min(i,2))+'%';
   await pause(15);alive(s);
   const {scan,sample}=await analyseOne(s,frames[i]);alive(s);
   frames[i].data=null;
   const row={...sample,ev:frames[i].ev,preview:frames[i].preview,of:frames.length};
   if(sample.ds||frames.length===3){scans.push(scan);rows.push(row);from.push(i);$('shot'+(slot+1)).classList.add(sample.ds?'accepted':'rejected')}
   else failed.push({scan,row,i});
   // Stop as soon as enough passes are out of reach: all three without
   // spare frames, two of the five with them.
   const left=frames.length-1-i,short=frames.length===3?!sample.ds:rows.length+left<2;
   if(!s.simulation&&short){last=i;$('liveMessage').textContent='Retake needed';break}
  }
  // Fewer than three passed: fill the three places with the frames that
  // failed, then with any that were not checked.
  for(const f of failed)if(rows.length<3){scans.push(f.scan);rows.push(f.row);from.push(f.i)}
  for(let k=last+1;k<frames.length&&rows.length<3;k++){scans.push(null);rows.push({ds:null,reason:'skipped',preview:frames[k].preview,ev:frames[k].ev,of:frames.length});from.push(k)}
  const vol=s.simulation?50:s.tool.vol,result=compareBurst(rows,vol);
  let pick=-1;
  if(!result.ok){
   // Show a frame that passed if there is one, else one in which the spreader
   // was read.
   pick=rows.findIndex(r=>r.ds);
   if(pick<0)pick=rows.findIndex((r,k)=>scans[k]?.frame?.valid);
   if(pick<0)pick=rows.findIndex(r=>!r.ds)
  }
  if(pick<0){
   rows.forEach((r,k)=>{if(!r.ds)r.unused=true});const used=rows.filter(r=>r.ds);
   const rate=r=>r.ds?r.ds.reduce((sum,d,j)=>sum+Math.abs(d-med(used.map(v=>v.ds[j]))),0):Infinity;
   const scores=rows.map(rate);pick=scores.indexOf(Math.min(...scores))
  }
  $('workFill').style.width='100%';$('liveMessage').textContent=result.ok?'Three checks complete':'Review required';
  const chosen=frames[from[pick]];
  for(const f of frames)if(f!==chosen){f.canvas.width=0;f.data=null}
  const file=await photoFrom(chosen.canvas,.92);
  alive(s);if(!file)throw Error('encode');
  const audit={mode:s.mode,rows,pick,capturedAt,simulation:!!s.simulation,version:APP_VERSION,...(s.camera?{camera:s.camera}:{})};
  endCapture(s);
  acceptFile(file,s.simulation?'simulation':'camera',null,{slot:s.slot,audit,fix,tool:s.tool,scan:scans[pick],w:chosen.w,h:chosen.h})
 }catch(e){if(!s.cancelled)cameraError(s,e)}
}
function showBurst(){
 const b=m.burst;if(!b)return;
 const checked=compareBurst(b.rows,m.vol),confirmed=m.spacingChecked;
 const table=b.rows.map((r,i)=>'<tr><th>'+(i+1)+(i===b.pick?' *':'')+'</th>'+(!r.ds||!confirmed?'<td colspan="4">'+esc(!r.ds?(checked.ok?'Not used: '+(reasons[r.reason]?.[0]||'failed'):reasons[r.reason]?.[0]||'Retake'):'Confirm target size')+'</td>':r.ds.map(d=>'<td>'+format(d)+'</td>').join(''))+'</tr>').join('');
 modal(b.mode==='Phone photo'||b.mode==='Circle camera'?'Photo check':'Three-frame check','<p>'+esc(b.mode)+' · '+(checked.ok?'Consistent readings':'Retake required')+'</p><div class="proofs">'+b.rows.map((r,i)=>'<div><img alt="Frame '+(i+1)+'" src="'+esc(r.preview)+'"><small>'+(Number.isFinite(r.ev)?format(r.ev,2)+' EV':'Frame '+(i+1))+'</small></div>').join('')+'</div><table class="audit"><thead><tr><th>Shot</th><th>D1</th><th>D2</th><th>D3</th><th>D4</th></tr></thead><tbody>'+table+'</tbody></table><p>* Image used for the overlay. Readings are in mm'+(m.frame?.spreader&&trimNote()?', before the '+trimNote():'')+'.'+(b.rows.some(r=>r.lightingCheck)?' Mixed light triggered an extra shadow-corrected edge check.':'')+'</p><p>'+(b.rows.every(r=>r.of>=5)?'At least two shots must pass and agree.':'All three shots must pass.')+' The largest difference allowed is '+MAX_AXIS_RANGE_MM+' mm per diameter and '+MAX_DEPTH_RANGE_MM+' mm or '+100*MAX_DEPTH_RANGE+'% in depth. These experimental limits check consistency, not accuracy.</p><button id="returnBurst" class="btn dark full">Done</button>');
 on('returnBurst',closeM)
}
function renderBurst(){
 const panel=$('burstInfo');
 panel.hidden=!m.burst;
 if(!m.burst)return;
 const verdict=compareBurst(m.burst.rows,m.vol);
 panel.classList.toggle('failed',!verdict.ok);panel.classList.toggle('pendingScale',!m.spacingChecked);
 panel.innerHTML=icon('layers')+'<span>'+esc(m.burst.mode)+' · '+(verdict.ok?m.burst.rows.filter(r=>r.ds).length+' shots agree':'Retake required')+'</span><b>Details</b>';
 panel.onclick=showBurst;
}
on('capture',openScanner);on('another',openScanner);
on('stopScan',()=>{const live=captureSession?.live,last=live?.refused>2&&!live.good.length?live.last:null;if(live)live.last=null;pendingPosition='';endCapture();if(last)offerPicture(last,live.refused)});
on('shutter',()=>pressShutter(captureSession));
on('nativeShot',()=>{endCapture();rulerTest()});
$('scanner').addEventListener('cancel',e=>{e.preventDefault();endCapture()});
// Once the three frames are taken, let the check finish if the phone is locked.
let cameraClosed=false;
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){if(captureSession?.stream){cameraClosed=true;endCapture()}}
 else if(cameraClosed){cameraClosed=false;toast('Camera closed while you were away. Tap Measure patch to start again.')}
});
window.addEventListener('pagehide',()=>{if(captureSession?.stream)endCapture()});
// Back from the phone's camera without a photo. Older iPhones do not say so:
// there the next tap on the page tells it.
$('camera').addEventListener('cancel',()=>{phoneOpen=false;cameraNote(false)});
document.addEventListener('pointerdown',()=>{if(phoneOpen)cameraNote(false);phoneOpen=false},true);
