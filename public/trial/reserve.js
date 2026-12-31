'use strict';
// Room on the phone. Safari does not tell an app how much space is really left,
// so the app keeps some of it aside: 24 pieces of 16 MB, room for about 300
// photos, and a few small ones that are only for readings with a small photo.
// When a test no longer fits, a piece is given back, the test is saved after
// all, and from then on it is known how many patches still fit.
// The pieces are in the store for offline files. On a phone that is completely
// full it is the only one where Safari still removes a file and says honestly
// that a new one did not fit. Its database then answers "stored" for a photo
// that is empty after a restart, so room is made sure of before every photo.
const roomHome='sandpad-room-trial',roomBig=24,roomSmall=8,roomPiece=16*1048576,roomDayKey='sandpatch.room.asked',roomOkKey='sandpatch.room.ok';
let roomHeld=null,roomShort=false,roomFilling=false,roomPut=null,roomAt=0,roomQuota=Infinity;
// Names of the pieces that are there: the small ones first, then the big ones.
let roomHave=[];
const roomNames=[...Array(roomSmall).keys()].map(n=>'small-'+n).concat([...Array(roomBig).keys()].map(n=>'big-'+n)),roomBigs=()=>roomHave.filter(n=>n.startsWith('big-')).length;
const roomShelf=()=>within(caches.open(roomHome),8000);
const roomPath=name=>'./'+roomHome+'/'+name;
async function roomWrite(name,size){
 // A pattern, not zeros, which some phones would store as nothing.
 const bytes=new Uint8Array(size);for(let i=0;i<size;i+=64)bytes[i]=i>>6;
 const shelf=await roomShelf();
 try{await within(shelf.put(roomPath(name),new Response(bytes)),20000)}
 catch(e){await within(shelf.delete(roomPath(name)),8000).catch(()=>{});throw e}
}
const roomDrop=async name=>within((await roomShelf()).delete(roomPath(name)),8000);
// How big a test is on this phone, from the last ones saved.
function roomEach(){
 const list=records.filter(r=>!r.m.sample&&!r.small&&r.blob?.size).slice(0,40).map(r=>r.blob.size);
 return Math.max(8e5,list.length?list.reduce((a,b)=>a+b)/list.length*1.08:1.3e6)
}
// About how many more patches fit, or null while there is more than enough.
function roomLeft(){
 const fits=bytes=>{const n=Math.max(0,Math.floor(bytes/roomEach()));return n>=100?Math.floor(n/50)*50:n>=20?Math.floor(n/10)*10:n};
 if(roomShort&&roomHeld!==null)return fits(roomHeld*roomPiece);
 return roomQuota<roomBig*roomPiece?fits(roomQuota):null
}
// Takes the space aside, a piece at a time, whenever nothing else is going on.
async function roomFill(){
 if(roomFilling||photoPrivate||typeof caches==='undefined')return;
 roomFilling=true;roomAt=Date.now();
 try{
  const there=(await within((await roomShelf()).keys(),8000)).map(r=>r.url.split('/').pop());
  roomHave=roomNames.filter(n=>there.includes(n));if(roomHave.length)roomHeld=roomBigs();
  for(const name of roomNames){
   if(roomHave.includes(name))continue;
   if(busy||captureSession||phoneOpen)return;
   try{roomPut=roomWrite(name,name.startsWith('big-')?roomPiece:1048576);await roomPut}catch(e){
    // Full, unless this browser has never been able to keep a piece at all.
    console.error('Reserve',e);
    if(!roomHave.length&&!pref(roomOkKey)){roomHeld=null;return}
    // Leave some room, so the next photo and the phone itself have it.
    roomShort=true;roomHeld=roomBigs();if(roomHeld>1)await roomFree();return
   }
   roomHave=roomNames.filter(n=>n===name||roomHave.includes(n));roomHeld=roomBigs();
   if(!pref(roomOkKey))persist(roomOkKey,'1')
  }
  roomShort=false
 }catch(e){console.error('Reserve',e)}
 finally{
  roomFilling=false;roomPut=null;
  try{const {quota,usage}=await navigator.storage.estimate();roomQuota=quota-usage}catch{}
  roomPaint()
 }
}
// Gives a piece back. The small ones go to small copies only.
async function roomFree(small=false){
 if(roomHeld===null)return false;
 while(small?roomHave.length:roomBigs()){
  const name=roomHave.pop();roomHeld=roomBigs();roomShort=true;setTimeout(roomPaint,0);
  try{if(await roomDrop(name))return true}catch(e){console.error('Reserve',name,e)}
 }
 return false
}
// Makes sure there is room for this test, before it is stored: writes something
// larger and takes it away again. Gives back pieces until that works.
async function roomSure(record){
 if(roomHeld===null)return true;
 const size=Math.max(record.small?4e5:3e6,photoSize(record)*2);
 for(let n=0;n<4;n++){
  try{await roomPut}catch{}
  try{await roomWrite('try',size);await roomDrop('try');return true}
  catch(e){
   if(e?.name==='TimeoutError'||/timed? ?out/i.test(e?.message||''))return true;
   console.error('Room',e);if(!await roomFree(record.small))break;
   // Safari removes the file a moment later.
   await new Promise(r=>setTimeout(r,60*(n+1)))
  }
 }
 roomShort=true;roomPaint();return false
}
const roomText=n=>n?'Room for about '+n+' more '+(n===1?'patch':'patches'):'Phone full. Readings are saved, photos only small';
function roomPaint(){
 fieldStatus();
 const n=roomLeft();let line=$('outRoom'),top=$('homeRoom');
 if(n===null){line?.remove();top?.remove();return}
 if(!top&&$('routePanel')){top=document.createElement('button');top.id='homeRoom';top.type='button';top.onclick=roomHelp;$('routePanel').before(top)}
 if(top)top.textContent=roomText(n)+'. Tap to see what to do';
 if(typeof outcome!=='undefined'&&outcome.open&&outcome.classList.contains('passed')&&!line){line=document.createElement('p');line.id='outRoom';$('outPrimary').before(line)}
 if(line)line.textContent=roomText(n)+'. '+(n?'Free some space today.':'Free some space now.');
 roomRemind()
}
// Once a day on the start screen, and again when it is nearly gone.
function roomRemind(){
 const n=roomLeft();if(n===null||!m?.welcome||busy||captureSession||document.hidden||$('modal').open||outcome.open)return;
 const step=now().slice(0,10)+(n<30?'|last':n<130?'|day':'');if(pref(roomDayKey)===step)return;
 persist(roomDayKey,step);roomHelp()
}
function roomHelp(){
 const n=roomLeft();
 modal(n?'Phone storage is getting low':'Phone storage is full','<p><b>'+(n===null?'There is enough room again.':roomText(n)+'.')+'</b> Every test saved so far is safe.</p><ol class="steps"><li>Tap <b>Finish day</b> and check the file arrived.</li><li>Open the iPhone\'s <b>Settings, General, iPhone Storage</b>. Delete videos, photos or apps you don\'t need, and empty Recently Deleted in Photos.</li><li>Come back here. The app looks again by itself.</li></ol><p>Never delete SandPatch or Safari\'s website data. That removes your tests.</p><div class="actions"><button class="btn primary" id="roomDay">Finish day</button><button class="btn" id="roomDone">Close</button></div>');
 on('roomDay',finishDay);on('roomDone',closeM)
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&(roomShort||Date.now()-roomAt>36e5))setTimeout(roomFill,3000)});
setInterval(()=>{roomRemind();if(!document.hidden&&roomHave.length<roomNames.length&&Date.now()-roomAt>(roomShort?600000:15000))roomFill()},15000);
