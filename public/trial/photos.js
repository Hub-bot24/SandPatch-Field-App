'use strict';
// Keeping a photo safe on an iPhone. Safari stores a photo file by handing it
// to another process, and that fails in two cases: a Private tab never stores
// files, and when that process is shut down every file made before is gone. So
// the photo is also held as plain bytes, which can be stored in both cases.
const photoBytes=new WeakMap();
// Files are refused here, so photos are stored as bytes from now on.
let photoPlain=false,photoPrivate=false;
function photoMade(bytes,type){const file=new Blob([bytes],{type:type||'image/jpeg'});photoBytes.set(file,bytes);return file}
function photoFromURL(url){
 const [,type,text]=/^data:(image\/[a-z]+);base64,(.+)$/i.exec(url||'')||[];
 return text?photoMade(Uint8Array.from(atob(text),c=>c.charCodeAt(0)).buffer,type):null
}
async function photoRead(file){
 if(!file)return null;
 if(!photoBytes.has(file))try{photoBytes.set(file,await within(file.arrayBuffer(),15000))}catch{return null}
 return photoBytes.get(file)
}
async function photoFrom(canvas,quality){
 try{
  const file=await within(new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality)),8000);
  if(file?.size&&await photoRead(file))return file
 }catch{}
 return photoFromURL(canvas.toDataURL('image/jpeg',quality))
}
// A stored test holds its photo as a file (blob) or as bytes (photo).
const photoSize=r=>r?.blob?.size||r?.photo?.bytes?.byteLength||0;
// The small preview is the same text up to six times in one test. It is stored
// once, and held once in memory, or thousands of tests would not fit there.
function photoThin(r){
 const pics=[],thin=s=>s?.burst?.rows?{...s,burst:{...s.burst,rows:s.burst.rows.map(x=>{
  if(typeof x?.preview!=='string'||x.preview.length<200)return x;
  let at=pics.indexOf(x.preview);if(at<0)at=pics.push(x.preview)-1;return {...x,preview:at}})}}:s;
 if(!r?.m)return r;
 const out={...r,m:thin(r.m)};if(r.original)out.original=thin(r.original);
 return pics.length?{...out,pics}:r
}
function photoShare(r){
 const pics=Array.isArray(r?.pics)?r.pics:[];if(r)delete r.pics;
 for(const s of [r?.m,r?.original])for(const x of Array.isArray(s?.burst?.rows)?s.burst.rows:[])
  if(!x)continue;
  else if(typeof x.preview==='number')x.preview=pics[x.preview]||'';
  else if(x.preview?.length>=200){const at=pics.indexOf(x.preview);if(at<0)pics.push(x.preview);else x.preview=pics[at]}
 return r
}
function photoOpen(r){
 photoShare(r);
 if(!r?.photo?.bytes||r.blob)return r;
 const {photo,...rest}=r;rest.blob=new Blob([photo.bytes],{type:photo.type});return rest
}
// A test that is damaged in some part must not keep the others from showing, so
// what every screen relies on is put right when it is read. What is stored stays.
function rowSound(r){
 if(!r||typeof r!=='object')return r;
 const thing=x=>x&&typeof x==='object'&&!Array.isArray(x),four=(a,ok)=>Array.isArray(a)&&a.length===4&&a.every(ok);
 if(!thing(r.m))r.m={};
 if(!thing(r.fields))r.fields={};
 for(const k in r.fields)if(typeof r.fields[k]!=='string')r.fields[k]=r.fields[k]==null?'':String(r.fields[k]);
 if(!Number.isFinite(r.time))r.time=Date.parse(r.fields.date)||0;
 if(!r.blob&&!r.photo?.bytes)r.blob=new Blob([],{type:'image/jpeg'});
 for(const m of [r.m,thing(r.original)&&r.original.axes?r.original:null])if(m){
  if(!Array.isArray(m.manual)||m.manual.length!==4)m.manual=[null,null,null,null];
  if(!four(m.axes,x=>Array.isArray(x)&&(x.length===2||!m.ready&&!x.length)&&x.every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite)))){m.axes=Array.from({length:4},()=>[[0,0],[0,0]]);if(!m.burst?.rows?.length)m.ready=false}
  if(!Number.isFinite(m.vol)&&Number.isFinite(m.tool?.vol))m.vol=m.tool.vol;
  if(!Array.isArray(m.weak))m.weak=[];
  if(m.burst&&!Array.isArray(m.burst.rows))delete m.burst;
  if(m.burst){m.burst.rows=m.burst.rows.filter(thing);if(!m.burst.rows.length)delete m.burst;else if(!m.burst.rows[m.burst.pick||0])m.burst.pick=0}
  // Lines without their ends measure nothing.
  if(m.ready&&!m.burst&&!m.axes.every(x=>x.length===2&&x.every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite))))m.ready=false;
  if(!(Number.isInteger(m.lanes)&&m.lanes>0&&m.lanes<7))m.lanes=2;
  const s=m.route;if(s&&!(typeof s.id==='string'&&Number.isInteger(s.station)&&['key','position','direction'].every(k=>typeof s[k]==='string')))delete m.route;
  if(typeof m.position!=='string')m.position=m.route?.position||''
 }
 return r
}
async function photoPack(r,plain=photoPlain){
 if(!plain||!r?.blob)return r;
 const bytes=await photoRead(r.blob);
 return bytes?{...r,blob:null,photo:{type:r.blob.type,bytes}}:r
}
// Several ways to write the same record: as a file, as a new file from the
// bytes, and as bytes. The first that is really there afterwards counts.
async function photoWrite(record,write){
 // With no room left, Safari can say "stored" and keep an empty file. So a full
 // photo waits, and a small one goes in as bytes, which are stored or refused.
 const room=await roomSure(record);
 if(!room&&!record.small)throw Object.assign(Error('No room for the full photo'),{name:'QuotaExceededError'});
 let last=null;const bytes=await photoRead(record.blob);
 const ways=bytes?photoPlain||!room?['bytes']:['file','again','bytes']:['file'];
 for(const way of ways){
  try{
   const done=await write(way==='file'?record:way==='again'?{...record,blob:photoMade(bytes,record.blob.type)}:await photoPack(record,true));
   if(way==='bytes'&&room)photoPlain=true;
   return done
  }catch(e){
   if(e?.told)throw e;last=e;console.error('Store as '+way,e);
   // Most likely the phone filled up in between.
   if(!/Constraint|NotFound/.test(e?.name))await roomFree(record.small)
  }
 }
 throw last
}
function sameSaved(a,b){return !!photoSize(a)&&photoSize(a)===photoSize(b)&&JSON.stringify(a.m)===JSON.stringify(b.m)&&JSON.stringify(a.fields)===JSON.stringify(b.fields)}
async function samePhoto(a,bytes){
 if(!bytes)return true;
 const x=new Uint8Array(await within(a.arrayBuffer(),15000)),y=new Uint8Array(bytes);
 if(x.length!==y.length)return false;
 for(let i=0;i<x.length;i++)if(x[i]!==y[i])return false;
 return true
}
async function storeSwap(r,mine){
 const tx=await storeTx('tests','readwrite');
 await within(new Promise((ok,bad)=>{
  const tab=tx.objectStore('tests'),get=tab.get(r.id);let changed=false;
  get.onsuccess=()=>{if(!mine(get.result)){changed=true;tx.abort()}else tab.put(photoThin(r))};
  tx.oncomplete=ok;tx.onabort=tx.onerror=()=>bad(changed?Object.assign(Error('Changed'),{told:true}):tx.error)
 }),20000)
}
// Writes a test and reads it back, photo included.
// 'swap' puts it only in place of a stored test that passes `mine`.
async function storeRow(action,row,mine){
 const bytes=await photoRead(row.blob);
 return photoWrite(row,async r=>{
  // A second try of a swap still gives way to a change saved in between.
  const own=now=>mine(now)||now?.time===row.time&&JSON.stringify(now.m)===JSON.stringify(row.m);
  try{await (action==='swap'?storeSwap(r,own):storeData(action,r))}
  // An earlier try may have got there after all. Never write over another test.
  catch(e){if(e?.name!=='ConstraintError'||!sameSaved(await storeData('get',row.id),row))throw e}
  if(action!=='swap')action='put';
  const copy=await storeData('get',row.id);
  if(action==='swap'&&!own(copy))throw Object.assign(Error('Changed'),{told:true});
  if(!copy||copy.time!==row.time||!sameSaved(copy,row)||!await samePhoto(copy.blob,bytes))throw Error('Read-back failed');
  return copy
 })
}
// Can this browser store files at all? A Private tab cannot. Tried in a database
// of its own: Safari gives the file number of a file that is written and removed
// again to the next one, and that photo is then unreadable after a restart.
async function photoProbe(){
 const name='sandpatch-probe-'+Math.random().toString(36).slice(2),home=dbHome.indexedDB;let base=null;
 const put=value=>within(new Promise((ok,bad)=>{const tx=base.transaction('a','readwrite');tx.objectStore('a').put(value,1);tx.oncomplete=ok;tx.onabort=tx.onerror=()=>bad(tx.error)}),8000);
 try{
  base=await within(new Promise((ok,bad)=>{const r=home.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('a');r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)}),8000);
  try{await put(new Blob(['x']))}
  catch{await put(new ArrayBuffer(1));photoPlain=photoPrivate=true;fieldStatus()}
 }catch{}
 try{base?.close();home.deleteDatabase(name)}catch{}
}
function privateHelp(){
 modal('This looks like a Private tab','<p>Everything saved in a Private tab is removed when the tab is closed, tests and photos too.</p><p>Open SandPatch in a normal tab or from its Home Screen icon. If you have tests here already, use Finish day or Save backup before you close this tab.</p><div class="actions"><button class="btn dark full" id="privateDone">Done</button></div>');
 on('privateDone',closeM)
}

// The safety net. Every reading is written down in a second place before it is
// stored, without its full photo, and struck off once test and photo are both
// confirmed. Tests that could not be stored stay in use and are tried again.
const keptPref='sandpatch.kept.v1',keptRows=new Map();
let keptTimer=0,keptWait=2000,keptRunning=false;
function keptList(){try{const v=JSON.parse(pref(keptPref)||'[]');return Array.isArray(v)?v:[]}catch{return []}}
function keptSet(list){const text=list.length?JSON.stringify(list):'';persist(keptPref,text);return pref(keptPref)===text}
function keptNote(row,edit=false){
 const rows=row.m.burst?.rows,pick=row.m.burst?.pick||0,others=keptList().filter(x=>x.id!==row.id);
 const small=photo=>({id:row.id,time:row.time,edit,fields:row.fields,m:rows?{...row.m,burst:{...row.m.burst,rows:rows.map((r,i)=>({...r,preview:photo&&i===pick?r.preview:''}))}}:row.m});
 return keptSet([...others,small(true)])||keptSet([...others,small(false)])
}
function keptDrop(...ids){const list=keptList(),left=list.filter(x=>!ids.includes(x.id));if(left.length!==list.length)keptSet(left)}
// Returns whether the reading is in the database, if only with a small photo. The
// note above is no proof: with the storage full it can be gone at the next start.
async function keptHold(row,edit=false,why=null){
 if(typeof refusedTidy==='function')within(refusedTidy(),5000).catch(()=>{});
 const kept={row,edit,note:row.id,small:'',why};
 keptNote(row,edit);await keptSmall(kept);
 keptRows.set(row.id,kept);keptWait=2000;keptSoon();return !!kept.small
}
function keptSmall(kept){
 const {row}=kept,now=JSON.stringify(row.m);
 // A change to a stored test never trades its full photo for a small one.
 if(kept.edit||kept.small===now)return;
 return within(keptStore(row,false,smallCopy(row)),20000).then(()=>{kept.small=now},e=>{kept.why=e;console.error('Store small',e)})
}
function smallCopy(row){
 const rows=row.m.burst?.rows,pick=row.m.burst?.pick||0,photo=photoFromURL(rows?.[pick]?.preview)||keptBlank();
 const slim=m=>m?.burst?.rows?{...m,burst:{...m.burst,rows:m.burst.rows.map((r,i)=>i===pick?r:{...r,preview:keptDot})}}:m;
 return {...row,small:true,blob:photo,m:slim(row.m),original:slim(row.original),fields:{...row.fields,notes:[row.fields.notes,keptWords].filter(Boolean).join(' ')}}
}
const keptWords='Full photo was not stored.',keptUnsafe=()=>[...keptRows.values()].filter(k=>!k.small).length;
// What stopped it, in words for the screen.
const keptWhy=e=>/quota/i.test((e?.name||'')+(e?.message||''))?'Phone storage is full.':'The phone would not store it. Its storage may be full.';

function keptSoon(){if(keptRows.size&&!keptTimer)keptTimer=setTimeout(()=>{keptTimer=0;keptRetry()},keptWait)}
function keptGPS(row,fix){
 const kept=keptRows.get(row.id);if(!kept)return false;
 if(!kept.row.m.gps){kept.row.m.gps=fix;keptNote(kept.row,kept.edit)}
 return true
}
// Two copies of one photo's test. A test without camera readings has no time of its
// own photo, so there its own time, or its date and lines, have to be the same.
function sameShot(a,b){
 const x=a.m?.burst,y=b.m?.burst;
 if(x?.capturedAt||y?.capturedAt)return x?.capturedAt===y?.capturedAt&&x.arrived===y.arrived;
 return a.time===b.time||!!a.fields.date&&a.fields.date===b.fields.date&&JSON.stringify(a.m.axes)===JSON.stringify(b.m.axes)
}
// A test opened with its small picture can get its full photo meanwhile, from a
// backup, from Drive or from the camera. An edit then keeps the stored photo.
async function fullerPhoto(now,row,edit=false){
 const plain=edit&&!now?.m?.burst&&!row.m.burst;
 if(!now||now.small||!plain&&!sameShot(now,row)||photoSize(now)<=photoSize(row))return;
 const bytes=await photoRead(now.blob);if(!bytes)return;
 row.blob=photoMade(bytes,now.blob.type||'image/jpeg');delete row.small;row.fields={...row.fields,notes:String(row.fields.notes||'').replace(keptWords,'').trim()}
}
async function keptStore(row,edit,put=row){
 const base=row.id;
 for(let n=2;;n++){
  const old=await storeData('get',row.id);
  put.id=row.id;
  if(!old)return storeRow('add',put);
  if(old.time===row.time&&sameSaved(old,put)&&await samePhoto(old.blob,await photoRead(put.blob)).catch(()=>false))return old;
  // The full test takes the place of its own small copy.
  if(old.small&&old.time===row.time)return storeRow('put',put);
  await fullerPhoto(old,put,edit);
  // The same test, stored earlier: this is a change to it, or it has since got its GPS.
  if(edit&&old.time<=row.time||old.m.burst?.capturedAt&&sameShot(old,row))return old.time>row.time?old:storeRow('put',put);
  row.id=base+'-R'+n
 }
}
async function keptRetry(){
 if(keptRunning||!keptRows.size)return;
 if(busy||captureSession?.taking)return keptSoon();
 keptRunning=true;let done=0,last=null;
 try{
  for(const [id,kept] of [...keptRows]){
   if(keptRows.get(id)!==kept)continue;
   const {row,edit,note}=kept;last=kept;
   const was=JSON.stringify(row.m),copy=await keptStore(row,edit);
   // Changed while it was being written, such as a late GPS fix: once more.
   if(JSON.stringify(row.m)!==was)continue;
   keptRows.delete(id);keptDrop(id,note);done++;last=null;
   records=records.map(r=>r===row||r.id===id?{...r,id:row.id,blob:copy.blob}:r);
   if(recordId===id){recordId=row.id;openTime=row.time}
  }
 }catch(e){
  console.error('Store again',e);
  if(last){last.why=e;const id=last.row.id;await keptSmall(last);if(last.row.id!==id&&recordId===id)recordId=last.row.id}
 }finally{
  keptRunning=false;keptWait=Math.min(keptWait*2,15000);keptSoon();
  keptShow();
  if(done){if(!dirty)draftClear();syncExcel();if(!keptRows.size){toast(done===1?'The photo is stored now.':done+' photos are stored now.')}}
 }
}
// Every open window holds this lock, and it goes when the window does.
globalThis.navigator?.locks?.request?.('sandpatch-window',{mode:'shared'},()=>new Promise(()=>{}))?.catch?.(()=>{});
async function onlyWindow(){try{const {held}=await within(navigator.locks.query(),3000);return held.filter(l=>l.name==='sandpatch-window').length===1}catch{return false}}
// At the start: a reading that was written down but never confirmed.
async function keptRecover(){
 const list=keptList().filter(x=>!keptRows.has(x.id));if(!list.length)return;
 let back=0,later=false,drafts=[];
 try{await draftHeld;drafts=(await draftList()).map(x=>x.draft)}catch{}
 for(const x of list){
  // Another window may be in the middle of saving it.
  if(Date.now()-x.time<20000&&!await onlyWindow()){later=true;continue}
  try{
   if(!x.id||!x.fields||!x.m?.axes){keptDrop(x.id);continue}
   const old=await storeData('get',x.id),at=x.m.burst?.capturedAt;
   // Another photo may have taken this spot since. Then both tests are kept.
   const shot=!!at&&old?.m.burst?.capturedAt===at&&old.m.burst.arrived===x.m.burst.arrived;
   if(old&&(shot?old.time>=x.time||!x.edit:(!at||x.edit)&&old.time>=x.time)){keptDrop(x.id);continue}
   const draft=drafts.find(d=>photoSize(d)&&at&&d.m?.burst?.capturedAt===at&&d.m.burst.arrived===x.m.burst.arrived),rows=x.m.burst?.rows||[],preview=rows[x.m.burst?.pick||0]?.preview;
   const full=draft&&photoOpen(draft).blob||x.edit&&old?.blob,photo=full||photoFromURL(preview)||keptBlank();
   for(const r of rows)if(!r.preview)r.preview=preview||keptBlank.url;
   const row={id:x.id,time:x.time,...(full?{}:{small:true}),blob:photo,original:cp(x.m),m:x.m,fields:full?x.fields:{...x.fields,notes:[x.fields.notes,keptWords].filter(Boolean).join(' ')}};
   try{await keptStore(row,x.edit);keptDrop(x.id)}catch(e){await keptHold(row,x.edit,e)}
   records=[row,...records.filter(r=>r.id!==row.id)].sort((a,b)=>b.time-a.time);back++;
   if(draft&&full&&!keptRows.has(row.id)){draftsBack.add(draft.at);await draftSettle().catch(()=>{})}
  }catch(e){console.error('Bring back',e)}
 }
 if(later)setTimeout(keptRecover,21000);
 if(back){stationUpdate();syncExcel();toast(back===1?'A reading that was not stored last time is back.':back+' readings that were not stored last time are back.')}
}
// Smallest valid picture, for the frames that are left out.
const keptDot='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
// The result screen follows what has really been stored.
let keptShown=null;
function keptShow(){
 fieldStatus();
 if(!keptShown||!outcome.open||!$('outKept'))return;
 const kept=[...keptRows.values()].find(k=>k.row===keptShown);
 if(kept)keptFeedback(keptShown,kept);else{const row=records.find(r=>r.id===keptShown.id)||keptShown;keptShown=null;savedFeedback(row)}
}
function keptBlank(){
 const c=document.createElement('canvas');c.width=400;c.height=300;const g=c.getContext('2d');g.fillStyle='#ddd';g.fillRect(0,0,400,300);g.fillStyle='#333';g.font='22px sans-serif';g.fillText('Photo was not stored',90,155);
 keptBlank.url=c.toDataURL('image/jpeg',.8);return photoFromURL(keptBlank.url)
}
// Everything saved, with the tests that still wait to be stored. When the storage
// cannot be read, a list on the screen shows what was read before (`shown`), but a
// file must never be made from part of the tests.
async function allRows(shown=false){
 let rows;try{rows=await storeData('getAll')}catch(e){if(!shown||!keptRows.size)throw e;rows=records}
 return [...[...keptRows.values()].map(k=>k.row),...rows.filter(r=>![...keptRows.values()].some(k=>k.row.id===r.id))]
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){keptWait=2000;keptRetry()}});
window.addEventListener('pageshow',()=>keptRetry());
