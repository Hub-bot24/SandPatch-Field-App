'use strict';
const outcome=$('outcome');
function displayOutcome(kind,title,message,action,fn){
 $('outRuler').textContent='Add my 4 ruler readings';
 $('outOdd').hidden=$('outRuler').hidden=$('outTurn').hidden=$('outStep').hidden=$('outLayout').hidden=$('outMore').hidden=true;
 outcome.className=kind;
 $('outTitle').textContent=title;
 $('outMessage').textContent=message;
 $('outGPS').textContent='';$('outGPS').className='';
 $('outPrimary').textContent=action;
 $('outPrimary').onclick=()=>{outcome.close();fn()};
 $('outSecondary').onclick=()=>outcome.close();
 $('outSecondary').textContent=kind==='saving'?'':'Review photo';
 $('outSecondary').hidden=$('outPrimary').hidden=kind==='saving';
 if(!outcome.open)outcome.showModal()
}
outcome.oncancel=e=>{if(outcome.className==='saving')e.preventDefault()};
function gpsLabel(state){
 $('outGPS').textContent=state.gps&&Number.isFinite(state.gps.acc)?(state.gps.acc>20?'Weak GPS':'GPS attached')+' · ±'+Math.ceil(state.gps.acc)+' m':state.gps?'Photo GPS attached':$('locate').disabled?'Finding GPS… Stay at this patch.':'No GPS saved. '+(typeof locationHelp==='function'?locationHelp():'');
 $('outGPS').className=state.gps&&!(state.gps.acc>20)||$('locate').disabled?'':'gpsWarn';
}
function nextStep(){
 if(!m.position||!$('road').value.trim()||!$('chain').value){
 $('roadPanel').scrollIntoView({behavior:'smooth',block:'start'});
 if(!$('road').value)$('road').focus({preventScroll:true});
 return
 }
 nextPatch()
}
// Below this the sand patch may not read the surface properly (Part 4K, 6.2.2).
const smoothNote=depth=>depth<.5?'. Very smooth, so judge the texture by eye as well.':'';
function savedFeedback(row,odd=''){
 if(row.m.route&&routeSaved(row)){spreaderFeedback(row);return oddShow(row,odd)}
 const v=values(row.m);
 const located=row.m.position&&row.fields.road&&row.fields.chain;
 displayOutcome('passed','Saved on device',format(v.depth,2)+' mm · '+(v.hand?'Manual readings':'Four diameters measured')+(workbook?' · Excel ready':'')+smoothNote(v.depth),located?'Next position':'Set road position',nextStep);
 gpsLabel(row.m);spreaderFeedback(row);oddShow(row,odd)
}
// A spreader result is saved at once. Ruler readings can then be added to the
// same test, which keeps both and uses the ruler for the depth.
function spreaderFeedback(row){
 const photo=spreaderMean(row.m),v=values(row.m);
 $('outRuler').hidden=!photo||!!v.hand;
 if(!photo)return;
 $('outMessage').textContent=$('outMessage').textContent.replace(/\.$/,'')+'. '+(v.hand?spreaderGap(photo,v.mean):'Spreader reading, not yet proven'+(trimNote()?', '+trimNote():'')+'.');
 $('outRuler').onclick=()=>{outcome.close();typeDiameters(true,true)}
}
// Diameter ends run clockwise from the right side of the photo.
const edgeSide=i=>['right','bottom right','bottom','bottom left','left','top left','top','top right'][(Math.floor(i/2)+4*(i%2))%8];
let failedShots=0;
function failureReason(state){
 const failed=state.burst?.rows.find(x=>!x.ds);
 const gate=failed?.reason||photoGate(state);
 const weak=failed?.weak||state.weak;
 if((gate==='edge'||gate==='shape')&&weak?.length&&weak.length<5)return 'Can\'t see the '+edgeSide(weak[0])+' edge of the sand (D'+(1+Math.floor(weak[0]/2))+'). Clear anything lying on that side and retake.';
 return (reasons[gate]||reasons.incomplete)[1]
}
function retakeFeedback(){
 const reason=failureReason(m);
 displayOutcome('retry','Retake',reason,'Retake now',()=>{
 pendingPosition=m.position;
 launchScanner(false)
 });
 $('outGPS').textContent='No depth recorded';
 // Never a dead end. If the spreader was read the scale is known, so the
 // sand edge can be set by hand on the photo. If not, after a second
 // failure, the ruler readings can be typed.
 ++failedShots;
 if(m.frame?.valid&&m.frame.spreader){
  $('outMessage').textContent=reason+' Or set the edge yourself on the photo.';
  $('outSecondary').textContent='Set the edge by hand';
  $('outSecondary').onclick=()=>{outcome.close();C.scrollIntoView({block:'center'})}
 }else if(failedShots>=2){
  $('outSecondary').textContent='Type in 4 tape measurements';
  $('outSecondary').onclick=()=>{outcome.close();$('edit').click()}
 }
 if(m.route){$('outMore').hidden=false;$('outMore').onclick=()=>{outcome.close();routeSheet()}}
}
function confirmedPosition(){
 return !!(m.frame?.valid&&(m.frame.spreader||(m.frame.compact?pairChecked:frameChecked)))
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
 try{
  await verifiedPut(row,!!attemptID);failedShots=0;draftClear();stoneSaved(row,true);
  records=[row,...records.filter(r=>r.id!==row.id)];
  syncExcel();recordId=row.id;dirty=false;stationUpdate();update();savedFeedback(row,oddCheck(row));
 }catch(e){
  $('locate').disabled=false;dirty=true;draftSave();
  if(e?.told){displayOutcome('retry','Not saved',e.message,'Review photo',()=>{});$('outSecondary').hidden=true;return}
  displayOutcome('retry','Save unconfirmed','Keep the photo open. Check device storage and try saving again.','Try saving again',()=>autoResult(gpsPromise,row.id));
  return
 }finally{busy=false}
 if(!gpsPromise||row.m.gps)return;
 settleLocation(gpsPromise,row,seq,state)
}
async function settleLocation(gpsPromise,row,seq,state){
 // A slow GPS fix belongs only to this capture, even after the next shot starts.
 try{
  const fix=await gpsPromise;
  if(!fix){if(seq!==loadSeq&&typeof toast==='function')toast('The last test has no GPS.');return}
  if(seq===loadSeq&&m===state&&!state.gps){state.gps=fix;roadView();update()}
  const attached=await addGPSIfUnchanged(row,fix);
  if(attached){
   const cached=records.find(r=>r.id===row.id);
   if(cached&&!cached.m.gps)cached.m.gps=fix;
   syncExcel()
  }else if(seq===loadSeq&&recordId===row.id){dirty=true;toast('Review the location and update the saved test.')}
 }catch{if(seq===loadSeq){dirty=true;toast('GPS update failed. Update the test to retry.')}}
 finally{
  if(seq===loadSeq&&m===state){
   $('locate').disabled=false;
   if(outcome.open&&outcome.className.startsWith('passed'))gpsLabel(state)
  }
 }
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
   syncExcel()
  }
 }catch{toast('GPS could not be added to the last test. Open it in Register and use GPS there.')}
 finally{if(here&&outcome.open&&outcome.className.startsWith('passed'))gpsLabel(m)}
}
async function addGPSIfUnchanged(row,fix){
 // The capture time identifies the photo, so editing its notes first is fine.
 const tx=await storeTx('tests','readwrite');
 return new Promise((ok,bad)=>{
 const tab=tx.objectStore('tests'),get=tab.get(row.id);let changed=false;
 get.onsuccess=()=>{
  const copy=get.result;
  if(copy&&!copy.m.gps&&copy.blob.size===row.blob.size&&copy.m.burst?.capturedAt===row.m.burst?.capturedAt){copy.m.gps=fix;tab.put(copy);changed=true}
 };
 tx.oncomplete=()=>ok(changed);tx.onabort=tx.onerror=()=>bad(tx.error)
 })
}
