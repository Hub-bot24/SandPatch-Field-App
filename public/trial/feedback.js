'use strict';
const outcome=$('outcome');
function displayOutcome(kind,title,message,action,fn){
 $('outRuler').textContent='Add my 4 ruler readings';
 $('outMap').hidden=$('outOdd').hidden=$('outRuler').hidden=$('outTurn').hidden=$('outStep').hidden=$('outLayout').hidden=$('outMore').hidden=$('outCircle').hidden=true;
 outcome.className=kind;$('outRoom')?.remove?.();
 $('outTitle').textContent=title;
 $('outMessage').textContent=message;
 $('outGPS').textContent='';$('outGPS').className='';
 $('outPrimary').textContent=action;$('outMore').textContent='Skip or change spot';$('outLayout').textContent='Change stone or lanes';
 $('outPrimary').onclick=()=>{outcome.close();fn()};
 $('outSecondary').onclick=()=>outcome.close();
 $('outSecondary').textContent=kind==='saving'?'':'Review photo';
 $('outSecondary').hidden=$('outPrimary').hidden=kind==='saving';
 if(!outcome.open)outcome.showModal();
 if(kind==='passed'&&typeof roomPaint==='function')roomPaint()
}
outcome.oncancel=e=>{if(outcome.className==='saving')e.preventDefault()};
function gpsLabel(state){
 $('outGPS').textContent=state.gps&&Number.isFinite(state.gps.acc)?(state.gps.acc>20?'Weak GPS':'GPS attached')+' · ±'+Math.ceil(state.gps.acc)+' m':state.gps?'Photo GPS attached':$('locate').disabled?'GPS comes in by itself. Carry on.':'No GPS saved. '+(state.imported?'This photo has none in it.':pref('autoGPS')==='0'?'It is turned off in Field preferences.':typeof locationHelp==='function'?locationHelp():'');
 const far=typeof routeFar==='function'?routeFar(state,records)||typedFar(records.find(r=>r.id===recordId),state.gps):'';askShow(records.find(r=>r.id===recordId),far);
 $('outGPS').className=!far&&(state.gps&&!(state.gps.acc>20)||$('locate').disabled)?'':'gpsWarn';
}
// A stop or direction that cannot be right is asked about in the place of the road
// drawing, so it is in view on every phone. The next photo never waits for it.
const askDone=new Set();
function askFor(row,far){
 const s=row.m.route,k=typeof kmAt==='function'&&kmAt(s);
 // Not having moved is a question about the stop, driving on about the photo.
 if(far)return {text:far,key:/same place/.test(far)?'same|'+s.id+'|'+s.station:row.id,fix:'Change the stop',ok:'It is right',go:()=>{outcome.close();routeMoveMenu(routePlace(routeActive(),s.station)+(/same place/.test(far)?0:1))}};
 if(k?.ask){
  const set=v=>{routeEdit(p=>{(p.km.turns??={})[s.station]=v});gpsPlaced(row)};
  return {text:'You turned round before Stop '+(s.station+1)+'. Did you go back, or does the road turn here?',key:'turn|'+s.id+'|'+s.station,fix:'I went back',ok:'The road turns',go:()=>{set(-1);return true},yes:()=>set(1)}
 }
 const way=typeof wayAsk==='function'?wayAsk(row):'';
 return way?{text:way,key:'way|'+s.id,fix:'Change the direction',ok:'It is right',go:()=>{outcome.close();routeCorrect()}}:null
}
function askShow(row,far){
 const s=row?.m.route,q=s&&outcome.className.startsWith('passed')?askFor(row,far):null;
 if(!q||askDone.has(q.key)){if(far&&!q)$('outGPS').textContent=far;return}
 const box=$('outOdd');
 if(!box.hidden&&!box.querySelector?.('#askFix')){$('outGPS').textContent=q.text;$('outMap').hidden=true;return}
 $('outGPS').textContent='';outcome.className='passed odd';$('outTitle').textContent='Saved. Please check it';
 box.hidden=false;box.innerHTML='<span>'+esc(q.text)+'</span><div class="askRow"><button class="btn" id="askFix">'+q.fix+'</button><button class="btn" id="askOk">'+q.ok+'</button></div>';$('outMap').hidden=true;
 const done=()=>{askDone.add(q.key);box.hidden=true;outcome.className='passed';$('outTitle').textContent='Saved on device';if(routeProgress?.slot&&routeActive()?.id===s.id)outMapShow(s)};
 $('askFix').onclick=()=>{try{if(q.go()===true)done()}catch(e){toast(e.message)}};
 $('askOk').onclick=()=>{try{q.yes?.();done()}catch(e){toast(e.message)}}
}
// After a save there is one thing to do: photograph the next patch. The button
// opens the camera itself. Closing the camera again comes back to this screen.
let outBack=false;
function nextPhoto(where=''){
 $('outPrimary').innerHTML=(typeof icon==='function'?icon('camera'):'')+'<span>Next patch photo'+(where?' <small>'+esc(where)+'</small>':'')+'</span>';
 $('outPrimary').onclick=nextStep;
 $('outCircle').hidden=typeof circleCan!=='function'||!circleCan();
 $('outCircle').onclick=()=>{outcome.close();outBack=true;openCircle()}
}
function nextStep(){outcome.close();outBack=true;openScanner()}
$('camera').addEventListener?.('cancel',()=>{if(outBack&&recordId&&!busy&&!captureSession&&!outcome.open)outcome.showModal();outBack=false});
// The saved reading large enough for a glance: depth, how wide, and where.
function savedMessage(row,place,notes=[]){
 const v=values(row.m),e=sandEstimate(row.m),small=[row.fields.stone?stoneText(row.fields.stone)+(stoneSize(row.fields.stone)?' stone.':'.'):'',...sandNotes(row),...notes,spreaderText(row)].filter(Boolean).join(' ');
 $('outMessage').innerHTML='<b class="bigDepth">'+(e?'<small>about</small> ':'')+format(v.depth,2)+' mm'+(e?'':' <small>deep</small>')+'</b> <b class="bigAcross">'+(e?'About ':'')+format(v.mean,0)+' mm across'+(e?', between '+e.least+' and '+e.most:'')+'</b> <span class="bigPlace">'+esc(place)+'</span>'+(small?' <small class="outNotes">'+esc(small)+'</small>':'')
}
function savedFeedback(row,odd=''){
 if(row.m.route&&routeSaved(row)){spreaderFeedback(row);return oddShow(row,odd)}
 const v=values(row.m);
 const missing=placeMissing(row);
 displayOutcome('passed','Saved on device','','',()=>{});nextPhoto(stoneNext());
 $('outLayout').hidden=false;$('outLayout').textContent='Change stone size';$('outLayout').onclick=()=>changeSheet(()=>savedFeedback(records.find(r=>r.id===row.id)||row));
 // The place can wait, so it is a small button here and a reminder on the start screen.
 $('outMore').hidden=false;$('outMore').textContent=missing.length?'Set position':'Change position';
 $('outMore').onclick=()=>{outcome.close();placeSheet(records.find(r=>r.id===row.id)||row,saved=>savedFeedback(saved||records.find(r=>r.id===row.id)||row))};
 savedMessage(row,[row.fields.chain&&'CH '+row.fields.chain+' m',row.m.position].filter(Boolean).join(' · ')||'No position yet. Sort it later.',v.hand?['Your own readings.']:[]);
 gpsLabel(row.m);spreaderFeedback(row);oddShow(row,odd)
}
// A spreader result is saved at once. Ruler readings can then be added to the
// same test, which keeps both and uses the ruler for the depth.
function spreaderText(row){
 const photo=spreaderMean(row.m),v=values(row.m);
 return !photo?'':v.hand?spreaderGap(photo,v.mean):(row.m.burst?.mode==='Live check'?'Read from live video, not from a photo: check it with a ruler. ':row.m.burst?.mode==='Circle camera'?'Taken with the circle camera: check it with a ruler. ':'')+'From the photo, not yet proven.'
}
function spreaderFeedback(row){
 const photo=spreaderMean(row.m),v=values(row.m);
 $('outRuler').hidden=!photo||!!v.hand;
 if(!photo)return;
 $('outRuler').onclick=()=>{outcome.close();typeDiameters(true,true)}
}
// Diameter ends run clockwise from the right side of the photo.
const edgeSide=i=>['right','bottom right','bottom','bottom left','left','top left','top','top right'][(Math.floor(i/2)+4*(i%2))%8];
let failedShots=0;
function failureReason(state){
 const failed=state.burst?.rows.find(x=>!x.ds);
 const gate=failed?.reason||photoGate(state);
 const weak=failed?.weak||state.weak;
 if(gate==='shape'&&failed?.shade?.learnt==='ring')return 'The edge of the sand isn\'t clear, so no size was given. If loose sand lies around the patch, clear it without touching the patch.';
 if((gate==='edge'||gate==='shape')&&weak?.length&&weak.length<5){
  const over=(failed?.over||[])[0];
  return over!==undefined?'Something seems to be lying over the '+edgeSide(over)+' edge of the sand (D'+(1+Math.floor(over/2))+').':
   'The app could not read the '+edgeSide(weak[0])+' edge of the sand (D'+(1+Math.floor(weak[0]/2))+').'
 }
 return (reasons[gate]||reasons.incomplete)[1]
}
function retakeFeedback(){
 const reason=failureReason(m);
 displayOutcome('retry','Retake',reason,'Retake now',()=>{
 pendingPosition=m.position;
 startShot()
 });
 $('outGPS').textContent='No depth recorded · Version '+APP_VERSION;
 if(++failedShots>=2||m.burst?.rows.some(r=>r.reason==='small')){
  $('outSecondary').textContent='Type in 4 tape measurements';
  $('outSecondary').onclick=()=>{outcome.close();$('edit').click()}
 }
 if(m.route){$('outMore').hidden=false;$('outMore').onclick=()=>{outcome.close();routeSheet()}}
}
function confirmedPosition(){
 return !!(m.frame?.valid&&(m.frame.spreader||(m.frame.compact?pairChecked:frameChecked)))
}
// Says saved only when the reading was read back from the database.
function keptFeedback(row,kept){
 keptShown=row;$('outOdd').hidden=false;
 if(kept.small){
  outcome.className='passed odd';$('outTitle').textContent='Reading saved';
  $('outOdd').innerHTML='<span id="outKept">'+(kept.edit?'':'The full photo is not stored yet. ')+keptWhy(kept.why)+' The app keeps trying by itself. Keep this page open.</span>';return
 }
 displayOutcome('retry','NOT stored yet. Keep this open','','Try again now',()=>{if(!outcome.open)outcome.showModal();$('outKept').textContent='Trying again…';keptRetry()});
 $('outMessage').innerHTML='<b class="bigDepth">'+depthText(row.m)+'</b>'+esc([row.m.position,sandWords(row.m)].filter(Boolean).join(' · '));
 $('outOdd').hidden=false;$('outOdd').innerHTML='<span id="outKept">'+keptWhy(kept.why)+' Free some space. The app keeps trying by itself.'+(kept.edit?' The test as it was before this change is still stored.':' Write the depth down in case the app closes.')+'</span>';
 $('outSecondary').textContent='Next patch photo';$('outSecondary').onclick=nextStep
}
async function autoResult(gpsPromise,attemptID){
 const state=m,seq=loadSeq;
 if(state.sample)return;
 if(!values(state).depth){
  if(photoGate(state)==='spacing'){
   displayOutcome('verify','Check target size',reasons.spacing[1],'Check targets',()=>{
    openFrame();
    const done=$('frameDone'),originalDone=done.onclick;
    done.onclick=()=>{originalDone();if(confirmedPosition()&&values(m).depth)autoResult(gpsPromise)}
   });
   return
  }
  retakeFeedback();return
 }
 if(gpsPromise&&!m.gps)$('locate').disabled=true;
 displayOutcome('saving','Saving…','Checking the local copy','','');
 busy=true;
 const row={id:attemptID||(state.route?'SP-'+state.route.id+'-'+state.route.key:'SP-'+crypto.randomUUID().toUpperCase()),time:Date.now(),blob,original:cp(original),m:{...cp(state),design:guideOf(guideHere())},fields:Object.fromEntries(fields.map(k=>[k,$(k).value]))};
 const first=row.id;keptNote(row);let stored=true;const arrived=state.burst?.arrived;
 try{await within(verifiedPut(row,!!attemptID),45000);keptDrop(first,row.id)}
 catch(e){
  if(e?.told){
   $('locate').disabled=false;dirty=true;draftSave();keptDrop(first,row.id);displayOutcome('retry','Not saved',e.message,'Review photo',()=>{});$('outSecondary').hidden=true;return}
  // The reading counts and the work goes on. The photo stays in memory and is
  // stored as soon as the phone allows it.
  console.error('Save',e);stored=false;keptDrop(first);await keptHold(row,false,e)
 }finally{busy=false}
 failedShots=0;recordId=row.id;dirty=false;
 records=[row,...records.filter(r=>r.id!==row.id)];
 if(stored){draftClear();if(arrived)arrivedClear(arrived)}
 // The test is safe by now, so nothing that goes wrong in the display may say otherwise.
 for(const step of [()=>stoneSaved(row,true),syncExcel,stationUpdate,update,()=>savedFeedback(row,oddCheck(row))])try{step()}catch(e){console.error(e);if(outcome.className==='saving')displayOutcome('passed','Saved on device',depthText(row.m),'Next patch photo',openScanner)}
 if(!stored){const kept=[...keptRows.values()].find(k=>k.row===row);if(kept)keptFeedback(row,kept)}
 if(!gpsPromise||row.m.gps)return;
 gpsPending.add(row);settleLocation(gpsPromise,row,seq,state)
}
const gpsPending=new Set();
// A patch that got no GPS takes that of another patch at the same stop, a few
// metres away, and says so. The chainage never uses it.
async function gpsShare(stop){
 if(pref('autoGPS')==='0')return 0;let n=0;
 const at=r=>Date.parse(r.fields.date)||r.time,here=records.filter(r=>r.m.route&&!r.m.sample&&r.m.route.id===stop.id&&r.m.route.station===stop.station),own=here.filter(r=>r.m.gps?.acc<=30&&!r.m.gps.shared);
 if(own.length)for(const r of here){
  if(r.m.gps||r.m.gpsOff||r.m.imported||gpsPending.has(r)||!values(r.m).depth)continue;
  const from=own.reduce((a,b)=>Math.abs(at(b)-at(r))<Math.abs(at(a)-at(r))?b:a);if(Math.abs(at(from)-at(r))>432e5)continue;
  const fix={...from.m.gps,acc:Math.round(from.m.gps.acc+15),source:'Another patch at this stop',shared:true};
  while(busy)await new Promise(k=>setTimeout(k,60));
  try{
   if(!await addGPSIfUnchanged(r,fix))continue;
   const cached=records.find(x=>x.id===r.id);if(cached&&!cached.m.gps)cached.m.gps=fix;
   if(recordId===r.id&&!m.gps&&!m.gpsOff){m.gps=fix;roadView();update()}
   n++;syncExcel();if(typeof gpsPlaced==='function')gpsPlaced(r)
  }catch(e){console.error('GPS of the stop',e)}
 }
 return n
}
async function settleLocation(gpsPromise,row,seq,state){
 // A slow GPS fix belongs only to this capture, even after the next shot starts.
 try{
  const fix=await gpsPromise;
  // A save under way, such as ruler readings, goes first.
  while(busy)await new Promise(r=>setTimeout(r,60));
  gpsPending.delete(row);
  if(!fix){
   if(row.m.route)await gpsShare(row.m.route);
   const now=records.find(r=>r.id===row.id)||row;
   if(typeof toast==='function')toast(now.m.gps?testName(row)+' got its GPS from another patch at this stop.':testName(row)+' has no GPS'+(row.m.route?' yet. The next patch at this stop can fill it in':'')+'. Carry on.');
   return
  }
  if(seq===loadSeq&&m===state&&!state.gps){state.gps=fix;roadView();update()}
  const attached=await addGPSIfUnchanged(row,fix);
  if(attached){
   if(recordId===row.id&&!m.gps&&!m.gpsOff){m.gps=fix;roadView();update()}
   const cached=records.find(r=>r.id===row.id);
   if(cached&&!cached.m.gps)cached.m.gps=fix;
   syncExcel();farToast(row,fix);if(typeof gpsPlaced==='function')gpsPlaced(row)
   if(row.m.route)await gpsShare(row.m.route)
  }else if(seq===loadSeq&&recordId===row.id){dirty=true;toast('Review the location and update the saved test.')}
 }catch{if(seq===loadSeq){dirty=true;toast('GPS update failed. Update the test to retry.')}}
 finally{
  gpsPending.delete(row);
  if(seq===loadSeq&&m===state){
   $('locate').disabled=false;
   if(outcome.open&&outcome.className.startsWith('passed'))gpsLabel(state)
  }
 }
}
// The fix came after the saved screen was closed, so its warning needs a place.
function farToast(row,fix){
 const far=recordId===row.id&&outcome.open?'':routeFar({...row.m,gps:fix},records)||typedFar(row,fix)||(typeof wayAsk==='function'?wayAsk(records.find(r=>r.id===row.id)):'');
 if(far)toast(testName(row)+'. '+far)
}
// A ruler or tape test is often saved before the phone has a fix.
const savedCaptures=new Map();
async function lateGPS(seq,fix){
 const row=records.find(r=>r.id===savedCaptures.get(seq)),here=seq===loadSeq&&recordId===row?.id;
 if(here)$('locate').disabled=false;
 try{
  if(!row||row.m.gps)return;
  if(!fix){if(!here)toast('The last test has no GPS.');return}
  if(await addGPSIfUnchanged(row,fix)){
   const cached=records.find(r=>r.id===row.id);if(cached&&!cached.m.gps)cached.m.gps=fix;
   if(here&&!m.gps){m.gps=fix;roadView();update()}
   syncExcel();farToast(row,fix);if(typeof gpsPlaced==='function')gpsPlaced(row)
  }
 }catch{toast('GPS could not be added to the last test. Open it in Register and use GPS there.')}
 finally{if(here&&outcome.open&&outcome.className.startsWith('passed'))gpsLabel(m)}
}
async function addGPSIfUnchanged(row,fix,tries=3){
 if(keptGPS(row,fix))return true;
 // The capture time identifies the photo, so editing its notes first is fine.
 const same=copy=>copy&&photoSize(copy)===photoSize(row)&&copy.m.burst?.capturedAt===row.m.burst?.capturedAt&&copy.m.burst?.arrived===row.m.burst?.arrived;
 const copy=await storeData('get',row.id);if(!same(copy))return false;
 if(copy.m.gps)return copy.m.gps.at===fix.at;
 // Readings changed while this is written belong to a newer save: start again.
 const time=copy.time,mine=now=>same(now)&&!now.m.gps&&now.time===time;
 // Writing the test again writes its photo again. Hold the photo first and check
 // it afterwards: with the storage nearly full the second write can spoil it.
 if(recordId===row.id&&blob&&photoBytes.has(blob)&&blob.size===photoSize(copy)&&m.burst?.capturedAt&&m.burst.capturedAt===copy.m.burst?.capturedAt)copy.blob=blob;
 const bytes=await photoRead(copy.blob);if(!bytes)return false;
 const old=copy.m;copy.m={...old,gps:fix};
 try{await storeRow('swap',copy,mine);if(typeof fileMissed==='function')fileMissed(row.id);return true}
 catch(e){
  if(e?.told){while(busy)await new Promise(r=>setTimeout(r,60));return tries>1?addGPSIfUnchanged(row,fix,tries-1):false}
  const left=await storeData('get',row.id).catch(()=>null),whole=left&&await samePhoto(left.blob,bytes).catch(()=>false);
  if(!whole||left.m.gps){const again={...row,blob:photoMade(bytes,copy.blob.type),m:{...row.m,gps:fix}};records=records.map(r=>r.id===row.id?again:r);await keptHold(again,false,e);syncExcel();return true}
  throw e
 }
}
