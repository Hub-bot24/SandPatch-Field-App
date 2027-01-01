'use strict';
let offlineReady=false;
function homeScreen(){
 ++loadSeq;$('locate').disabled=false;const last=m;
 if(testerNext!==null){$('tester').value=testerNext;testerNext=null}
 if(roadMemory){for(const k in roadMemory)$(k).value=roadMemory[k];roadMemory=null}
 m=newState('New test',true);m.welcome=true;m.vol=currentTool().vol;
 if(last){m.lanes=last.lanes;m.centreLane=last.centreLane;m.left=last.left;m.right=last.right}
 historyStack=[];dirty=false;recordId=null;pendingPosition='';img=null;blob=null;
 for(const k of ['date','notes','offset'])$(k).value='';
 $('work').classList.add('starting');showWork();roadView();stoneShow();drawTools();
 $('today').textContent=new Date().toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short',year:'numeric'});
 $('gps').textContent=pref('autoGPS')==='0'?'GPS off in preferences':'GPS requested on capture';
 fieldStatus();applyUpdate()
}
function storageFailure(){
 $('dbState').textContent='Device storage unavailable. Do not rely on this browser to save tests.';
 $('network').textContent='Storage error';toast('Check storage before starting a test.')
}
function saveError(message){return Object.assign(Error(message),{told:true})}
async function verifiedPut(row,retry=false){
 const s=row.m.route,seq=loadSeq;let copy=null;
 // Another window may have changed this test since it was opened here.
 if(row.id===recordId&&openTime){
  const now=await storeData('get',row.id);
  if(now&&now.time!==openTime&&!sameSaved(now,row))throw saveError('This test was changed in another window, or after this edit was started. Open it again from Register, then make your change.');
  await fullerPhoto(now,row,true)
 }
 if(s){
  if(!routeMatches(row,s))throw saveError('The road or chainage no longer matches the run. Open the unsaved test from the start screen.');
  if(pref(routeKey)!==routeRaw)throw saveError('The run changed in another window. Close the other window, reopen SandPatch and open the unsaved test.');
  if(values(row.m).depth){
   const plan=routeStore.plans.find(p=>p.id===s.id),live=plan&&routeOrder(plan,s.station).find(x=>x.key===s.key);
   // A saved test stays editable after its run list was repaired, and where a file
   // or another phone has brought a second test to its spot.
   const own=row.id===recordId&&records.some(r=>r.id===row.id&&r.m.route?.id===s.id&&r.m.route.key===s.key&&values(r.m).depth),kept=!plan&&own;
   if(!kept&&(!live||!routeMatches(row,live)))throw saveError('The lanes changed, so this position no longer exists. Restore the layout to save it.');
   if(!own&&records.some(r=>r.id!==row.id&&r.id!==recordId&&r.m.route?.id===s.id&&r.m.route.key===s.key&&!r.m.sample&&routeMatches(r,s)&&values(r.m).depth))throw saveError(s.position+' already has a saved result. Delete or move that test first.');
  }
  if(row.id!==recordId&&values(row.m).depth){
   // A withheld test may hold the first ID for this position. Keep it and use another.
   const base=slotId(s);row.id=base;
   for(let n=2;;n++){
    const old=await storeData('get',row.id);
    if(retry&&sameSaved(old,row)){row.time=old.time;row.blob=old.blob;return}
    if(!old||routeMatches(old,s)&&values(old.m).depth)break;
    row.id=base+'-R'+n
   }
   copy=await storeRow('add',row)
  }else copy=await storeRow('put',row)
 }else copy=await storeRow('put',row);
 // The list keeps the stored photo, not a second one in memory.
 row.blob=copy.blob;photoShare(row);openTime=row.time;savedCaptures.set(seq,row.id)
}
function connectionLabel(){
 if(typeof fieldStatus==='function')fieldStatus();
 $('network').textContent=offlineReady?(navigator.onLine?'Offline ready':'Offline mode'):(navigator.onLine?'Device storage':'Offline · keep open');
 if($('prepareOffline')&&offlineReady)$('prepareOffline').textContent='Recheck offline files';
 if($('offlineStatus'))$('offlineStatus').textContent=offlineReady?'Offline files verified. Recheck before leaving coverage.':'Offline reopening unverified. Keep this page open.';
}
// Install the offline copy without being asked. A new version waits until the
// start screen is showing, so an update never interrupts a test.
let updateReady=null;
let restoring=false;
function updateIdle(){return !!m?.welcome&&!restoring&&!keptRows.size&&!lastDeleted&&$('log').hidden&&!busy&&!captureSession&&!phoneOpen&&!$('modal').open&&!$('outcome').open}
function applyUpdate(){
 if(!updateReady||!updateIdle())return;
 const w=updateReady;updateReady=null;
 // Nothing can be started in the second before the page opens again.
 document.body.inert=true;setTimeout(()=>{document.body.inert=false},6000);
 w.postMessage('activate')
}
async function autoOffline(){
 const sw=navigator.serviceWorker;if(!sw)return;
 let controlled=!!sw.controller;
 sw.addEventListener('controllerchange',()=>{if(controlled)location.reload();controlled=true});
 try{
  const reg=await sw.register('./sw.js',{updateViaCache:'none'});
  let asked=Date.now();
  const ask=()=>{asked=Date.now();reg.update().catch(()=>{})};
  const waiting=()=>{if(reg.waiting&&sw.controller){updateReady=reg.waiting;applyUpdate()}};
  waiting();
  reg.addEventListener('updatefound',()=>reg.installing?.addEventListener('statechange',waiting));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&navigator.onLine)ask()});
  // A download cut off by poor signal is tried again while the start screen
  // stays open, and an update held back by an open window goes in once it closes.
  setInterval(()=>{
   if(document.hidden||!updateIdle())return;
   if(reg.waiting)return waiting();
   if(!reg.installing&&navigator.onLine&&Date.now()-asked>60000)ask()
  },5000);
  await sw.ready;await new Promise(r=>setTimeout(r,300));await checkOffline()
 }catch{connectionLabel()}
}
async function checkOffline(){
 const sw=navigator.serviceWorker?.controller;
 offlineReady=false;
 if(sw)try{
 offlineReady=await new Promise(resolve=>{
 const channel=new MessageChannel(),timer=setTimeout(()=>resolve(false),3000);
 channel.port1.onmessage=e=>{clearTimeout(timer);resolve(e.data===true);channel.port1.close()};
 sw.postMessage('check',[channel.port2])
 })
 }catch{}
 connectionLabel()
}
async function prepareOffline(){
 const b=$('prepareOffline');b.disabled=true;b.textContent='Checking files…';
 try{
  if(!navigator.serviceWorker)throw Error();
  if(navigator.serviceWorker.controller){if(navigator.onLine)navigator.serviceWorker.getRegistration().then(r=>r?.update()).catch(()=>{});await checkOffline();if(offlineReady)return}
  const reg=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
  if(!reg.active||!navigator.serviceWorker.controller)await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error()),18000))]);
  if(!navigator.serviceWorker.controller)await new Promise(resolve=>{navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true});setTimeout(resolve,2000)});
  await checkOffline();
  if(!offlineReady)throw Error();
  b.textContent='Recheck offline files'
 }catch{b.textContent='Retry offline setup';if($('offlineStatus'))$('offlineStatus').textContent='Setup unconfirmed. Keep this page open and retry when connected.'}
 finally{b.disabled=false}
}
window.addEventListener('online',checkOffline);window.addEventListener('offline',checkOffline);
navigator.serviceWorker?.addEventListener('controllerchange',checkOffline);
// What a backup could not take along, by name.
const backupWords=({skipped=[],damaged=[]})=>{
 const list=a=>a.slice(0,5).join('; ')+(a.length>5?' and '+(a.length-5)+' more':'');
 return (damaged.length?' Full photo damaged, readings kept: '+list(damaged)+'.':'')+(skipped.length?' Too damaged to take along: '+list(skipped)+'.':'')
};
async function packBackup(list,profiles,plans=[]){
 const photos=[],items=[];
 for(const {blob,...row} of list){
 // A photo that cannot be read leaves its readings in the file, without it.
 const had=photoBytes.has(blob),bytes=new Uint8Array(await photoRead(blob)||0);
 items.push({row,type:blob?.type,size:bytes.length,crc:crc32(bytes)});photos.push(bytes.length?blob:new Blob([]));
 // Not held on to: thousands of photos would not fit in the phone's memory.
 if(!had)photoBytes.delete(blob)
 }
 const meta=utf.encode(JSON.stringify({items,profiles,plans})),head=new DataView(new ArrayBuffer(12));
 head.setUint32(0,0x53504234);head.setUint32(4,meta.length);head.setUint32(8,crc32(meta));
 return new Blob([head.buffer,meta,...photos],{type:'application/octet-stream'})
}
async function unpackBackup(file){
 const head=new DataView(await file.slice(0,12).arrayBuffer()),length=head.getUint32(4);
 if(head.getUint32(0)===0x504b0304)return unpackDay(file);
 if(head.getUint32(0)!==0x53504234||length>file.size-12)throw Error();
 let pos=12+length;
 const meta=new Uint8Array(await file.slice(12,pos).arrayBuffer());
 if(crc32(meta)!==head.getUint32(8))throw Error();
 const saved=JSON.parse(new TextDecoder().decode(meta));
 const result=await backupRows(saved,({size,type})=>{const blob=file.slice(pos,pos+size,type);pos+=size;return blob});
 if(pos!==file.size)throw Error();
 return result
}
// Check every test and photo before any of them is brought in. A test that cannot
// be used is left out and named (`skipped`), and one without its photo comes back
// with its readings (`damaged`), so that one of them never holds back the rest.
async function backupRows({items,profiles,plans=[]},photo){
 const rows=[],skipped=[],damaged=[],seen=new Set(),called=r=>[r?.fields?.road,r?.m?.position,String(r?.fields?.date||'').replace('T',' ')].filter(x=>x&&typeof x==='string').join(' · ')||String(r?.id||'A test without a name');
 for(const t of [...profiles.list,...(profiles.history||[])])if(checkTool(t,[])||typeof t.id!=='string'||!Number.isInteger(t.rev))throw Error();
 for(const {row,type,size,crc,path} of items){
  if(!Number.isSafeInteger(size)||size<0)throw Error();
  let blob=null;try{blob=photo({size,path,type:type||'image/jpeg'})}catch{}
  try{
   if(!/^SP-[A-Z0-9-]+$/i.test(row.id)||seen.has(row.id)||!row.fields||!row.m||row.m.sample)throw Error('Not a test');
   rowSound(row);if(!Number.isFinite(row.m.vol))throw Error('No volume');
   for(const r of [...row.m.burst?.rows||[],...row.original?.burst?.rows||[]])if(typeof r.preview!=='string'||!/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(r.preview))r.preview='';
   dataRow(row);
   const good=size>0&&/^image\/(png|jpeg|jpg|webp|avif|gif|heic|heif|bmp)$/i.test(type||'image/jpeg')&&blob?.size===size&&crc32(new Uint8Array(await blob.arrayBuffer()))===crc;
   rows.push(good?{...row,blob}:smallCopy(row));seen.add(row.id);if(!good)damaged.push(called(row))
  }catch(e){console.error('Backup, test left out',row?.id,e);skipped.push(called(row))}
 }
 return {rows,profiles,plans,skipped,damaged}
}
// Sharing loads a whole file into the phone's memory, so a big backup is made in
// parts. Each part is a backup of its own and can be restored in any order.
async function backup(all=null){
 const b=$('backupNow');if(b){b.disabled=true;b.textContent='Preparing backup…'}
 try{
 const at=Date.now(),mine=(await allRows()).filter(r=>!r.m.sample).sort(jobSort),since=+pref(backupKey)||0,missed=backupLeft(),fresh=mine.filter(r=>r.time>since||missed.has(r.id));
 fileNews.clear();
 if(all===null&&since&&jobParts(mine).length>1){
  const n=jobParts(mine).length;
  modal('Save backup','<div class="runBox"><p>'+(mine.length-fresh.length)+' of '+mine.length+' tests are in an earlier backup or Finish day file.</p><button class="btn primary full" id="backupNew"'+(fresh.length?'':' disabled')+'>'+(fresh.length?'Only the '+fresh.length+' new test'+(fresh.length===1?'':'s'):'Nothing new to back up')+'</button><button class="btn full" id="backupAll">Everything again, in '+n+' files</button></div>');
  on('backupNew',()=>backupStart(false));on('backupAll',()=>backupStart(true));return
 }
 const list=all===false?fresh:mine,parts=jobParts(list),many=parts.length>1;
 const left=new Set();
 const step=async i=>{
  const part=parts[i]||[],file=await packBackup(part,toolsDB,routeStore.plans),seen=await unpackBackup(file),name=many?'part'+(i+1)+'of'+parts.length:'';
  offerFile(file,(many?'-'+name:'')+'.spbackup',many?'Backup, part '+(i+1)+' of '+parts.length:'Backup ready',seen.rows.length+' tests with photos. Send it to yourself or save it to Files, then keep a copy off this phone.'+backupWords(seen),()=>{
   const whole=new Set(seen.rows.filter(r=>!r.small||part.find(x=>x.id===r.id)?.small).map(r=>r.id));for(const r of part)if(!whole.has(r.id))left.add(r.id);
   if(i+1===parts.length||!many){backupSaved(at,[...left,...fileNews]);syncExcel();return}
   if($('backupNext'))return;
   $('fileMsg').insertAdjacentHTML('afterend','<button class="btn primary full" id="backupNext">Next: part '+(i+2)+' of '+parts.length+'</button>');
   on('backupNext',()=>{$('backupNext').disabled=true;$('backupNext').textContent='Preparing part '+(i+2)+'…';step(i+1).catch(failed)})
  })
 };
 const failed=e=>{console.error('Backup',e);modal('Backup failed','<p>Your tests are still on this phone. Free some storage and try again.</p>')};
 await step(0)
 }catch(e){console.error('Backup',e);if($('backupMsg'))$('backupMsg').textContent='Backup failed. Check available storage and retry.';else modal('Backup failed','<p>Your tests are still on this phone. Free some storage and try again.</p>')}
 finally{if(b){b.disabled=false;b.textContent='Save backup'}}
}
function backupStart(all){modal('Save backup','<p role="status">Preparing backup…</p>');backup(all)}
// The ID of a test in a run ends with this phone, so that two phones that do the
// same spot of the same run never give two tests one ID.
let phoneName='';
function phoneMark(){
 phoneName=phoneName||pref('sandpatch.cloud.phone');
 if(!phoneName){phoneName=Math.random().toString(36).slice(2,10);persist('sandpatch.cloud.phone',phoneName)}
 return phoneName
}
const slotId=s=>'SP-'+s.id+'-'+s.key+'-P'+phoneMark().toUpperCase();
// Two different photos can still have one ID. With the phone in it, the spot was done
// again on that phone and the newer one counts. Without it they are from before that,
// and can come from two phones.
function otherShot(a,b){
 if(/-P[0-9A-Z]{5,}(-R\d+)?$/.test(a.id))return false;
 if(a.m.burst?.capturedAt||b.m.burst?.capturedAt)return !sameShot(a,b);
 return !!a.m.route&&a.fields.date!==b.fields.date&&JSON.stringify(a.m.axes)!==JSON.stringify(b.m.axes)
}
// Then both are kept. The second one gets an ID made from its own photo, which is
// the same on every phone, so that no file brings it in twice.
function shotId(r){
 const s=JSON.stringify(r.m.burst?.capturedAt?[r.m.burst.capturedAt,r.m.burst.arrived]:[r.fields.date]);let a=5381,b=52711;
 for(let i=0;i<s.length;i++){a=a*33^s.charCodeAt(i);b=b*31^s.charCodeAt(i)}
 return r.id.replace(/-S[0-9A-Z]+Z$/,'')+'-S'+((a>>>0).toString(36)+(b>>>0).toString(36)).toUpperCase()+'Z'
}
// The ID under which a test from a file belongs on this phone.
function restoreAs(r,here){
 const ids=[r.id,r.id.replace(/-S[0-9A-Z]+Z$/,''),shotId(r)],id=ids.find(i=>here.has(i)&&!otherShot(here.get(i),r))||ids.find(i=>!here.has(i));
 return !id||id===r.id?r:{...r,id}
}
// The same test in the file and on the phone: the newer one counts, with the full
// photo if either of them has it. Nothing to do gives null.
function restoreOver(old,r){
 if(keptRows.has(old.id)||old.m.sample||otherShot(old,r))return null;
 const same=sameShot(old,r);
 const whole=(row,blob)=>{const {small,...rest}=row;return {...rest,blob,fields:{...row.fields,notes:String(row.fields.notes||'').replace(keptWords,'').trim()}}};
 if(r.time>old.time)return {was:old,row:same&&r.small&&!old.small&&old.blob?.size?whole(r,old.blob):r};
 if(same&&old.small&&!r.small)return {was:old,row:whole({...old,m:old.m.gps||old.m.gpsOff||!r.m.gps?old.m:{...old.m,gps:r.m.gps}},r.blob)};
 // The GPS of a photo can come after the first file was made.
 return same&&!old.m.gps&&!old.m.gpsOff&&r.m.gps&&r.time===old.time?{was:old,row:{...old,m:{...old.m,gps:r.m.gps}}}:null
}
async function restore(file){
 if(!file)return;
 modal('Check backup','<p>Checking every photo and test before importing…</p>');
 try{
 const found=await unpackBackup(file),{profiles,plans}=found,existing=await storeData('getAll'),here=new Map(existing.map(r=>[r.id,r])),rows=found.rows.map(r=>restoreAs(r,here)),newRuns=routeImports(plans),newPlans=routeNewer(plans,rows,existing);
 const fresh=rows.filter(r=>!here.has(r.id)),newer=rows.map(r=>here.has(r.id)&&restoreOver(here.get(r.id),r)).filter(Boolean);
 const empty=!pref(kitKey),newTools=profiles.list.filter(d=>!toolsDB.list.some(x=>x.id===d.id||x.name.toLowerCase()===d.name.toLowerCase()));
 if(!profiles.list.some(d=>d.id===profiles.active))throw Error();
 // A spreader that clashes with one on this phone must not block the tests.
 if(!empty)for(let i=newTools.length;i--;){
  let d=newTools[i];const others=[...toolsDB.list,...newTools.filter(t=>t!==d)];
  if(checkTool(d,others))d={...d,mark:'',name:d.name+' (backup)'};
  if(checkTool(d,others))newTools.splice(i,1);else newTools[i]=d
 }
 if($('mt').textContent!=='Check backup'||!$('modal').open)return;
 confirmM('Restore backup?',fresh.length+' new tests, '+(newer.length?newer.length+' newer or more complete '+(newer.length===1?'copy':'copies')+' of tests already here, ':'')+(newRuns.length+newPlans.length)+' road runs and '+(empty?profiles.list:newTools).length+' spreaders. '+(rows.length-fresh.length-newer.length)+' existing tests skipped. '+(newer.length||newPlans.length?'The newest copy of each is kept.':'Existing records stay unchanged.')+backupWords(found),'Restore',async()=>{
 if(restoring)return;restoring=true;
 modal('Restoring','<p id="restoreNow2" role="status">Bringing back '+fresh.length+' tests. Keep the app open.</p>');let back=0;
 try{
 if(typeof cloudAskFor==='function')await cloudAskFor([...fresh.map(r=>r.id),...newer.map(n=>n.row.id)]);
 // Each photo is copied out of the backup file before it is stored. Safari
 // keeps the whole file for a piece of one, and the photo no longer opens once
 // the app has been closed. One at a time, so a big backup fits in memory.
 for(const r of fresh){
  if(back%5===0&&!await roomSure({blob:{size:8e6}}))throw Error('No room');
  await storeData('add',await photoPack({...r,blob:photoMade(await r.blob.arrayBuffer(),r.blob.type)}));if($('restoreNow2'))$('restoreNow2').textContent='Bringing back test '+ ++back+' of '+fresh.length+'. Keep the app open.'}
 for(const {was,row} of newer){
  if(!await roomSure({blob:{size:8e6}}))throw Error('No room');
  await storeRow('swap',{...row,blob:photoMade(await row.blob.arrayBuffer(),row.blob.type)},now=>now?.time===was.time&&!now.small===!was.small)
 }
 if(newRuns.length||newPlans.length)routeWrite({...routeStore,plans:[...routeStore.plans.map(p=>newPlans.find(x=>x.id===p.id)||p),...newRuns]},false);
 await refreshBook();
 if(!fresh.every(r=>records.some(t=>t.id===r.id&&t.blob.size===r.blob.size)))throw Error();
 persistKit(empty?profiles:{...toolsDB,list:[...toolsDB.list,...newTools],history:[...(toolsDB.history||[]),...(profiles.history||[]).filter(t=>newTools.some(d=>d.id===t.id))]});
 drawTools();stationUpdate();if(!$('log').hidden)renderLog();toast('Restored '+fresh.length+' tests. '+(newer.length?newer.length+' brought up to date.':'Existing tests preserved.'))
 }catch{await refreshBook().catch(()=>{});toast('Restore incomplete. Check the register and available storage, then restore again.')}
 finally{restoring=false;if($('mt').textContent==='Restoring'&&$('modal').open)closeM()}
 })
 }catch(e){console.error('Restore',e);modal('Backup could not be verified','<p>No records imported. Select an intact SandPatch backup or Finish day ZIP from this app.</p>')}
}
// Sharing on iPhone needs its own tap, after the file has been made.
const backupKey='sandpatch.backup.at',backupLeftKey='sandpatch.backup.left';
// Tests that are not in any backup as they are now, although they are older than the
// last one: the photo could not be read then, or the photo or the GPS came later.
const backupLeft=()=>{try{const v=JSON.parse(pref(backupLeftKey)||'[]');return new Set(Array.isArray(v)?v:[])}catch{return new Set()}};
function backupSaved(at,left){const text=JSON.stringify([...new Set(left)]);persist(backupLeftKey,text);if(pref(backupLeftKey)===text)persist(backupKey,String(Math.max(at,+pref(backupKey)||0)))}
const fileNews=new Set();
function fileMissed(id){
 fileNews.add(id);
 if(+pref(backupKey))persist(backupLeftKey,JSON.stringify([...backupLeft().add(id)]));
 if(dayAt()){const last=dayLast();persist(dayLastKey,JSON.stringify({...last,left:[...new Set([...last.left,id])]}))}
}
function offerFile(file,ending,title,note,done){
 const name='SandPatch-TEST-'+now().replace(/:/g,'-')+ending;
 let payload=null;
 try{const p={files:[new File([file],name,{type:file.type||'application/octet-stream'})]};if(navigator.share&&navigator.canShare?.(p))payload=p}catch{}
 modal(title,'<p>'+esc(note)+'</p><p class="toolNote">'+esc(name)+' · '+jobAmount(file.size)+'</p><div class="runBox">'+(payload?'<button class="btn primary full" id="fileShare">Share or save to Files</button>':'')+'<button class="btn full'+(payload?'':' primary')+'" id="fileSave">Download</button></div><p id="fileMsg" role="status"></p>');
 if(payload)on('fileShare',async()=>{
  try{await navigator.share(payload);$('fileMsg').textContent='Done. Check the file arrived.';done?.()}
  catch(e){if(e.name!=='AbortError')$('fileMsg').textContent='Sharing is unavailable. Use Download.'}
 });
 on('fileSave',()=>{
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),120000);$('fileMsg').textContent='Check Downloads for the file.';
  // A download gives no answer, so only the person can say it is there.
  if(done&&!$('fileYes')){$('fileMsg').insertAdjacentHTML('afterend','<button class="btn primary full" id="fileYes">It is there</button>');on('fileYes',()=>{$('fileYes').remove();done()})}
 })
}
function unbackedCount(){const at=+pref(backupKey)||0;const left=backupLeft();return records.filter(r=>!r.m.sample&&(r.time>at||left.has(r.id))).length}
let storageAsked=false;
function protectStorage(){if(storageAsked)return;storageAsked=true;navigator.storage?.persist?.().catch(()=>{})}
const isPhoneApp=()=>navigator.standalone===true||!!window.matchMedia?.('(display-mode: standalone)').matches;
const isApple=()=>/iPhone|iPad|iPod/.test(navigator.userAgent||'')||/Mac/.test(navigator.userAgent||'')&&navigator.maxTouchPoints>1;
function installHelp(){
 modal('Add to Home Screen','<ol class="steps"><li>Tap the <b>Share</b> button in Safari.</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open SandPatch from the new icon once while you have signal.</li></ol><p>Always use the icon after that. Safari and the icon keep <b>separate</b> records.'+(records.some(r=>!r.m.sample)?' You have tests saved here in Safari. Save a backup first, then restore it in the icon version.':'')+'</p><div class="actions"><button class="btn dark full" id="installDone">Done</button></div>');
 on('installDone',closeM)
}
function fieldStatus(){
 const box=$('fieldStatus');if(!box||typeof records==='undefined')return;
 const items=[];
 const unsafe=keptUnsafe();
 if(keptRows.size)items.push(['kept',unsafe?unsafe+(unsafe===1?' test':' tests')+' NOT stored. Keep open':'Photo not stored yet. Keep open','warn']);
 if(keptDraft)items.push(['draft',keptDrafts.length+' unsaved test'+(keptDrafts.length===1?'':'s'),'warn']);
 if(arrivedPhotos.length)items.push(['arrived',arrivedPhotos.length+(arrivedPhotos.length===1?' photo':' photos')+' not measured','warn']);
 const lost=placeLeft().length;if(lost)items.push(['place',lost+(lost===1?' test needs':' tests need')+' a position','warn']);
 const room=roomLeft();if(room!==null)items.push(['room',roomText(room),'warn']);
 if(photoPrivate)items.push(['private','Private tab: tests are lost when closed','warn']);
 else if(isApple()&&!isPhoneApp())items.push(['install','Add to Home Screen first','warn']);
 items.push(['offline',offlineReady?'Works with no signal':'Not ready for no signal',offlineReady?'good':'warn']);
 dayPaint();
 box.innerHTML=items.map(([k,text,kind])=>'<button data-state="'+k+'" class="'+kind+'">'+esc(text)+'</button>').join('');
 box.querySelectorAll('button').forEach(b=>b.onclick=({install:installHelp,draft:draftOffer,place:placeSort,arrived:arrivedOffer,private:privateHelp,room:roomHelp,kept:()=>{toast('Trying again…');keptRetry()}})[b.dataset.state]||storageMenu)
}
function storageMenu(){
 modal('Device & backups','<h3>Offline access</h3><p id="offlineStatus"></p><button id="prepareOffline" class="btn full">'+(offlineReady?'Recheck offline files':'Prepare for offline use')+'</button><h3>Protect your records</h3><p>Tests, photos, road runs and profiles stay in this browser. Clearing site data or losing this device can remove them. Finish day on the start screen saves your form, the photos and a backup in one file.</p><div class="actions"><button class="btn dark" id="backupNow">Save backup</button><button class="btn" id="restoreNow">Restore backup</button></div><p id="backupMsg" role="status">Restore takes a backup or a Finish day ZIP, straight from where you saved it. Only restore your own files.</p><p class="toolNote">Excel includes every saved test. Download a fresh copy after changes. Use Export job for Excel and photos together. Keep a separate backup to restore the app.</p>');
 on('prepareOffline',prepareOffline);on('backupNow',()=>backup());on('restoreNow',()=>$('restoreFile').click());checkOffline()
}
$('restoreFile').onchange=()=>{const f=$('restoreFile').files[0];$('restoreFile').value='';restore(f)};
on('backups',storageMenu);on('storage',storageMenu);on('how',openFrame);
on('simulate',demoMenu);on('bringExample',example);
on('begin',openScanner);on('rulerStart',rulerTest);on('choose',()=>$('file').click());
on('goHome',()=>{if(!busy)replace(homeScreen)});
checkOffline();autoOffline();placeRestore();
homeScreen();
// The start screen is painted and its buttons work: take the cover off.
document.body?.classList?.add('opened');
// Before anything can be photographed, so a new test never replaces it.
const draftHeld=draftHold();draftChain=draftHeld;draftHeld.catch(()=>{});
window.addEventListener('pagehide',draftSave);
document.addEventListener('visibilitychange',()=>{if(document.hidden)draftSave()});

storeData('getAll').then(rows=>{records=rows.sort((a,b)=>b.time-a.time);stationUpdate();syncExcel();return keptRecover().catch(()=>{}).then(draftRecover).then(arrivedRecover).then(photoProbe).then(dayRemind).then(()=>setTimeout(roomFill,4000))}).catch(storageFailure);
