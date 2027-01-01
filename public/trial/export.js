'use strict';
// Archive originals without recompressing them. Keep only a small read buffer in JS.
const jobLimit=150*1024*1024,jobCount=200,jobBuffer=2*1024*1024;
const jobKey=r=>JSON.stringify(['project','road','lot'].map(k=>String(r.fields[k]??'').trim()));
const jobSort=(a,b)=>a.time-b.time||(a.id<b.id?-1:a.id>b.id?1:0);
const jobLabel=r=>JSON.parse(jobKey(r)).map((v,i)=>v?(i===2?'Lot '+v:v):['No project','No road','No lot'][i]).join(' · ');
const jobSlug=(s,n=22)=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9-]+/g,'_').slice(0,n).replace(/^_+|_+$/g,'');
const jobAmount=n=>n>1048576?(n/1048576).toFixed(1)+' MB':Math.ceil(n/1024)+' KB';
const jobDay=r=>jobSlug(r.fields.date?.slice(0,10),10)||'Undated';
function jobGroups(list){
 const groups=new Map();
 for(const r of list.filter(r=>!r.m.sample).sort(jobSort)){
  const key=jobKey(r);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(r)
 }
 return [...groups.values()].sort((a,b)=>b.at(-1).time-a.at(-1).time)
}
function jobParts(rows){
 const parts=[];let size=0;
 for(const r of rows){
  const n=r.blob?.size||0;
  if(!parts.length||size+n>jobLimit||parts.at(-1).length>=jobCount){parts.push([]);size=0}
  parts.at(-1).push(r);size+=n
 }
 return parts
}
function jobFile(rows){
 const r=rows[0],part=jobSlug(r.id,12);
 return ['SandPatch',...JSON.parse(jobKey(r)).map(x=>jobSlug(x,16)),jobDay(r),part,r.m.route?jobSlug(r.m.route.key):'',rows.length].filter(Boolean).join('_')+'.zip'
}
function jobPhoto(r,i,retake){
 const mime=(r.blob?.type||'').toLowerCase(),format=mime.replace(/^image\//,'')||String(r.m.name||'').split('.').pop().toLowerCase();
 if(!r.blob?.size||!/^jpe?g$|^(png|webp|gif|heic|heif|avif|bmp)$/.test(format))throw Error('Photo missing or unsupported for '+r.id+'. Keep the original and check the register.');
 const f=r.fields,chain=String(typeof chainOf==='function'?chainOf(r):f.chain??'').trim();
 const bits=[jobDay(r),jobSlug(f.road)||'Road',chain?'CH'+jobSlug(chain.replace('.','p'),14):r.m.route?.chain===''?'Stop'+(r.m.route.station+1):'NoCH',jobSlug(r.m.position,r.m.route?.lane>1||/^Centre lane/.test(r.m.position)?32:18),String(i+1).padStart(3,'0'),jobSlug(r.id,12)];
 return (retake?'Retakes/':'Photos/')+bits.filter(Boolean).join('_')+'.'+(format==='jpeg'?'jpg':format)
}
async function jobZip(rows,report=()=>{}){
 if(!rows.length||rows.length>jobCount||rows.some(r=>r.m.sample||jobKey(r)!==jobKey(rows[0]))||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Check the selected records.');
 const entries=[],results=[],meta=[],checks=checkColumn(rows);
 for(const [i,r] of rows.entries()){
  const data=bookRow(r),path=jobPhoto(r,i,data.status==='Retake'),{blob,...record}=r;
  entries.push([path,blob]);results.push({...data,check:checks.get(r.id)||'',photo:path,photoFile:path});
  meta.push({path,record,type:blob.type,size:blob.size})
 }
 // The small first entry identifies the exact subset even after a later capture.
 entries.unshift(['Index.json',new Blob([JSON.stringify({version:1,ids:rows.map(r=>r.id)})])],['SandPatch.xlsx',bookFor(results,listSkips(rows),false)]);
 entries.push(['Records.json',new Blob([JSON.stringify(meta)])]);
 return storeZip(entries,report)
}
// Files go in as they are, uncompressed. Only a small piece is read at a time.
// A checksum already worked out can be passed in, so a photo is read once.
async function storeZip(entries,report=()=>{}){
 const local=[],central=[],u16=n=>[n&255,n>>>8&255],u32=n=>[...u16(n),...u16(n>>>16)];
 let size=0,dir=0,done=0;
 for(const [path,body,known] of entries){
  report(done,entries.length);
  if(body.size+size>0xe0000000)throw Error('This file is too large. Keep the original.');
  const crc=known??await blobCrc(body);
  const name=utf.encode(path);
  const info=[20,0,0,8,0,0,0,0,33,0,...u32(crc),...u32(body.size),...u32(body.size),...u16(name.length),0,0];
  const h=Uint8Array.from([80,75,3,4,...info,...name]);
  const c=Uint8Array.from([80,75,1,2,20,0,...info,0,0,0,0,0,0,0,0,0,0,...u32(size),...name]);
  local.push(h,body);central.push(c);size+=h.length+body.size;dir+=c.length;done++
 }
 const end=Uint8Array.from([80,75,5,6,0,0,0,0,...u16(done),...u16(done),...u32(dir),...u32(size),0,0]);
 const out=new Blob([...local,...central,end],{type:'application/zip'});
 if(out.size!==size+dir+end.length)throw Error('ZIP size check failed. Try again.');
 report(done,done);return out
}
async function blobCrc(body){
 let crc=-1;
 for(let offset=0;offset<body.size;offset+=jobBuffer){
  const a=new Uint8Array(await body.slice(offset,offset+jobBuffer).arrayBuffer());
  if(a.length!==Math.min(jobBuffer,body.size-offset))throw Error('Incomplete read. Try again.');
  for(let i=0;i<a.length;i++)crc=(crc>>>8)^crcTable[(crc^a[i])&255]
 }
 return (crc^-1)>>>0
}
// Read only the ID list. Never unpack a supplied ZIP or trust its contents to decide what matches.
async function jobSubset(file,rows){
 const error=Error('Choose an original SandPatch ZIP for this job. If records changed, export again.');
 try{
  const head=new DataView(await file.slice(0,40).arrayBuffer()),n=head.getUint32(18,true);
  if(head.getUint32(0,true)!==0x04034b50||head.getUint16(26,true)!==10||n>32768||new TextDecoder().decode(new Uint8Array(head.buffer,30))!=='Index.json')throw error;
  const {ids,version}=JSON.parse(await file.slice(40,40+n).text());
  if(version!==1||!Array.isArray(ids)||!ids.length||ids.length>jobCount||new Set(ids).size!==ids.length)throw error;
  const selected=rows.filter(r=>ids.includes(r.id)&&!r.m.sample).sort(jobSort);
  if(selected.length!==ids.length)throw error;
  return selected
 }catch{throw error}
}
async function jobEqual(a,b,report=()=>{}){
 if(a.size!==b.size||!a.size)return false;
 for(let i=0;i<a.size;i+=jobBuffer){
  report(i,a.size);
  const [x,y]=await Promise.all([a,b].map(async f=>new Uint8Array(await f.slice(i,i+jobBuffer).arrayBuffer())));
  if(x.length!==Math.min(jobBuffer,a.size-i)||x.length!==y.length)return false;
  for(let k=0;k<x.length;k++)if(x[k]!==y[k])return false
 }
 report(a.size,a.size);return true
}

function sameJobRecord(a,b){
 if(!a||!b||!a.blob?.size||a.blob.size!==b.blob.size||a.blob.type!==b.blob.type)return false;
 return JSON.stringify({...a,blob:null})===JSON.stringify({...b,blob:null})
}
// Saves replace the timestamp. Late GPS changes also invalidate a verified record.
// Abort the entire transaction if another tab touched any of these records.
async function removeVerifiedRows(rows){
 if(!rows.length||busy||dirty)throw Error('Finish the current test first.');
 if(rows.some(r=>keptRows.has(r.id)))throw Error('A photo is still being stored. Try again in a moment.');
 if(rows.some(r=>r.m.route))routeArchive(rows);
 const tx=await storeTx('tests','readwrite');
 return new Promise((resolve,reject)=>{
  const tab=tx.objectStore('tests');
  tx.oncomplete=resolve;tx.onabort=()=>reject(Error('Records changed or storage failed. No tests removed.'));
  for(const row of rows){
   const req=tab.get(row.id);
   req.onsuccess=()=>{
    if(!sameJobRecord(photoOpen(req.result),row)||dirty||busy){tx.abort();return}
    tab.delete(row.id)
   }
  }
 })
}
function jobVerified(list){
 const n=list.length,detail=n+' saved test'+(n===1?'':'s')+' and '+n+' photo'+(n===1?'':'s');
 modal('Copy checked','<div class="zipBox"><div class="zipMatch">'+icon('check')+'<strong>Exact match</strong></div><b>'+esc(jobLabel(list[0]))+'</b><p>'+detail+' match the selected ZIP. This check cannot confirm where the file is stored.</p><button class="btn dark full" id="zipKeep">Keep records on phone</button><details><summary>Free up space</summary><p>This permanently removes the matched tests and photos from this browser. The ZIP is for Excel and photos. Save a separate app backup first if you want to restore tests.</p><label class="agree"><input type="checkbox" id="zipChecked"> I opened the workbook and photos on the PC and kept a second copy off this phone.</label><button class="btn full zipDanger" id="zipRemove" disabled>Remove '+n+' local record'+(n===1?'':'s')+'</button></details></div>');
 on('zipKeep',closeM);
 $('zipChecked').onchange=()=>$('zipRemove').disabled=!$('zipChecked').checked;
 on('zipRemove',()=>{
  if(!$('zipChecked').checked)return;
  confirmM('Permanently remove?',jobLabel(list[0])+' • Remove '+detail+' from this device? This cannot be undone.','Remove from device',async()=>{
   try{await removeVerifiedRows(list)}catch(e){toast(e.message);return}
   if(list.some(r=>r.id===recordId))homeScreen();
   try{await refreshBook();stationUpdate();renderLog();toast('Removed '+n+' verified records from this device.')}
   catch{toast('Records removed. Reopen SandPatch to refresh the register.')}
  })
 })
}
async function exportJob(){
 modal('Export job','<p id="zipWait" role="status">Reading saved tests…</p>');
 const wait=$('zipWait');let groups;
 try{groups=jobGroups(await allRows())}catch{wait.textContent='Cannot read saved records. Keep this browser open and check device storage.';return}
 if(!$('modal').open||wait!==$('zipWait'))return;
 if(!groups.length){wait.textContent='Save a field test first. Practice scans stay out of exports.';return}
 modal('Export job','<div class="zipBox"><label>Project, road and lot<select id="zipGroup"></select></label><label hidden id="zipSplit">Large job • save every part separately<select id="zipPart"></select></label><div id="zipSummary"></div><div id="zipResult" role="status"></div><div class="zipButtons"><button class="btn primary full" id="zipBuild">'+icon('download')+' Prepare ZIP</button><button id="zipVerify" class="btn full">Check a transferred ZIP</button><input type="file" id="zipInput" accept=".zip,application/zip" hidden></div><p class="zipFoot">Includes saved tests only. Exports keep your records here. Store location data and photos on an approved work drive.</p></div>');
 const select=$('zipGroup'),part=$('zipPart'),box=$('zipResult'),prepare=$('zipBuild'),check=$('zipVerify'),input=$('zipInput');
 const active=()=>box===$('zipResult')&&$('modal').open;
 const current=()=>groups[+select.value];
 let parts,prepared;
 groups.forEach((rows,i)=>select.add(new Option(jobLabel(rows[0])+' ('+rows.length+')',String(i))));
 function summary(){
  prepared=null;box.replaceChildren();prepare.hidden=false;
  const rows=parts[+part.value],n=rows.length,retakes=rows.filter(r=>status(r)==='Retake').length;
  const gps=rows.filter(r=>Number.isFinite(r.m.gps?.lat)&&Number.isFinite(r.m.gps?.lon)).length;
  $('zipSummary').innerHTML='<div class="zipCount">'+[[n,'Photos'],[n-retakes,'Results'],[retakes,'Retakes']].map(([v,k])=>'<span><b>'+v+'</b>'+k+'</span>').join('')+'</div><p>'+esc(jobDay(rows[0]))+' to '+esc(jobDay(rows.at(-1)))+' · '+jobAmount(rows.reduce((s,r)=>s+(r.blob?.size||0),0))+' of photos<br>'+ (gps===n?'GPS saved on every test.':(n-gps)+' without GPS. Blank coordinates stay blank.')+'</p>';
 }
 function choose(){
  parts=jobParts(current());part.replaceChildren();
  parts.forEach((rows,i)=>part.add(new Option('Part '+(i+1)+' of '+parts.length+'   ·   '+rows.length+' photos',String(i))));
  $('zipSplit').hidden=parts.length===1;summary()
 }
 select.onchange=choose;part.onchange=summary;choose();
 const lock=v=>{for(const el of [prepare,check,select,part])el.disabled=v};
 async function run(file){
  lock(true);prepared=null;prepare.hidden=false;
  const key=jobKey(current()[0]);
  box.innerHTML='<p id="zipPhase">Checking saved records…</p><progress max="100" value="0"></progress>';
  const progress=(title,start,length)=>(n,total)=>{
   if(!active())throw Error('Cancelled');
   $('zipPhase').textContent=title;
   box.querySelector('progress').value=start+Math.floor(length*n/total)
  };
  try{
   const fresh=jobGroups(await allRows()).find(g=>jobKey(g[0])===key);
   if(!fresh||(!file&&(fresh.length!==current().length||fresh.some((r,i)=>!sameJobRecord(r,current()[i])))))throw Error('Records changed. Close and reopen Export job.');
   const rows=file?await jobSubset(file,fresh):jobParts(fresh)[+part.value];
   const zip=await jobZip(rows,progress(file?'Checking originals…':'Preparing photos and Excel…',0,file?50:100));
   if(file){
    if(!await jobEqual(file,zip,progress('Comparing every byte…',50,50)))throw Error('Copy does not match. Keep your originals. Copy the ZIP again or make a fresh export.');
    if(active())jobVerified(rows);
    return
   }
   const name=jobFile(rows);
   prepared=zip;prepare.hidden=true;
   box.innerHTML='<b>Ready to save · '+jobAmount(zip.size)+'</b><p>'+esc(name)+'</p><button class="btn primary full" hidden id="shareJob">Share or save to Files</button><button class="btn full" id="saveJob">'+icon('download')+' Download ZIP</button><p id="zipHint">Copy this ZIP to your PC, then extract it. To check the transfer, select the unchanged ZIP from the work drive.</p>';
   on('saveJob',()=>{
    const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(prepared);
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),90000)
   });
   try{if(typeof File==='function'&&navigator.canShare&&navigator.share){
    const payload={files:[new File([zip],name,{type:zip.type})]};
    if(navigator.canShare(payload)){
     $('shareJob').hidden=false;
     on('shareJob',async()=>{try{await navigator.share(payload)}catch(e){if(active()&&e.name!=='AbortError')$('zipHint').textContent='Sharing unavailable. Use Download ZIP.'}})
    }
   }}catch{ /* Keep direct download available when file sharing is restricted. */ }
  }catch(e){
   if(active()){prepare.hidden=false;box.innerHTML='<p class="zipError"></p>';box.firstChild.textContent=(e.name==='Error'?e.message:'File operation failed. Check storage and try again.')+' No records removed.'}
  }finally{lock(false)}
 }
 on('zipBuild',()=>run(null));on('zipVerify',()=>input.click());
 input.onchange=()=>{const file=input.files[0];input.value='';if(file)run(file)};
 $('modal').addEventListener('close',()=>{prepared=null;if(box===$('zipResult'))$('body').replaceChildren()},{once:true})
}
on('zipHome',exportJob);on('zipLog',exportJob);
