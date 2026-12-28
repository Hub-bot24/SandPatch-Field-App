'use strict';
// Where a test was taken can wait: the photo, the reading and the GPS are kept,
// so the next patch never has to. Tests without a place are sorted afterwards.
const placeMissing=r=>r.m.sample||r.m.route||!values(r.m).depth?[]:[!String(r.fields.road||'').trim()&&'road',String(r.fields.chain??'')===''&&'chainage',!r.m.position&&'position'].filter(Boolean);
const placeLeft=()=>records.filter(r=>placeMissing(r).length&&!keptRows.has(r.id)).sort((a,b)=>a.time-b.time);
// A typed chainage stays for the next patch, which may be at another stop by then.
function typedFar(row,gps=row.m.gps){
 const as=(r,fix)=>({m:{gps:fix,route:{id:JSON.stringify(['road','project','lot'].map(k=>oddClean(r.fields[k]))),key:r.id,station:+r.fields.chain,chain:String(+r.fields.chain)}}});
 const typed=r=>!r.m.sample&&!r.m.route&&r.fields.chain!==''&&r.fields.chain!=null&&oddClean(r.fields.road);
 return row&&gps&&typed(row)?routeFar(as(row,gps).m,records.filter(r=>typed(r)&&Math.abs(r.time-row.time)<432e5).map(r=>as(r,r.m.gps))):''
}
async function placeSave(id,fields,position){
 for(let n=0;;n++){
  const was=await storeData('get',id);if(!was)throw Error('That test is no longer on this phone.');
  const place=s=>s&&{...s,position},row={...was,time:Date.now(),fields:{...was.fields,...fields},m:place(was.m),original:place(was.original)};
  // A late GPS fix can be stored in between. Then start from the new copy.
  try{await storeRow('swap',row,now=>now?.time===was.time&&!now.m.gps===!was.m.gps)}catch(e){if(e?.told&&n<2)continue;throw e}
  return row
 }
}
// Road, chainage and position of one test. `done` gets the changed test, or
// nothing when it was left for later.
function placeSheet(row,done,left=0){
 if(busy)return;
 if(keptRows.has(row.id))return toast('This photo is still being stored. Try again in a moment.');
 const near=records.filter(r=>r.id!==row.id&&!r.m.sample&&!r.m.route&&r.fields.road&&Math.abs(r.time-row.time)<432e5).sort((a,b)=>b.time-a.time);
 // Within one cross-section the road and chainage are most likely the same.
 const beside=row.m.gps?.acc&&near.find(r=>r.fields.chain!==''&&r.m.gps?.acc&&groundGap(r.m.gps,row.m.gps)<30);
 const v=values(row.m),at=new Date(row.m.burst?.capturedAt||row.fields.date||row.time),url=row.m.burst?.rows?.[row.m.burst.pick]?.preview||'';let position=row.m.position||'';
 modal('Where was this patch?','<div class="runBox placeBox"><div class="placeTop">'+(url?'<img alt="Patch" src="'+esc(url)+'">':'')+'<p><b>'+format(v.depth,2)+' mm</b><br>'+(isNaN(at)?'':esc(at.toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit'})))+(left?'<br>'+left+' more to sort':'')+'</p></div><div class="runGrid"><label>Road name<input id="placeRoad" autocomplete="off"></label><label>Chainage (m)<input id="placeChain" type="number" step="any" inputmode="decimal"></label></div>'+
 laneSpots(row.m).map(l=>'<p class="placeLane">'+esc(l.name)+'</p><div class="placeSpots">'+l.spots.map(([value,text])=>'<button type="button" class="btn" data-spot="'+esc(value)+'">'+esc(text)+'</button>').join('')+'</div>').join('')+
 '<button class="btn primary full" id="placeSave">Save</button><button class="textBtn" id="placeLater">'+(left?'Sort the rest later':'Not now')+'</button></div>');
 $('placeRoad').value=row.fields.road||near[0]?.fields.road||'';$('placeChain').value=row.fields.chain||beside?.fields.chain||'';
 const spots=[...$('body').querySelectorAll('[data-spot]')],paint=()=>spots.forEach(b=>b.setAttribute('aria-pressed',b.dataset.spot===position));paint();
 for(const b of spots)b.onclick=()=>{position=position===b.dataset.spot?'':b.dataset.spot;paint()};
 on('placeLater',()=>{closeM();done(null)});
 on('placeSave',async()=>{
  if(busy)return;busy=true;$('placeSave').disabled=true;
  const fields={road:$('placeRoad').value.trim(),chain:$('placeChain').value.trim()};let saved=null;
  try{
   saved=await placeSave(row.id,fields,position);
   // The test still open on the screen behind follows.
   if(recordId===row.id){m.position=position;if(original)original.position=position;$('road').value=fields.road;$('chain').value=fields.chain;openTime=saved.time;stoneShow()}
   records=[saved,...records.filter(r=>r.id!==row.id)].sort((a,b)=>b.time-a.time)
  }catch(e){console.error('Place',e);toast('Not changed. '+(e?.message?.startsWith('That test')?e.message:'Try again.'))}
  finally{busy=false;if($('placeSave'))$('placeSave').disabled=false}
  if(!saved)return;
  closeM();syncExcel();if(recordId===row.id)roadView();if(!$('log').hidden)renderLog();done(saved)
 })
}
// One after the other, in the order they were taken.
function placeSort(){
 const [row,...rest]=placeLeft();if(!row){fieldStatus();return}
 const again=()=>{const next=placeLeft().filter(r=>r.id!==row.id);if(next.length&&!placeMissing(records.find(r=>r.id===row.id)||row).length)placeSort();else{fieldStatus();toast(placeLeft().length?'Saved.':'All tests have a position.')}};
 placeSheet(row,saved=>saved?again():fieldStatus(),rest.length)
}
