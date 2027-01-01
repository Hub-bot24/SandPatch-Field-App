'use strict';
// Finish day: one ZIP holding the filled Excel form, the photos and a backup the
// app can restore. The photos are the backup's photos too, so nothing is in the
// file twice. Records on the phone are never removed or changed here.
const dayKey='sandpatch.day.at',dayAskKey='sandpatch.day.asked',dayBackup='SandPatch backup.json';
// What the last file held: the tests from a time on. By name: `left` go in once
// more, as their GPS or photo came later or their part failed its check. `small` and
// `lost` went in without their full photo, and go in again only once it is there.
// `also` are older tests that were in that file too, for making it again.
const dayLastKey='sandpatch.day.last',dayLast=()=>{try{const v=JSON.parse(pref(dayLastKey)||'null');const list=k=>Array.isArray(v?.[k])?v[k]:[];return {from:Number.isFinite(v?.from)?v.from:null,left:list('left'),small:list('small'),lost:list('lost'),also:list('also')}}catch{return {from:null,left:[],small:[],lost:[],also:[]}}};
const dayAt=()=>+pref(dayKey)||0,dayOf=t=>new Date(t).toDateString();
const dayName=t=>new Date(t).toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short'});
const dayCount=(n,word)=>n+' '+word+(n===1?'':'s');
const dayUnsaved=()=>{const {left,small}=dayLast(),more=new Set(left),full=new Set(small);return records.filter(r=>!r.m.sample&&(r.time>dayAt()||more.has(r.id)||full.has(r.id)&&!r.small))};
const dayOverdue=()=>dayUnsaved().filter(r=>r.time<Date.now()&&dayOf(r.time)!==dayOf(Date.now()));
function dayPaint(){
 const box=$('dayHome'),n=dayUnsaved().length,late=dayOverdue(),at=dayAt();
 box.hidden=!records.some(r=>!r.m.sample);if(box.hidden)return;
 box.classList.toggle('unset',!!late.length);
 box.innerHTML=n?'<span>Finish day</span><b>'+dayCount(n,'test')+' to save</b><em>Save</em>'+(late.length?'<small>Not saved since '+esc(dayName(Math.min(...late.map(r=>r.time))))+'</small>':''):
  '<span>Finish day</span><b>Sent '+esc((dayOf(at)===dayOf(Date.now())?'':dayName(at)+' ')+new Date(at).toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit'}))+'</b><em>Again</em>'
}
// A closed app cannot remind anyone, so ask when it is next opened or returned
// to: once a day, on the start screen, and only if an earlier day is not saved.
function dayRemind(){
 if(!m?.welcome||busy||captureSession||document.hidden||$('modal').open||outcome.open||pref(dayAskKey)===dayOf(Date.now()))return;
 const late=dayOverdue();if(!late.length)return;
 persist(dayAskKey,dayOf(Date.now()));
 modal('Finish day not done','<p>'+dayCount(late.length,'test')+' from '+(new Set(late.map(r=>dayOf(r.time))).size>1?'earlier days':esc(dayName(late[0].time)))+(late.length===1?' has':' have')+' not been saved with Finish day. Save '+(late.length===1?'it':'them')+' now?</p><div class="runBox"><button class="btn primary full" id="dayNow">Finish day</button><button class="btn full" id="dayLater">Later</button></div>');
 on('dayNow',finishDay);on('dayLater',closeM)
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&m?.welcome){fieldStatus();dayRemind()}});

// One filled form for each road worked on, with every patch on that road so far.
async function dayForms(rows,all,saved){
 const forms=[],failed=[],used=new Set();
 if(!saved)return {forms,failed};
 for(const group of jobGroups(rows)){
  const key=jobKey(group[0]),r=all.filter(x=>!x.m.sample&&jobKey(x)===key&&values(x.m).depth).sort(jobSort);
  if(!r.length)continue;
  const [,road,lot]=JSON.parse(key),plain=x=>jobSlug(x,40).replace(/_/g,' '),base='Patch list - '+(plain(road)||'No road')+(lot?' - Lot '+plain(lot):'');let name=base;
  for(let n=2;used.has(name.toLowerCase());n++)name=base+' '+n;
  used.add(name.toLowerCase());
  try{forms.push([name+'.xlsx',fillForm(await readForm(saved.file),r,listHead(r),listSkips(r),checkColumn(r))])}
  catch(e){console.error(e);failed.push((road||'No road')+': '+(e?.told?e.message:'the form could not be filled.'))}
 }
 return {forms,failed}
}
async function dayZip(rows,forms,all,report=()=>{},unread=[]){
 const lanes=laneColumn(all.filter(r=>!r.m.sample)),checks=checkColumn(rows,all),photos=[],items=[],results=[],lost=[];
 for(const [i,r] of rows.entries()){
  const data=bookRow(r,{lane_check:lanes.get(r.id)||'',check:checks.get(r.id)||''}),{blob,...row}=r;
  // One unreadable photo must not hold back the rest of the day.
  try{
   if(!blob?.size)throw Error('Empty photo');
   const path=jobPhoto(r,i,data.status==='Retake'),crc=await blobCrc(blob);
   photos.push([path,blob,crc]);items.push({row,type:blob.type,size:blob.size,crc,path});results.push({...data,photo:path,photoFile:path})
  }catch{lost.push(r);items.push({row,type:'image/jpeg',size:0,crc:0});results.push({...data,photoFile:'Photo could not be read'})}
  report(i+1,rows.length)
 }
 const jobs=new Set(rows.map(jobKey)),skips=routeSkips().filter(s=>jobs.has(jobKey({fields:s})));
 const zip=await storeZip([...forms,['SandPatch results.xlsx',bookFor(results,skips)],...photos,...unread,[dayBackup,new Blob([JSON.stringify({items,profiles:toolsDB,plans:routeStore.plans})])]]);
 return {zip,lost,photos:photos.length}
}
// Read a Finish day ZIP back. Only ZIPs written by storeZip are accepted.
async function unpackDay(file){
 const view=async(from,n)=>new DataView(await file.slice(from,from+n).arrayBuffer()),end=await view(file.size-22,22);
 if(end.getUint32(0,true)!==0x06054b50)throw Error();
 const n=end.getUint16(10,true),size=end.getUint32(12,true),dir=end.getUint32(16,true),files=new Map();
 if(dir+size+22!==file.size)throw Error();
 const v=await view(dir,size);let p=0;
 for(let i=0;i<n;i++){
  if(v.getUint32(p,true)!==0x02014b50||v.getUint16(p+10,true))throw Error();
  const names=v.getUint16(p+28,true),at=v.getUint32(p+42,true),name=new TextDecoder().decode(new Uint8Array(v.buffer,p+46,names));
  files.set(name,{from:at+30+names,size:v.getUint32(p+24,true),crc:v.getUint32(p+16,true)});
  p+=46+names+v.getUint16(p+30,true)+v.getUint16(p+32,true)
 }
 const get=(path,type)=>{const f=files.get(path);if(!f)throw Error();return file.slice(f.from,f.from+f.size,type)},meta=get(dayBackup);
 if(await blobCrc(meta)!==files.get(dayBackup).crc)throw Error();
 return backupRows(JSON.parse(await meta.text()),({path,type})=>get(path,type))
}

async function finishDay(){
 if(busy)return;
 modal('Finish day','<div class="runBox" id="dayBox"><p id="dayPhase" role="status">Reading saved tests…</p><progress max="100" value="0"></progress></div>');
 const box=$('dayBox'),active=()=>box===$('dayBox')&&$('modal').open,phase=s=>{if(!active())throw Error('Cancelled');$('dayPhase').textContent=s};
 try{
  // The last patch may still be waiting for its GPS.
  if(gpsWaits.size){phase('Waiting for GPS on the last patch…');await Promise.race([Promise.all([...gpsWaits].map(s=>s.promise)),new Promise(r=>setTimeout(r,6000))]);for(const s of [...gpsWaits])s.finish();await new Promise(r=>setTimeout(r,500))}
  const stops=new Map(records.filter(r=>r.m.route&&!r.m.gps&&!r.m.sample).map(r=>[r.m.route.id+'|'+r.m.route.station,r.m.route]));
  for(const s of stops.values())await gpsShare(s);
  fileNews.clear();const at=Date.now(),all=await allRows(),mine=all.filter(r=>!r.m.sample),before=dayAt(),held=dayLast(),again=new Set(held.left),back=new Set(held.small),gone=new Set(held.lost),fresh=mine.filter(r=>r.time>before);
  for(const r of mine)if(back.has(r.id)&&!r.small||gone.has(r.id)&&r.blob?.size&&await photoRead(r.blob))again.add(r.id);
  if(!mine.length){phase('No saved tests yet.');box.querySelector('progress').hidden=true;return}
  // Nothing new: make the last day's file again, in case it was lost.
  const last=dayOf(Math.max(...mine.map(r=>r.time))),rows=(fresh.length?mine.filter(r=>r.time>before||again.has(r.id)):mine.filter(r=>dayOf(r.time)===last||held.from!==null&&r.time>held.from||again.has(r.id)||held.also.includes(r.id))).sort(jobSort);
  const saved=await formStore().catch(()=>null);phase('Filling your Excel form…');
  const {forms,failed}=await dayForms(rows,all,saved),parts=jobParts(rows),roads=[...new Set(rows.map(r=>r.fields.road).filter(Boolean))];
  const stem=now().replace(/:/g,'-')+'-'+(roads.length===1?jobSlug(roads[0])||'Road':roads.length+'-roads');
  const left=new Set(),bad=new Set();
  const step=async i=>{
   const label=parts.length>1?' '+(i+1)+' of '+parts.length:'';
   box.innerHTML='<p id="dayPhase" role="status"></p><progress max="100" value="0"></progress>';phase('Adding photos'+(label?', part'+label:'')+'…');
   const unread=i?[]:await refusedFiles(fresh.length?dayAt():0).catch(e=>{console.error('Refused photos',e);return []});
   const {zip,lost,photos}=await dayZip(parts[i],i?[]:forms,all,(n,total)=>{if(!active())throw Error('Cancelled');box.querySelector('progress').value=90*n/total},unread);
   phase('Checking the file…');
   let good=true;try{const seen=await unpackDay(zip);good=seen.rows.length===parts[i].length&&seen.damaged.length===lost.length}catch(e){console.error(e);good=false}
   if(!active())return;
   if(!good)for(const r of parts[i])left.add(r.id);
   for(const r of lost)bad.add(r.id);
   const line=(ok,html)=>'<li class="'+(ok?'good':'warn')+'">'+html+'</li>';
   dayOffer(box,zip,stem+(parts.length>1?'-part'+(i+1)+'of'+parts.length:'')+'.zip',
    '<ul class="dayList">'+(i?'':(!saved?line(0,'Your Excel form is not chosen yet, so it is left out.<br><button class="textBtn" id="dayForm">Choose my form</button><input type="file" id="dayFormFile" hidden><span id="dayFormError" class="fieldWarn" role="alert"></span>'):(forms.length?line(1,'Your Excel form, filled: '+esc(forms.map(f=>f[0].slice(13,-5)).join(', '))):'')+failed.map(f=>line(0,esc(f))).join('')))+
    line(1,dayCount(photos,fresh.length&&fresh.length<mine.length?'new photo':'photo'))+(unread.length?line(1,dayCount(unread.length,'photo')+' the app could not read'):'')+(good?line(1,'Backup of these tests'):line(0,'The backup part did not pass its check. Use Save backup as well.'))+
    (parts[i].some(r=>r.small)?line(0,dayCount(parts[i].filter(r=>r.small).length,'test')+' with only a small picture. The full photo was not stored on this phone.'):'')+
    lost.map(r=>line(0,'A photo could not be read: '+esc([r.fields.road,chainFor(r)?'CH '+chainFor(r):'',r.m.position].filter(Boolean).join(' · ')||r.id)+'. Its readings are in the results sheet and the backup.')).join('')+
    (keptDraft?line(0,keptDrafts.length===1?'1 unsaved test is not in this file. Open it from the start screen.':keptDrafts.length+' unsaved tests are not in this file. Open them from the start screen.'):'')+'</ul>',
    parts.length>1?'Save part'+label:'Save the day',()=>{
     if(i+1<parts.length)return step(i+1).catch(fail);
     const now=new Set(rows.map(r=>r.id)),later=list=>list.filter(id=>!now.has(id));
     const from=fresh.length?before:held.from,text=JSON.stringify({from,also:rows.filter(r=>from!==null&&r.time<=from).map(r=>r.id),left:[...new Set([...left,...fileNews])],small:[...later(held.small),...rows.filter(r=>r.small).map(r=>r.id)],lost:[...later(held.lost),...bad]});
     // On a phone too full to note this, the same tests are asked for again.
     persist(dayLastKey,text);if(pref(dayLastKey)===text)persist(dayKey,String(at));backupSaved(at,[...left,...bad,...fileNews,...later([...backupLeft()])]);syncExcel();refusedTidy(at-3*864e5).catch(()=>{});
     box.innerHTML='<p><b>'+dayCount(rows.length,'test')+' handed over.</b></p><p>The phone cannot see whether the file arrived, so check it is where you put it. Your tests also stay on this phone.</p><button class="btn primary full" id="dayDone">Done</button>';on('dayDone',closeM)
    });
   if($('dayForm')){
    on('dayForm',()=>$('dayFormFile').click());
    $('dayFormFile').onchange=async()=>{const f=$('dayFormFile').files[0];if(!f)return;
     try{await readForm(f);await formStore({name:f.name,file:new Blob([await f.arrayBuffer()])});if(active())finishDay()}
     catch(e){if(active())$('dayFormError').textContent=e?.told?e.message:'Could not keep that form. Check device storage.'}}
   }
  };
  const fail=e=>{console.error(e);if(active())box.innerHTML='<p class="fieldWarn" role="alert">Could not make the file. Your tests are safe on this phone. Free some storage and try again.</p>'};
  await step(0).catch(fail)
 }catch(e){
  if(!active())return;
  console.error(e);box.innerHTML='<p class="fieldWarn" role="alert">'+(keptRows.size?'Cannot read the saved tests just now, so no file was made. Keep SandPatch open, as a test is still waiting to be stored, and try again in a minute.':'Cannot read saved tests. Close SandPatch, open it again and retry.')+'</p>'
 }
}
// iPhone only opens its share sheet straight from a tap, so the file is made first.
function dayOffer(box,zip,ending,contents,label,done){
 const name='SandPatch-TEST-'+ending;let payload=null;
 try{const p={files:[new File([zip],name,{type:'application/zip'})]};if(navigator.share&&navigator.canShare?.(p))payload=p}catch{}
 box.innerHTML=contents+'<button class="btn primary full" id="daySave">'+esc(label)+' · '+jobAmount(zip.size)+'</button><p id="dayMsg" role="status">One ZIP file. Pick a place your work PC can open. On the PC, right-click it and choose Extract All.</p>';
 const download=()=>{
  const a=document.createElement('a');a.href=URL.createObjectURL(zip);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),120000);
  // A download gives no answer, so only the person can say it is there.
  $('daySave').textContent='Download again';$('dayYes')?.remove();
  $('dayMsg').textContent='Look for '+name+' in Downloads.';
  $('dayMsg').insertAdjacentHTML('afterend','<button class="btn full" id="dayYes">It is there</button>');on('dayYes',done)
 };
 let open=false;
 on('daySave',payload?async()=>{
  if(open)return;open=true;
  try{await navigator.share(payload)}
  catch(e){if(box!==$('dayBox'))return;$('dayMsg').textContent=e.name==='AbortError'?'Not saved yet. Tap the button to try again.':'Sharing did not work. Tap the button to download it.';if(e.name!=='AbortError')$('daySave').onclick=download;return}
  finally{open=false}
  if(box===$('dayBox'))done()
 }:download)
}
on('dayHome',finishDay);
