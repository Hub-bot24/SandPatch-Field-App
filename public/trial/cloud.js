'use strict';
// The safety copy in the tester's own Google Drive. It runs behind the app: the
// phone stays the place where tests are kept, and nothing here holds up, changes
// or removes a test. It sends with signal and the app open, readings first, then
// the photos, and carries on where it stopped. The code that opens the backup is
// typed in on the phone and is never part of the app's own files.
const cloudKey='sandpatch.cloud',cloudSetupKey='sandpatch.cloud.setup',cloudCheckKey='sandpatch.cloud.checked',cloudLastKey='sandpatch.cloud.last';
const cloudCode=text=>{const [,url,key]=/(https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec)#([a-f0-9]{64})/.exec(String(text||'').replace(/\s+/g,''))||[];return url?{url,key}:null};
let cloudTo=cloudCode(pref(cloudKey)),cloudDone=new Map(),cloudLoaded=false,cloudRunning=false,cloudTrouble='',cloudWait=5000,cloudNext=0,cloudFails=0,cloudSeen='',cloudFull=0,cloudBack=null;

// What has been sent, in a small database of its own.
let cloudBase=null;
function cloudOpen(){
 return cloudBase||(cloudBase=within(new Promise((ok,bad)=>{
  const r=dbHome.indexedDB.open('sandpatch-trial-cloud',1);r.onupgradeneeded=()=>r.result.createObjectStore('sent',{keyPath:'id'});
  r.onsuccess=()=>{r.result.onclose=()=>{cloudBase=null};ok(r.result)};r.onerror=()=>bad(r.error)
 }),8000).catch(e=>{cloudBase=null;throw e}))
}
async function cloudStore(work){
 for(let n=0;;n++)try{
  const tx=(await cloudOpen()).transaction('sent','readwrite'),r=work(tx.objectStore('sent'));
  return await within(new Promise((ok,bad)=>{tx.oncomplete=()=>ok(r?.result);tx.onabort=tx.onerror=()=>bad(tx.error)}),10000)
 }catch(e){cloudBase=null;if(n)throw e}
}
// Losing this list only costs time: what is in Drive is looked up again.
async function cloudMark(id,change){
 const e={...cloudDone.get(id),id,...change};cloudDone.set(id,e);
 await cloudStore(t=>t.put(e)).catch(e=>console.error('Safety copy list',e))
}

const cloudHex=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
function cloud64(bytes){let s='';for(let i=0;i<bytes.length;i+=8190)s+=btoa(String.fromCharCode(...bytes.subarray(i,i+8190)));return s}
const cloudBytes=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
async function cloudAsk(act,body={},wait=60000,to=cloudTo){
 const stop=new AbortController(),timer=setTimeout(()=>stop.abort(),wait);
 try{
  // Plain text, no cookies: a simple request, which Google answers to any page.
  const r=await fetch(to.url,{method:'POST',body:JSON.stringify({...body,act,key:to.key}),credentials:'omit',cache:'no-store',redirect:'follow',signal:stop.signal}),text=await r.text();
  let out;try{out=JSON.parse(text)}catch{throw Object.assign(Error('No answer from the backup'),{cloud:'answer'})}
  if(!out.ok)throw Object.assign(Error(out.text||out.error),{cloud:out.error||'failed'});
  return out
 }finally{clearTimeout(timer)}
}

// Short fingerprint of everything in a test except its pictures.
function cloudPrint(r){
 const {burst,...rest}=r.m,s=JSON.stringify([r.time,!!r.small,r.fields,rest,burst&&[burst.capturedAt,burst.pick,burst.rows?.map(x=>[x.ds,x.reason])]]);
 let a=5381,b=52711;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=a*33^c;b=b*31^c}
 return (a>>>0).toString(36)+(b>>>0).toString(36)
}
// What the list in Drive says about the place, which can change without the test.
const cloudPlace=r=>(typeof chainOf==='function'?chainOf(r):'')+'|'+(r.m.route&&typeof laneWay==='function'?laneWay(r.m.route):'');
const cloudMine=()=>records.filter(r=>!r.m.sample);
// Which photo a test was read from. The full photo known for an ID only counts for
// a test of that same photo: the spot can have been done again since.
const cloudShot=r=>r.m.burst?.capturedAt?r.m.burst.capturedAt+'|'+r.m.burst.arrived:'';
const cloudWhole=r=>{const f=r.small&&cloudDone.get(r.id)?.full;return f&&(f.shot===undefined||f.shot===cloudShot(r))?f:undefined};
// In Drive there is only a small picture of this one, so no full photo can come.
const cloudFullOf=(s,row)=>s.photo.small?undefined:{...s.photo,shot:cloudShot(row)};
function cloudPending(){
 const tests=[],photos=[];
 for(const r of cloudMine()){
  const e=cloudDone.get(r.id),place=cloudPlace(r);if(e)e.place??=place;
  if(!e||e.gone||e.place!==place||e.print!==cloudPrint(r))tests.push(r);else if(!e.photo)photos.push(r)
 }
 return {tests,photos,gone:[...cloudDone.values()].filter(e=>e.gone===1)}
}
// Never while a photo is taken or measured, or a test is being saved.
const cloudFree=()=>!busy&&!phoneOpen&&!captureSession&&!restoring&&!(outcome.open&&outcome.className==='saving');

// Someone looking in Drive reads the road and the spot in the name.
function cloudPhotoName(r,sha,type){
 const slug=v=>String(v??'').replace(/[^\w.-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40),chain=typeof chainOf==='function'?chainOf(r):r.fields.chain;
 return [slug(r.fields.date).slice(0,10),slug(r.fields.road)||'Road',chain!==''&&chain!=null?'CH'+slug(chain):'',slug(r.m.position)].filter(Boolean).join('_')+'~'+sha.slice(0,32)+'.'+(/jpe?g/.test(type)?'jpg':slug(type.split('/')[1])||'jpg')
}
function cloudLine(r){
 let d={};try{d=bookRow(r)}catch(e){console.error(e)}
 const e=sandEstimate(r.m),n=v=>v===''||v==null||!Number.isFinite(+v)?'':+v;
 return {'Test ID':r.id,Road:d.road||'',Chainage:n(d.chain)===''?d.chain||'':n(d.chain),Direction:d.direction||'',Position:d.position||'',Date:String(d.date||'').replace('T',' '),'D1 mm':n(d.D1_mm),'D2 mm':n(d.D2_mm),'D3 mm':n(d.D3_mm),'D4 mm':n(d.D4_mm),'Mean mm':n(d.mean_mm),'Texture depth mm':n(d.MTD_mm),Status:d.status||'',Source:d.source||'','Volume mL':n(d.volume_mL),Latitude:n(d.lat),Longitude:n(d.lon),'GPS +/- m':n(d.accuracy_m),Project:d.project||'',Lot:d.lot||'','Tested by':d.tester||'','Existing stone':d.existing_stone_mm||'',Surface:d.surface||'',Notes:d.notes||'','Least mm':n(e?.least),'Most mm':n(e?.most),Updated:new Date(r.time).toISOString(),'App version':r.m.burst?.version||''}
}
// The test as it is stored now. One the phone could not store is sent from memory.
const cloudRow=async id=>keptRows.get(id)?.row||storeData('get',id);
async function cloudTest(id){
 const r=await cloudRow(id);if(!r?.blob)return null;
 const {blob,photo,...row}=r,whole=cloudWhole(r);let sha,type=blob.type||'image/jpeg',size=blob.size;
 // A test brought back with only its small picture still belongs to the full one.
 if(whole)({sha,type,size}=whole);else sha=await cloudHex(await within(blob.arrayBuffer(),15000));
 const text=JSON.stringify({v:1,row,photo:{sha,type,size,...(r.small&&!whole?{small:true}:{})},version:APP_VERSION});
 return {id,print:cloudPrint(r),place:cloudPlace(r),full:whole,sha,file:{name:id+'~'+Date.now()+'.json',text,sha:await cloudHex(utf.encode(text)),line:cloudLine(r)}}
}
// A phone that was filled from an older backup must not put its older reading over
// a newer one in Drive. Such a test is marked `ask`, also for after a restart: it
// only goes once Drive has been looked at, and a newer one comes to this phone.
let cloudThere=new Map(),cloudFresh=false;
async function cloudAskFor(ids,fresh=false){
 if(!ids.length)return;
 if(!cloudLoaded)await cloudLoad();
 const list=ids.map(id=>({...cloudDone.get(id),id,ask:1}));for(const e of list)cloudDone.set(e.id,e);if(!fresh)cloudFresh=false;
 await cloudStore(t=>{for(const e of list)t.put(e)}).catch(e=>console.error('Safety copy list',e))
}
const cloudUnsure=r=>{const e=cloudDone.get(r.id);return !e?.gone&&(!e?.print||!!e.ask)};
async function cloudNewer(list){
 const ask=list.filter(r=>cloudUnsure(r)&&cloudThere.has(r.id)).slice(0,10);if(!ask.length)return false;
 const get=async list=>(await cloudAsk('get',{ids:list.map(r=>cloudThere.get(r.id).file)},90000)).files;let files,came=false;
 // One file that Google does not give must not hold back the other tests. It is
 // asked for again later, and its test waits: it may be older than the one there.
 try{files=await get(ask)}catch(e){
  if(e.cloud!=='failed')throw e;
  files=[];for(const r of ask)try{files.push((await get([r]))[0])}catch(x){if(x.cloud!=='failed')throw x;files.push(null)}
 }
 for(const [k,r] of ask.entries()){
  // Off the list first: a file that cannot be read must not be asked for for ever.
  const there=cloudThere.get(r.id);cloudThere.delete(r.id);let s,row,other;
  if(!files[k]){cloudThere.set(r.id,there);cloudSkip.set(r.id,Date.now());continue}
  try{
   s=JSON.parse(cloudText(files[k]));if(s.gone||s.row?.id!==r.id)continue;
   other=otherShot(r,s.row);
   if(!other&&!(s.row.time>r.time)){
    // This phone has only the small picture of it: the full one there stays the photo.
    if(r.small&&!s.row.small&&!s.photo.small&&sameShot(r,s.row)){await cloudMark(r.id,{full:cloudFullOf(s,r),lost:0});came=true}
    continue
   }
   row=await cloudSmall(s);if(!row)throw Error('Not a test')
  }catch(e){console.error('In Drive, not readable',r.id,e);continue}
  try{
   if(other){
    // Another photo with the same ID, from another phone: both stay.
    if(recordId===r.id||outcome.open||keptRows.has(r.id))throw Error('In use');
    const mine={...await storeData('get',r.id),id:shotId(r)},had=await storeData('get',mine.id),over=had&&restoreOver(had,mine);
    await cloudAskFor([mine.id],true);
    if(!had)await storeRow('add',mine);else if(over)await storeRow('swap',over.row,now=>now?.time===had.time);
    fileMissed(mine.id);fileMissed(r.id)
   }else{const over=restoreOver(r,row);if(!over)continue;row=over.row}
   const copy=await storeRow('swap',row,now=>now?.time===r.time);records=records.map(x=>x.id===r.id?copy:x);came=true;
   if(other)await refreshBook();
   await cloudMark(r.id,{print:cloudPrint(copy),sha:s.photo.sha,photo:cloudHeld.has(s.photo.sha.slice(0,32))?1:0,full:copy.small?cloudFullOf(s,copy):undefined,gone:0,ask:0})
  }catch(e){console.error('Newer in Drive',r.id,e);cloudThere.set(r.id,there);cloudSkip.set(r.id,Date.now())}
 }
 if(came){cloudBackFind();stationUpdate();syncExcel()}
 return true
}
async function cloudSendTests(list){
 if(await cloudNewer(list))return;
 const batch=[];let size=0;
 for(const r of list){
  let t=null;try{t=await cloudTest(r.id)}catch(e){console.error('Safety copy, test',r.id,e)}
  // One unreadable test must not hold back the rest.
  if(!t){cloudSkip.set(r.id,Date.now());continue}
  batch.push(t);size+=t.file.text.length;if(batch.length>=10||size>6e5)break
 }
 if(!batch.length)return;
 for(const t of batch)cloudGoing.add(t.id);
 try{
 const {sheet}=await cloudAsk('tests',{list:batch.map(t=>t.file)});if(sheet!==true)cloudLineWait=true;
 // One deleted while it was on its way is marked as deleted there next.
 for(const t of batch)await cloudMark(t.id,{print:t.print,place:t.place,full:t.full,gone:cloudDone.get(t.id)?.gone===1&&!records.some(r=>r.id===t.id)?1:0,line:sheet===true?0:(cloudDone.get(t.id)?.line||0)+1,ask:0,photo:cloudHeld.has(t.sha.slice(0,32))||cloudDone.get(t.id)?.sha===t.sha&&!!cloudDone.get(t.id)?.photo,sha:t.sha})
 }finally{cloudGoing.clear()}
}
// Tests on their way now. And those whose line did not get into the list in Drive,
// while the test itself did: they go again in the next round, after all photos, a few times a day.
const cloudGoing=new Set();let cloudLineWait=false;
const cloudLines=()=>cloudLineWait?[]:cloudMine().filter(r=>{const n=cloudDone.get(r.id)?.line;return n>0&&n<6&&!cloudSkipped(r)});
const cloudSkip=new Map(),cloudHeld=new Set();
const cloudSkipped=r=>Date.now()-(cloudSkip.get(r.id)||0)<6e5;
async function cloudSendPhoto(r){
 const row=await cloudRow(r.id),e=cloudDone.get(r.id);if(!row?.blob||!e)return void cloudSkip.set(r.id,Date.now());
 // The full photo of a test that was brought back is in Drive already.
 // Unless the other phone has not sent it yet: then it is not backed up.
 const whole=cloudWhole(row);if(whole)return cloudHeld.has(whole.sha.slice(0,32))?cloudMark(r.id,{photo:1}):void cloudSkip.set(r.id,Date.now());
 let bytes;try{bytes=new Uint8Array(await within(row.blob.arrayBuffer(),15000))}catch(x){console.error(x);return void cloudSkip.set(r.id,Date.now())}
 const sha=await cloudHex(bytes),type=row.blob.type||'image/jpeg';
 // The photo changed since its readings went: they go again first.
 if(sha!==e.sha)return cloudMark(r.id,{print:''});
 const about={id:r.id,name:cloudPhotoName(row,sha,type),type,sha};
 if(!cloudHeld.has(sha.slice(0,32))){
  if(!cloudWeak){
   const began=Date.now();
   try{await cloudAsk('photo',{...about,data:cloud64(bytes)},60000)}
   catch(x){if(!x.cloud&&!cloudLeft(x,began))cloudWeak=Date.now();throw x}
  }else await cloudPieces(about,bytes)
 }
 cloudHeld.add(sha.slice(0,32));await cloudMark(r.id,{photo:1})
}
// On a weak signal the photo goes in pieces. Those that arrived stay there, so
// the next try, even after the app was closed, only sends what is missing.
let cloudWeak=0;
// When the app is left, the iPhone drops what was being sent. That is not a weak
// signal: it goes again, whole, as soon as the app is back.
let cloudHid=0;
const cloudLeft=(e,since)=>!e.cloud&&(document.hidden||cloudHid>=since);
async function cloudPieces(about,bytes){
 const cut=196608,of=Math.ceil(bytes.length/cut);let {missing}=await cloudAsk('piece',{...about,of},45000);
 for(let guard=0;missing.length&&guard<of*2;guard++){
  if(!cloudFree()||document.hidden)throw Object.assign(Error('Paused'),{cloud:'paused'});
  const n=missing[0],part=bytes.subarray(n*cut,(n+1)*cut);
  ({missing}=await cloudAsk('piece',{...about,of,n,part:await cloudHex(part),data:cloud64(part)},60000));cloudWorked()
 }
 if(missing.length)throw Error('Pieces missing')
}
// Roads, spreaders and the Excel form, whenever they have changed.
async function cloudSetup(){
 if(!routeStore.plans.length&&!cloudMine().length)return;
 const form=await formStore().catch(()=>null),text=JSON.stringify({v:1,profiles:toolsDB,plans:routeStore.plans,active:routeStore.active,list:pref(listPref),form:form?{name:form.name,data:cloud64(new Uint8Array(await form.file.arrayBuffer()))}:null}),sha=await cloudHex(utf.encode(text));
 if(pref(cloudSetupKey)===sha)return;
 const phone=phoneMark();
 await cloudAsk('tests',{list:[{name:'setup-'+phone+'~'+Date.now()+'.json',text,sha}]});persist(cloudSetupKey,sha)
}
async function cloudList(of){
 const files=[];let next='';
 do{const out=await cloudAsk('list',{of,next},90000);files.push(...out.files);next=out.next}while(next);
 return files
}
// The newest file of each test, by the time it was sent.
function cloudNewest(files){
 const best=new Map();
 for(const [name,file] of files){const [,id,at]=/^(.+)~(\d+)\.json$/.exec(name)||[];if(id&&!(best.get(id)?.at>=+at))best.set(id,{file,at:+at})}
 return best
}
const cloudPhotoOf=files=>new Map(files.map(([name,id])=>[/~([a-f0-9]{32})\.\w+$/.exec(name)?.[1],id]));
// Looks in Drive itself, so "backed up" is what is there and not what was sent.
async function cloudCheck(){
 const began=Date.now(),tests=cloudNewest(await cloudList('Tests')),photos=cloudPhotoOf(await cloudList('Photos'));
 cloudThere=new Map(tests);cloudHeld.clear();for(const k of photos.keys())if(k)cloudHeld.add(k);
 for(const e of [...cloudDone.values()]){
  if(e.line>5)await cloudMark(e.id,{line:1});
  const here=tests.has(e.id),photo=!!e.sha&&cloudHeld.has((e.full?.sha||e.sha).slice(0,32));
  if(e.print&&!here)await cloudMark(e.id,{print:'',photo:0});
  else if(!!e.photo!==photo||photo&&e.lost)await cloudMark(e.id,{photo:photo?1:0,lost:0})
 }
 await cloudAskFor(cloudMine().filter(r=>cloudUnsure(r)&&tests.has(r.id)).map(r=>r.id),true);cloudFresh=true;
 persist(cloudCheckKey,String(began));return {tests,photos}
}
function cloudWorked(){cloudFails=0;cloudWait=5000;cloudTrouble='';persist(cloudLastKey,String(Date.now()))}

// One round: readings first, always. After each photo new readings go ahead again.
async function cloudRun(){
 if(!cloudTo||cloudRunning||!cloudLoaded||Date.now()<cloudNext||document.hidden)return;
 cloudRunning=true;cloudLineWait=false;const to=cloudTo,began=Date.now();
 try{
  const work=async lock=>{
   if(lock===null)return;
   if(!cloudDone.size&&cloudMine().length&&!pref(cloudCheckKey))await cloudCheck();
   for(;;){
    if(!cloudFree()||document.hidden||to!==cloudTo)return;
    const p=cloudPending(),tests=p.tests.filter(r=>!cloudSkipped(r)),photos=p.photos.filter(r=>!cloudSkipped(r));
    cloudPaint(p);
    if(!cloudFresh&&tests.some(r=>cloudDone.get(r.id)?.ask&&cloudUnsure(r)))await cloudCheck();
    else if(tests.length)await cloudSendTests(tests);
    else if(p.gone.length)await cloudGone(p.gone);
    else if(cloudBack?.photos.length)await cloudFillPhoto();
    else if(photos.length){await cloudSetup();await cloudSendPhoto(photos[0])}
    else if(cloudLines().length)await cloudSendTests(cloudLines());
    else{
     await cloudSetup();
     if(Date.now()-(+pref(cloudCheckKey)||0)>864e5){await cloudCheck();cloudWorked();continue}
     return
    }
    cloudWorked()
   }
  };
  // Two windows of the app would send everything twice.
  await (navigator.locks?navigator.locks.request('sandpatch-trial-cloud',{ifAvailable:true},work):work())
 }catch(e){
  if(cloudLeft(e,began)){if(!document.hidden){cloudNext=0;setTimeout(cloudRun,500)}}
  else if(e.cloud!=='paused'){
   console.warn('Safety copy',e.message);cloudFails++;
   cloudTrouble=e.cloud==='key'?'key':e.cloud==='full'?'full':!navigator.onLine?'signal':await cloudSignal()?cloudFails>2?'google':'':'signal';
   cloudNext=Date.now()+(cloudTrouble==='key'||cloudTrouble==='full'?18e5:cloudWait);cloudWait=Math.min(cloudWait*2,12e4)
  }
 }finally{cloudRunning=false;if(cloudWeak&&Date.now()-cloudWeak>6e5)cloudWeak=0;cloudPaint()}
}
// Is it the signal or the backup? The app's own address answers that.
async function cloudSignal(){
 const stop=new AbortController(),t=setTimeout(()=>stop.abort(),8000);
 try{return (await fetch('./sw.js?signal='+Date.now(),{method:'HEAD',cache:'no-store',signal:stop.signal})).ok}catch{return false}finally{clearTimeout(t)}
}
async function cloudGone(list){
 const some=list.slice(0,10),files=[];
 for(const e of some){const text=JSON.stringify({v:1,gone:true,id:e.id});files.push({name:e.id+'~'+Date.now()+'.json',text,sha:await cloudHex(utf.encode(text)),line:{'Test ID':e.id,Status:'Deleted on the phone'}})}
 const {sheet}=await cloudAsk('tests',{list:files});
 // The list in Drive has to show it too, so it gets a few more tries.
 for(const e of some)if(cloudDone.get(e.id)?.gone===1)await cloudMark(e.id,sheet!==true&&(e.line||0)<3?{line:(e.line||0)+1}:{gone:2,print:'',line:0})
}

// Bringing everything back on an empty phone, or on a computer. Readings come
// first with their small picture, then the full photos fill in behind.
async function cloudFind(){
 const {tests,photos}=await cloudCheck(),here=new Set(records.map(r=>r.id)),setups=[],fresh=[];
 for(const [id,t] of tests)if(/^setup-/.test(id))setups.push(t);else if(!here.has(id))fresh.push({id,...t});
 return {setups:setups.sort((a,b)=>b.at-a.at),fresh:fresh.sort((a,b)=>b.at-a.at),photos}
}
const cloudText=data=>new TextDecoder().decode(cloudBytes(data));
async function cloudApply(text){
 const s=JSON.parse(text),plans=routeImports(s.plans),newer=routeNewer(s.plans,[],records);
 if(newer.length)routeWrite({...routeStore,plans:routeStore.plans.map(p=>newer.find(x=>x.id===p.id)||p)},false);
 if(plans.length)routeWrite({...routeStore,plans:[...routeStore.plans,...plans],active:routeStore.active||(plans.some(p=>p.id===s.active)?s.active:'')},false);
 if(!pref(kitKey)&&s.profiles.list.some(t=>t.id===s.profiles.active)&&s.profiles.list.every(t=>typeof t.id==='string'&&!checkTool(t,s.profiles.list)))persistKit(s.profiles);
 else for(const t of s.profiles.list)if(typeof t.id==='string'&&!toolsDB.list.some(x=>x.id===t.id)&&!checkTool(t,toolsDB.list))persistKit({...toolsDB,list:[...toolsDB.list,t]});
 if(s.list&&!pref(listPref))persist(listPref,s.list);
 if(s.form&&!await formStore())await formStore({name:s.form.name,file:new Blob([cloudBytes(s.form.data)])})
}
// A test from Drive, with its small picture until the full photo has come.
async function cloudSmall(s){
 const pics=s.row.m.burst?.rows,blob=photoFromURL(pics?.[s.row.m.burst.pick||0]?.preview)||photoFromURL(pics?.find(p=>p?.preview)?.preview)||keptBlank(),bytes=new Uint8Array(await photoRead(blob));
 return (await backupRows({items:[{row:{...s.row,small:true},type:blob.type,size:blob.size,crc:crc32(bytes)}],profiles:toolsDB},()=>blob)).rows[0]
}
async function cloudRestore(found,report){
 restoring=true;let back=0;const failed=[],here=new Map(records.map(r=>[r.id,r]));
 try{
  for(const s of found.setups){
   const [data]=(await cloudAsk('get',{ids:[s.file]},90000)).files;
   try{await cloudApply(cloudText(data))}catch(e){console.error('Setup',e)}
  }
  for(let i=0;i<found.fresh.length;i+=10){
   const some=found.fresh.slice(i,i+10);let out=null;
   // The signal may drop: try each lot a few times before giving up.
   for(let n=0;!out;n++)try{out=(await cloudAsk('get',{ids:some.map(t=>t.file)},90000)).files}catch(e){if(n>3||e.cloud==='key')throw e;await new Promise(r=>setTimeout(r,2000*(n+1)))}
   for(const [k,data] of out.entries()){
    const id=some[k].id;
    try{
     const s=JSON.parse(cloudText(data));if(s.gone)continue;
     if(s.row.id!==id)throw Error('Wrong test');
     const row=await cloudSmall(s);if(restoreAs(row,here).id!==id)continue;
     try{await storeRow('add',row)}catch(e){if(e?.name!=='ConstraintError')throw e}
     await cloudMark(id,{print:cloudPrint(row),sha:s.photo.sha,photo:found.photos.has(s.photo.sha.slice(0,32))?1:0,full:cloudFullOf(s,row),gone:0});back++
    }catch(e){if(/quota/i.test(e?.name+e?.message))throw e;console.error('Bring back',id,e);failed.push(id)}
   }
   report(Math.min(i+10,found.fresh.length),found.fresh.length)
  }
 }finally{restoring=false;await refreshBook().catch(()=>{});drawTools();stationUpdate();cloudBackFind(found.photos)}
 return {back,failed}
}
// Tests that still have only their small picture, while Drive has the full one.
function cloudBackFind(photos){
 const want=records.filter(r=>cloudWhole(r)&&!cloudDone.get(r.id).lost).map(r=>r.id);
 cloudBack=want.length?{photos:want,files:photos||null}:null
}
async function cloudFillPhoto(){
 const id=cloudBack.photos[0],mine=records.find(r=>r.id===id),full=mine&&cloudWhole(mine);
 if(!cloudBack.files)cloudBack.files=cloudPhotoOf(await cloudList('Photos'));
 const file=full&&cloudBack.files.get(full.sha.slice(0,32));
 if(file){
  const bytes=cloudBytes((await cloudAsk('get',{ids:[file]},120000)).files[0]);
  if(await cloudHex(bytes)!==full.sha)throw Error('Photo arrived damaged');
  const now=await storeData('get',id);
  if(now&&cloudWhole(now)?.sha===full.sha){
   const {small,...whole}=now,notes=String(now.fields.notes||'').replace(keptWords,'').trim(),said=notes!==(now.fields.notes||''),copy=await storeRow('swap',{...whole,fields:{...now.fields,notes},blob:photoMade(bytes.buffer,full.type)},was=>was?.time===now.time&&was.small);
   records=records.map(r=>r.id===id?copy:r);fileMissed(id);await cloudMark(id,{print:said?'':cloudPrint(copy),photo:1})
  }
 }else await cloudMark(id,{lost:1});
 cloudBack?.photos.shift();if(cloudBack&&!cloudBack.photos.length)cloudBack=null
}

const cloudClock=at=>(new Date(at).toDateString()===new Date().toDateString()?'':new Date(at).toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short'})+' ')+new Date(at).toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit'});
function cloudWords(p=cloudPending()){
 const all=cloudMine().length,tests=p.tests.length,photos=p.photos.length,left=tests+photos;
 if(!cloudTo)return ['Not set up',''];
 if(cloudTrouble==='key')return ['Stopped. Connect again','warn'];
 if(cloudTrouble==='full')return [left+' waiting. Google Drive is full','warn'];
 if(cloudBack)return [cloudBack.photos.length+' full photos still coming back',''];
 const thin=cloudMine().filter(r=>r.small&&(!cloudWhole(r)||cloudDone.get(r.id).lost)).length;
 if(!left&&thin)return [all+' backed up, '+thin+' with only a small photo',''];
 if(!left)return [all?'All '+all+' backed up':'Ready',''];
 const what=tests?tests+(tests===1?' patch':' patches'):photos+(photos===1?' photo':' photos');
 if(cloudTrouble==='google')return [what+' waiting. Drive is not answering','warn'];
 if(cloudTrouble==='signal'||!navigator.onLine)return [what+' waiting for signal',''];
 return [what+' to go','']
}
function cloudPaint(p){
 const b=$('cloudHome');if(!b)return;
 const [text,kind]=cloudWords(cloudTo?p:{tests:[],photos:[]}),html='<span>Safety copy</span><b>'+esc(text)+'</b>'+(cloudTo?'':'<em>Set up</em>');
 b.classList.toggle('unset',kind==='warn');if(b.innerHTML!==html)b.innerHTML=html;
 if($('cloudState'))$('cloudState').textContent=text+(cloudTo&&+pref(cloudLastKey)?'. Last sent '+cloudClock(+pref(cloudLastKey)):'')
}
function cloudMenu(){
 if(!cloudTo)return cloudJoin();
 modal('Safety copy','<div class="runBox"><p id="cloudState" role="status"></p><p>Each patch is also copied to your own Google Drive while the app is open and there is signal. This phone stays the main place, and Finish day works as always.</p><button class="btn primary full" id="cloudNow">Copy now</button><button class="btn full" id="cloudGet">Bring tests back from Drive</button><button class="btn full" id="cloudOff">Disconnect</button><p id="cloudMsg" role="status"></p></div>');
 cloudPaint();
 on('cloudNow',()=>{cloudNext=0;cloudWait=5000;cloudSkip.clear();if(!navigator.onLine)$('cloudMsg').textContent='No signal now. It goes by itself later.';cloudRun()});
 on('cloudGet',()=>cloudOffer());
 on('cloudOff',()=>confirmM('Disconnect the safety copy?','New tests will no longer be copied. What is in your Drive stays there, and so does everything on this phone.','Disconnect',()=>{cloudTo=null;cloudTrouble='';persist(cloudKey,'');cloudPaint()}))
}
function cloudJoin(){
 modal('Safety copy','<div class="runBox"><p>Copies each patch to your own Google Drive by itself, whenever there is signal and the app is open.</p><label for="cloudPaste">Paste the connect code from your email</label><input id="cloudPaste" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn primary full" id="cloudGo">Connect</button><p id="cloudMsg" role="status"></p></div>');
 on('cloudGo',async()=>{
  const to=cloudCode($('cloudPaste').value),say=t=>{if($('cloudMsg'))$('cloudMsg').textContent=t};
  if(!to)return say('That is not the whole code. Copy the full line from the email, from https to the end.');
  $('cloudGo').disabled=true;say('Connecting…');
  try{if((await cloudAsk('hello',{},45000,to)).app!=='sandpatch')throw Error()}
  catch(e){if($('cloudGo'))$('cloudGo').disabled=false;return say(e.cloud==='key'?'That code is not right any more. Use the newest email.':'No answer. Check the signal and try again.')}
  // Another Drive has none of what the last one has.
  if(cloudCode(pref(cloudKey+'.was'))?.url!==to.url){cloudDone.clear();cloudHeld.clear();await cloudStore(t=>t.clear()).catch(()=>{});persist(cloudSetupKey,'');persist(cloudCheckKey,'')}
  const code=to.url+'#'+to.key;persist(cloudKey,code);persist(cloudKey+'.was',code);cloudTo=to;cloudTrouble='';cloudNext=0;cloudPaint();
  await cloudOffer(true)
 })
}
async function cloudOffer(joined=false){
 const open='<div class="runBox"><p id="cloudMsg" role="status">Looking in your Drive…</p></div>';modal(joined?'Connected':'Bring tests back',open);
 const box=$('cloudMsg'),here=()=>$('cloudMsg')===box&&$('modal').open;let found;
 try{if(!cloudLoaded)await cloudLoad();found=await cloudFind()}catch(e){console.error(e);if(here())box.textContent=joined?'Connected. Your tests are copied from now on.':'Could not read your Drive. Check the signal and try again.';return}
 finally{setTimeout(cloudRun,100)}
 if(!here())return;
 if(!found.fresh.length){box.textContent=joined?'Connected. Your tests are copied from now on, by themselves.':'Everything in your Drive is already on this phone.';return}
 box.parentElement.innerHTML='<p id="cloudMsg" role="status">Your Drive has '+found.fresh.length+(found.fresh.length===1?' test that is':' tests that are')+' not on this phone. Nothing on this phone is changed.</p><button class="btn primary full" id="cloudYes">Bring them back</button><button class="btn full" id="cloudNo">Not now</button>';
 on('cloudNo',closeM);
 on('cloudYes',async()=>{
  if(restoring||busy)return;
  $('cloudYes').hidden=$('cloudNo').hidden=true;const say=t=>{if($('cloudMsg'))$('cloudMsg').textContent=t};say('Bringing back your tests. Keep the app open.');
  try{
   const {back,failed}=await cloudRestore(found,(n,of)=>say('Bringing back '+n+' of '+of+'. Keep the app open.'));
   if(m?.welcome)homeScreen();
   say(back+(back===1?' test is':' tests are')+' back.'+(failed.length?' '+failed.length+' could not be read.':'')+(cloudBack?' The full photos follow by themselves while the app is open.':''))
  }catch(e){console.error(e);say(/quota/i.test(e?.name+e?.message)?'This phone is full. What came back is kept. Free some space and try again.':'Stopped half way. What came back is kept. Try again when the signal is better.')}
  setTimeout(cloudRun,100)
 })
}

async function cloudLoad(){
 try{for(const e of await cloudStore(t=>t.getAll())||[])cloudDone.set(e.id,e)}catch(e){console.error('Safety copy list',e)}
 cloudLoaded=true
}
function cloudDeleted(id){const e=cloudDone.get(id);if(cloudTo&&(cloudGoing.has(id)||e?.print&&!e.gone))cloudMark(id,{gone:1})}
let cloudTick=0,cloudReady=false;
function cloudWatch(){
 if(!cloudTo||!cloudReady)return;
 // A test deleted by hand is noted in Drive too. One that is only missing is not.
 const d=lastDeleted;if(d&&cloudDone.get(d.id)?.print&&!cloudDone.get(d.id).gone&&!records.some(r=>r.id===d.id))cloudMark(d.id,{gone:1});
 const seen=records.length+'|'+(records[0]?.time||'');
 if(seen!==cloudSeen||++cloudTick%8===0||cloudFails&&!cloudRunning&&Date.now()>=cloudNext){if(seen!==cloudSeen&&cloudTrouble!=='signal')cloudNext=Math.min(cloudNext,Date.now()+1000);cloudSeen=seen;if(!cloudRunning)cloudPaint();cloudRun()}
}
(async()=>{
 on('cloudHome',cloudMenu);cloudPaint({tests:[],photos:[]});
 await cloudLoad();
 // Wait until the saved tests have been read; before that the list looks empty.
 for(let i=0;i<120&&!routeReady;i++)await new Promise(r=>setTimeout(r,500));
 cloudReady=true;cloudBackFind();cloudPaint();cloudRun()
})();
setInterval(cloudWatch,4000);
const cloudWake=()=>{if(!document.hidden&&cloudReady){cloudNext=cloudTrouble==='key'||cloudTrouble==='full'?cloudNext:0;cloudWait=5000;cloudRun()}};
window.addEventListener('online',cloudWake);window.addEventListener('offline',()=>cloudPaint());document.addEventListener('visibilitychange',()=>{if(document.hidden)cloudHid=Date.now();cloudWake()});
