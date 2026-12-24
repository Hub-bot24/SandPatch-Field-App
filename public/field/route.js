'use strict';
// A cross-section is walked in one continuous line. Labels reverse at the
// centre because each set of wheel paths is named in its own heading.
const routeNames=['N','NE','E','SE','S','SW','W','NW'];
const headingWords={N:'North',NE:'North-east',E:'East',SE:'South-east',S:'South',SW:'South-west',W:'West',NW:'North-west'};
const routePaths={R:'Right WP',L:'Left WP',D:'Diff',S:'Shoulder'};
const routeKeys={R:'RWP',L:'LWP',D:'Diff',S:'SH'};
const routeOpposite=d=>routeNames[(routeNames.indexOf(d)+4)%8];
const routeMM=x=>Math.round(Number(x)*1000);
const routeMetres=n=>String(n/1000);
const routeStations=p=>1+Math.floor(Math.abs(p.end-p.start)/p.step);
const routeCh=(p,i)=>p.start+Math.sign(p.end-p.start)*i*p.step;
const routeKey='sandpatch.roadRuns.v1',routeKeyShape=/^\d+-[AB]-(?:[23]-)?[RLDS]$/;
function checkPlan(p){
 if(!p.road.trim())throw Error('Enter the road name.');
 if(!routeNames.includes(p.heading)||!['R','L'].includes(p.edge))throw Error('Select the first heading and path.');
 if(![p.start,p.end,p.step].every(Number.isSafeInteger)||p.step<=0)throw Error('Check chainages and spacing.');
 if((p.end-p.start)%p.step!==0)throw Error('End chainage must land on a test point. Adjust the end or the spacing.');
 if(p.sections!=null&&(!Array.isArray(p.sections)||p.sections.some(s=>!Number.isSafeInteger(s.first)||!Number.isSafeInteger(s.last)||s.first<0||s.first>s.last||![s.a,s.b].every(n=>Number.isInteger(n)&&n>0&&n<=3)||typeof s.sa!=='boolean'||typeof s.sb!=='boolean')))throw Error('Check lanes and shoulders.');
 if(p.start===p.end&&p.alternate)p.alternate=false;
 const low=Math.min(p.start,p.end),high=Math.max(p.start,p.end);
 for(const s of p.shoulders){
  if(![s.lo,s.hi].every(Number.isSafeInteger)||s.lo<low||s.hi>high||s.lo>s.hi||!['A','B','AB'].includes(s.side))throw Error('Keep the shoulder within the run.');
  if(Math.ceil((s.lo-low)/p.step)>Math.floor((s.hi-low)/p.step))throw Error('No test point falls in this shoulder section.')
 }
 if(p.skipped!==undefined&&(!p.skipped||typeof p.skipped!=='object'||Array.isArray(p.skipped)||Object.entries(p.skipped).some(([k,v])=>!routeKeyShape.test(k)||typeof v!=='string')))throw Error('Check skipped positions.');
 if(p.pick&&!routeKeyShape.test(p.pick))throw Error('Check the next position.');
 return p
}
function roadLayout(p,i){
 const ch=routeCh(p,i),rule=(p.sections||[]).findLast(s=>i>=s.first&&i<=s.last);
 if(rule)return rule;
 const side=d=>p.shoulders.some(s=>s.side.includes(d)&&s.lo<=ch&&ch<=s.hi);
 return {a:1,b:1,sa:side('A'),sb:side('B')}
}
function routeOrder(p,i){
 if(i<0||i>=routeStations(p))return [];
 const layout=roadLayout(p,i),edge=p.edge,inner=edge==='R'?'L':'R';
 const slots=[];
 for(const side of ['A','B']){
  const first=side==='A',n=first?layout.a:layout.b,arr=[];
  if(first?layout.sa:layout.sb)arr.push([side,'S',0]);
  for(let lane=1;lane<=n;lane++)
   for(const path of [edge,...(p.diff?['D']:[]),inner])arr.push([side,path,lane]);
  if(!first)arr.reverse();
  slots.push(...arr)
 }
 if(p.alternate&&i%2)slots.reverse();
 return slots.map(([side,path,lane],j)=>{
  const direction=side==='A'?p.heading:routeOpposite(p.heading);
  const label=lane&&(side==='A'?layout.a:layout.b)>1?'Lane '+lane+' · ':'';
  return {id:p.id,key:i+'-'+side+'-'+(lane>1?lane+'-':'')+path,station:i,chain:p.quick?'':routeMetres(routeCh(p,i)),direction,path,side,lane,
   position:direction+' · '+label+routePaths[path],number:j+1,total:slots.length,
   road:p.road,lot:p.lot,project:p.project}
 })
}
function walkRun(p,done){
 const n=routeStations(p);
 for(let i=0;i<n;i++){
  const group=routeOrder(p,i),slot=group.find(x=>!done.has(x.key));
  if(slot)return {slot,group}
 }
 return {slot:null,group:[]}
}
function routeMatches(r,s){
 return !!(s&&r.m.route?.id===s.id&&r.m.route.key===s.key&&r.m.position===s.position&&
  ['road','lot','project','direction','chain'].every(k=>r.fields[k]===s[k]))
}
// Records are replaced on edits. Late GPS updates leave the depth unchanged.
const runDepths=new WeakMap();
function routeCursor(p,rows){
 const done=new Set(p.archived||[]),hits=new Map();
 for(const r of rows){
  const s=r.m.route;
  if(!r.m.sample&&s?.id===p.id&&routeMatches(r,s)&&!done.has(s.key)){
   if(!runDepths.has(r))runDepths.set(r,values(r.m).depth);
   const depth=runDepths.get(r);
   if(depth){done.add(s.key);hits.set(s.key,depth)}
  }
 }
 const skipped=Object.fromEntries(Object.entries(p.skipped||{}).filter(([k])=>!done.has(k)));
 const closed=new Set([...done,...Object.keys(skipped)]);
 // A position the user tapped comes first, then the rest of that stop.
 if(p.pick){
  const group=routeOrder(p,+p.pick.split('-')[0]),at=group.findIndex(s=>s.key===p.pick);
  const slot=at<0?null:[...group.slice(at),...group.slice(0,at)].find(s=>!closed.has(s.key));
  if(slot)return {slot,group,done,hits,skipped}
 }
 return {...walkRun(p,closed),done,hits,skipped}
}
// Skips are exported so an untested position is never just missing.
function routeSkips(){
 const rows=[];
 for(const p of routeStore.plans){
  const done=routeCursor(p,records).done;
  for(const [key,reason] of Object.entries(p.skipped||{})){
   const s=done.has(key)?null:routeOrder(p,+key.split('-')[0]).find(x=>x.key===key);
   if(s)rows.push({road:s.road,project:s.project,lot:s.lot,direction:s.direction,position:s.position,chain:s.chain,stop_no:p.quick?s.station+1:'',reason})
  }
 }
 return rows
}
function stationText(s){return s.chain===''?'Stop '+(s.station+1):'CH '+s.chain+' m'}
function routeLine(s){return s?stationText(s)+' · '+s.position:'Run complete'}
function routeMap(group,cursor){
 if(!group.length)return '';
 const slot=cursor?.slot,done=cursor?.done;
 const rows=[];
 for(const s of group){
  const last=rows.at(-1);
  if(last&&last[0].side===s.side&&last[0].lane===s.lane)last.push(s);
  else rows.push([s])
 }
 const total=group.length;
 return '<div class="roadTrack"><div class="roadDrawing" style="min-width:'+total*44+'px">'+rows.map((row,i)=>{
  const s=row[0],sh=s.path==='S',same=!!i&&rows[i-1][0].side===s.side;
  const many=group.some(x=>x.side===s.side&&x.lane>1);
  const edge=sh||i&&rows[i-1][0].path==='S';
  return '<div class="drawLane '+(sh?'shoulderLane ':'')+(i?(same?(edge?'solidEdge':'dashedEdge'):'centreLine'):'')+'" style="flex:'+row.length+'"><strong>'+(sh?'SH':s.direction+(many?' · L'+s.lane:''))+'</strong><div>'+row.map(p=>{
   const saved=done?.has(p.key),here=slot?.key===p.key,out=!saved&&!here&&cursor?.skipped?.[p.key];
   return '<span data-key="'+p.key+'" aria-label="'+esc(p.number+' '+p.position+(saved?' complete':here?' next':out?' skipped':''))+'" class="'+(saved?'runDone':here?'runHere':out?'runSkip':'')+'"><b>'+(saved?'✓':out?'–':p.number)+'</b>'+(p.path==='S'?'SH':p.path==='D'?'Diff':p.path==='R'?'Right':'Left')+'</span>'
  }).join('')+'</div></div>'
 }).join('')+'</div></div>'
}
function centreFocus(id){
 const el=$(id).querySelector?.('.runHere');
 if(!el)return;
 const track=el.closest('.roadTrack');
 if(track.scrollWidth>track.clientWidth)track.scrollLeft+=el.getBoundingClientRect().left-track.getBoundingClientRect().left-track.clientWidth/2+el.offsetWidth/2
}
function stepNote(group,slot){
 if(!slot)return '';
 const i=group.findIndex(s=>s.key===slot.key);
 if(slot.path==='S')return i===0?'Start on the shoulder':slot.direction+' shoulder';
 if(i&&group[i-1].side!==slot.side)return 'Just across the centre line';
 if(i&&group[i-1].lane!==slot.lane&&group[i-1].lane)return 'Next lane · nearest wheel path';
 if(group[i+1]&&group[i+1].side!==slot.side)return 'Beside the centre line';
 return slot.path==='D'?'Between the wheel paths':i===0?'Start at the road edge':i===group.length-1?'Last path at this stop':'Continue across the road'
}
function canFinish(p,c){
 return !!(p&&!p.closed&&!p.shoulders.length&&c?.slot&&(c.done.size||Object.keys(c.skipped).length))
}
function stopFinished(p,c){return canFinish(p,c)&&c.slot.station>0&&!c.group.some(s=>c.done.has(s.key)||c.skipped[s.key])}
// The last stop with anything recorded, and what was never tested up to there.
function finishPlan(p,c){
 const last=Math.max(...[...c.done,...Object.keys(c.skipped)].map(k=>+k.split('-')[0])),missed=[];
 for(let i=0;i<=last;i++)for(const s of routeOrder(p,i))if(!c.done.has(s.key)&&!c.skipped[s.key])missed.push(s);
 const next=cp(p);
 next.end=p.start+(p.end>=p.start?1:-1)*last*p.step;next.closed=true;delete next.pick;
 next.skipped={...(p.skipped||{}),...Object.fromEntries(missed.map(s=>[s.key,'Not tested, run finished']))};
 return {next,last,missed}
}
function finishPass(){
 const p=routeActive(),c=routeProgress;
 if(!canFinish(p,c)||busy||dirty)return;
 const {next,last,missed}=finishPlan(p,c);
 confirmM('Finish this run?','Finish at '+stationText(routeOrder(p,last)[0])+' with '+c.done.size+' saved test'+(c.done.size===1?'':'s')+'.'+(missed.length?' '+missed.length+' position'+(missed.length===1?' was':'s were')+' not tested and will be listed that way in Excel.':''),'Finish run',()=>{
  try{routeUse(next)}catch(e){toast(e.message)}
 })
}

let routeStore={plans:[],active:''},routeRaw='',routeFailed=false,routeReady=false,routeProgress=null;
try{
 routeRaw=pref(routeKey);
 if(routeRaw){
  routeStore=JSON.parse(routeRaw);
  routeStore.plans.forEach(checkPlan);
  if(routeStore.active&&!routeStore.plans.some(p=>p.id===routeStore.active))throw Error()
 }
}catch{routeFailed=true;routeStore={plans:[],active:''}}
function routeActive(){return routeStore.plans.find(p=>p.id===routeStore.active)}
function routeWrite(store){
 if(routeFailed||pref(routeKey)!==routeRaw)throw Error('Run settings changed. Reopen SandPatch before continuing.');
 const json=JSON.stringify(store);persist(routeKey,json);
 if(pref(routeKey)!==json)throw Error('Could not save the run. Check device storage.');
 routeRaw=json;routeStore=store
}
function routeRefresh(){
 routeReady=true;
 const p=routeActive();
 routeProgress=p?routeCursor(p,records):null;
 routePaint()
}
function routePaint(){
 const p=routeActive(),next=routeProgress?.slot;
 $('routePanel').hidden=!p&&!routeFailed;
 $('routeSetup').textContent=p?'Manage run':routeStore.plans.length?'Road runs':'Set up road run';
 $('routeStrip').innerHTML=next?routeMap(routeProgress.group,routeProgress):'';
 $('routeLabel').textContent=routeFailed?'Run settings unreadable. Your saved tests are safe.':p?p.road+' · '+p.heading+' / '+routeOpposite(p.heading):'';
 $('routeNow').textContent=routeReady?(next?'Next · ':'')+routeLine(next):'Loading saved tests…';
 const out=p&&routeReady?Object.keys(routeProgress.skipped).length:0;
 $('routeCount').textContent=p&&routeReady?(next&&!p.quick?'Stop '+(next.station+1)+' of '+routeStations(p)+' · ':'')+routeProgress.done.size+' completed'+(out?' · '+out+' skipped':''):'';
 $('routeShoulder').hidden=$('routeMore').hidden=!next;
 $('runTurn').hidden=!stopFinished(p,routeProgress);
 $('runTurn').textContent='Finish run';
 if($('routeHint'))$('routeHint').textContent=next?stepNote(routeProgress.group,next)+' · '+next.number+' of '+next.total:'';
 if(next)centreFocus('routeStrip');
 $('routeShoulder').textContent='Lanes & shoulders';
 $('routeOptions').hidden=!p;
 if(m?.welcome){
  if(p){
   for(const k of ['road','project','lot'])$(k).value=p[k];
   $('chain').value=next?.chain||'';$('direction').value=next?.direction||'';
   m.position=next?.position||''
  }
  $('roadPanel').hidden=!!p
 }
 if(!m?.welcome)$('roadPanel').hidden=false;
 const locked=!!m?.route;
 for(const k of ['road','project','lot','chain','direction'])$(k).readOnly=locked;
 $('layout').hidden=locked;
 if(routeFailed)$('routeSetup').textContent='Repair run settings';
 $('begin').disabled=routeFailed||!!p&&!next;
 if(p&&next)$('begin').setAttribute('aria-label','Photo and ruler, '+routeLine(next));
 else $('begin').setAttribute('aria-label','Photo and ruler')
}
function routeCanStart(){
 if(routeFailed||pref(routeKey)!==routeRaw){toast('Run changed. Reopen the app to continue.');return false}
 if(!routeActive())return true;
 if(!routeReady){toast('Wait for your saved records to load.');return false}
 if(!routeProgress?.slot){routeMenu();return false}
 return true
}
function routeAttach(state,slot){
 if(!slot)return;
 state.route=cp(slot);state.position=slot.position;
 for(const k of ['road','project','lot','chain','direction'])$(k).value=slot[k];
 $('offset').value=''
}
function routeReview(){
 const s=m.route;
 $('profile').innerHTML='<div class="runRead"><strong>'+esc(routeLine(s))+'</strong><br>Planned position · '+s.number+' of '+s.total+'</div>';
 $('roadstatus').textContent=s.chain===''?'Numbered stop · Chainage left blank.':'Planned chainage · GPS recorded separately.';
 $('progress').textContent=s.direction;
 $('nextStation').innerHTML=recordId?'<button class="btn full" id="wrongSpot">Wrong spot? Move this test</button>':'';
 if(recordId&&$('wrongSpot'))on('wrongSpot',routeMoveMenu);
 $('station').textContent='Planned cross-section';
 $('job').lastChild.textContent=s.road+' · '+routeLine(s);
 $('layout').hidden=true
}
function routeSaved(row){
 const s=row.m.route;if(!s||routeActive()?.id!==s.id)return false;
 const next=routeProgress.slot,v=values(row.m),change=next&&next.direction!==s.direction;
 const p=routeActive(),boundary=stopFinished(p,routeProgress);
 const label=next?(next.station!==s.station?'Next stop · ':change?'Change to ':'Next · ')+next.position+(next.chain===''?'':' · CH '+next.chain):'Run complete';
 displayOutcome('passed','Saved on device',format(v.depth,2)+' mm · '+routeLine(s),label,()=>next?openScanner():homeScreen());
 $('outTurn').hidden=!boundary;
 if(boundary){
  $('outTurn').textContent='Finish run';
  $('outTurn').onclick=()=>{outcome.close();finishPass()}
 }
 if($('outLayout')){
  $('outLayout').hidden=true;
  $('outMore').hidden=!next;
  $('outMore').onclick=()=>{outcome.close();routeSheet()}
 }
 if($('outStep')){
  $('outStep').hidden=!next;
  if(next)$('outStep').textContent=next.station!==s.station?'Stop complete · Move to '+stationText(next):stepNote(routeProgress.group,next)
 }
 gpsLabel(row.m);return true
}
function routeArchive(rows){
 const ids=new Map();
 for(const r of rows){
  const s=r.m.route;
  if(s&&routeMatches(r,s)&&values(r.m).depth){
   if(!ids.has(s.id))ids.set(s.id,[]);
   ids.get(s.id).push(s.key)
  }
 }
 if(!ids.size)return;
 const store=cp(routeStore);
 for(const p of store.plans)if(ids.has(p.id))p.archived=[...new Set([...(p.archived||[]),...ids.get(p.id)])];
 routeWrite(store)
}

function routeImports(plans){
 if(!Array.isArray(plans))throw Error();
 const ids=new Set(routeStore.plans.map(p=>p.id));
 const fresh=[];
 for(const p of plans){
  if(typeof p.id!=='string'||!/^[A-F0-9-]{36}$/.test(p.id)||!['road','lot','project'].every(k=>typeof p[k]==='string')||
    typeof p.alternate!=='boolean'||typeof p.diff!=='boolean'||!Array.isArray(p.shoulders)||
    (p.archived!==undefined&&(!Array.isArray(p.archived)||p.archived.some(k=>typeof k!=='string'||!routeKeyShape.test(k)))))throw Error();
  checkPlan(p);
  if(!ids.has(p.id)){fresh.push(p);ids.add(p.id)}
 }
 return fresh
}
function routeError(e){$('runError').textContent=e.message;$('runError').scrollIntoView?.({block:'nearest'})}
function routeUse(plan){
 const store=cp(routeStore);
 if(plan){
  store.plans=store.plans.filter(x=>x.id!==plan.id);
  store.plans.unshift(plan)
 }
 store.active=plan?.id||'';
 routeWrite(store);closeM();persist(placeKey,'');
 if(!plan){
  for(const k of ['road','chain','direction','lot','project'])$(k).value=''
 }
 routeRefresh();homeScreen();window.scrollTo(0,0)
}
function runSummary(p){
 return esc(p.road)+' · '+p.heading+' / '+routeOpposite(p.heading)+(p.quick?' · Numbered stops':' · CH '+routeMetres(p.start)+' to '+routeMetres(p.end))+(p.lot?' · '+esc(p.lot):'')
}
// Change the active run without leaving the field screen.
function routeEdit(change){
 const store=cp(routeStore),p=store.plans.find(x=>x.id===store.active);
 change(p);checkPlan(p);routeWrite(store);
 if(m&&!m.sample&&dirty&&!values(m).depth){dirty=false;draftClear()}
 routeRefresh()
}
function routePickSpot(key){
 if(routeProgress.done.has(key)){toast('Already saved. To change it, open the test in Register.');return false}
 routeEdit(p=>{p.pick=key;if(p.skipped)delete p.skipped[key]});return true
}
function routeSheet(at){
 if(busy)return;
 if(dirty&&!m.sample&&values(m).depth)return toast('Save this test or return home first.');
 const p=routeActive(),c=routeProgress;if(!p||!c?.slot)return routeMenu();
 const station=clamp(at??c.slot.station,0,routeStations(p)-1),group=routeOrder(p,station),failed=!!(m&&!m.sample&&dirty);
 modal('Change next spot','<div class="runBox" id="spotSheet">'+(failed?'<p>The failed photo will not be kept.</p>':'')+
 '<div class="row stopRow"><button class="btn" id="stopBack" '+(station?'':'disabled')+' aria-label="Previous stop">‹</button><b>'+stationText(group[0])+'</b><button class="btn" id="stopOn" '+(station<routeStations(p)-1?'':'disabled')+' aria-label="Next stop">›</button></div>'+
 '<p>Tap the spot to test next.</p>'+routeMap(group,c)+
 '<h3>Can\'t test '+esc(routeLine(c.slot))+'?</h3><div class="skipGrid">'+['Parked vehicle','Wet','Traffic','Other'].map(t=>'<button class="btn" data-skip="'+t+'">'+t+'</button>').join('')+'</div>'+
 '<div class="runExtras"><button class="btn full" id="sheetLanes">Lanes &amp; shoulders</button>'+(canFinish(p,c)?'<button class="btn full" id="sheetFinish">Finish run</button>':'')+(!failed&&recordId&&m.route?'<button class="btn full" id="sheetMove">Last photo was the wrong spot</button>':'')+'</div><p id="runError" role="alert"></p></div>');
 const act=fn=>{try{if(fn()===false)return;closeM();homeScreen();toast('Next: '+routeLine(routeProgress.slot))}catch(e){routeError(e)}};
 on('stopBack',()=>routeSheet(station-1));on('stopOn',()=>routeSheet(station+1));
 $('spotSheet').querySelectorAll('[data-key]').forEach(b=>b.onclick=()=>act(()=>routePickSpot(b.dataset.key)));
 $('spotSheet').querySelectorAll('[data-skip]').forEach(b=>b.onclick=()=>act(()=>routeEdit(x=>{(x.skipped??={})[c.slot.key]=b.dataset.skip})));
 on('sheetLanes',()=>{if(failed){dirty=false;draftClear()}routeShoulders()});
 if($('sheetFinish'))on('sheetFinish',()=>{if(failed){dirty=false;draftClear()}finishPass()});
 if($('sheetMove'))on('sheetMove',()=>routeMoveMenu())
}
// Correct a test saved against the wrong position. The photo, readings and GPS
// stay as they are. A position that already has a test swaps with it.
function relabelled(r,slot){
 const was=r.m.route,note='Moved from '+routeLine(was)+'.';
 const place=state=>({...state,route:cp(slot),position:slot.position});
 return {...r,time:Date.now(),m:place(r.m),original:r.original?place(r.original):r.original,
  fields:{...r.fields,...Object.fromEntries(['road','project','lot','chain','direction'].map(k=>[k,slot[k]])),notes:[r.fields.notes,note].filter(Boolean).join(' ')}}
}
async function routeMove(row,slot){
 const other=records.find(r=>r.id!==row.id&&!r.m.sample&&r.m.route?.id===slot.id&&r.m.route.key===slot.key&&routeMatches(r,r.m.route)&&values(r.m).depth);
 const changed=[relabelled(row,slot),...(other?[relabelled(other,row.m.route)]:[])];
 const tx=await storeTx('tests','readwrite');
 await new Promise((ok,bad)=>{for(const r of changed)tx.objectStore('tests').put(r);tx.oncomplete=ok;tx.onabort=tx.onerror=()=>bad(tx.error)});
 await refreshBook();
 return !!other
}
function routeMoveMenu(at){
 const row=records.find(r=>r.id===recordId),p=row?.m.route&&routeStore.plans.find(x=>x.id===row.m.route.id);
 if(!p)return toast('Open a saved test from a road run first.');
 if(dirty)return toast('Save your changes first.');
 const c=routeCursor(p,records),station=clamp(typeof at==='number'?at:row.m.route.station,0,routeStations(p)-1),group=routeOrder(p,station);
 modal('Move this test','<div class="runBox" id="moveSheet"><p>Saved as <b>'+esc(routeLine(row.m.route))+'</b>. Tap where it was really taken.</p><div class="row stopRow"><button class="btn" id="moveBack" '+(station?'':'disabled')+' aria-label="Previous stop">‹</button><b>'+stationText(group[0])+'</b><button class="btn" id="moveOn" '+(station<routeStations(p)-1?'':'disabled')+' aria-label="Next stop">›</button></div>'+routeMap(group,{done:c.done,skipped:c.skipped,slot:row.m.route})+'<p id="runError" role="alert"></p></div>');
 on('moveBack',()=>routeMoveMenu(station-1));on('moveOn',()=>routeMoveMenu(station+1));
 $('moveSheet').querySelectorAll('[data-key]').forEach(b=>b.onclick=()=>{
  const slot=group.find(s=>s.key===b.dataset.key);if(slot.key===row.m.route.key)return;
  if((p.archived||[]).includes(slot.key))return routeError(Error('That test was exported and removed from this phone, so it cannot be swapped.'));
  const taken=c.done.has(slot.key);
  confirmM(taken?'Swap these two tests?':'Move this test?',routeLine(row.m.route)+(taken?' and ':' to ')+routeLine(slot)+(taken?' will change places.':'.'),taken?'Swap':'Move',async()=>{
   try{await routeMove(row,slot);homeScreen();toast((taken?'Tests swapped. ':'Test moved. ')+(routeProgress?.slot?'Next: '+routeLine(routeProgress.slot):''))}
   catch{toast('Could not move the test. Nothing was changed.')}
  })
 })
}
function routeRepair(){
 confirmM('Repair run settings?','Saved tests, photos and readings stay on this phone. Only the unfinished run list is cleared, so set the run up again.','Repair',()=>{
  persist(routeKey+'.damaged',pref(routeKey));persist(routeKey,'');
  routeRaw=pref(routeKey);routeFailed=false;routeStore={plans:[],active:''};routeRefresh();homeScreen()
 })
}
function routeMenu(){
 if(routeFailed)return routeRepair();
 if(busy||!routeReady)return toast('Wait for saved readings to load.');
 if(dirty&&!m.sample)return toast('Save this test or return home first.');
 if(!routeStore.plans.length)return routeForm();
 const p=routeActive();
 modal('Road runs','<div class="runBox">'+(p?'<p><b>'+runSummary(p)+'</b><br>'+esc(routeLine(routeProgress.slot))+' · '+routeProgress.done.size+' completed</p><button id="runContinue" class="btn primary full">Back to field</button>'+(routeProgress.slot?'<button class="btn full" id="runSides">Lanes &amp; shoulders</button>':'')+(routeProgress.slot?'':'<button class="btn full" id="runSend">Export job</button><button class="btn full" id="runBackup">Back up</button>')+'<button class="btn full" id="runOff">'+(routeProgress.slot?'Pause run':'Close this run')+'</button>':'')+
 '<button class="btn dark full" id="runNew">Set up a new run</button>'+
 routeStore.plans.map((r,i)=>r.id===p?.id?'':'<button class="btn full runOld" id="runOld'+i+'">Resume '+runSummary(r)+'</button>').join('')+'<p id="runError" role="alert"></p></div>');
 if(p){
  on('runContinue',()=>{closeM();homeScreen();routePaint()});if($('runSides'))on('runSides',routeShoulders);
  if($('runSend')){on('runSend',exportJob);on('runBackup',storageMenu)}
  on('runOff',()=>{try{routeUse(null)}catch(e){routeError(e)}})
 }
 on('runNew',routeForm);
 routeStore.plans.forEach((r,i)=>{if(r.id!==p?.id)on('runOld'+i,()=>{try{routeUse(r)}catch(e){routeError(e)}})})
}
function roadFields(layout){
 return '<div class="roadFields">'+['a','b'].map(k=>'<div><b id="side'+k+'"></b><select id="lanes'+k+'">'+[1,2,3].map(n=>'<option value="'+n+'"'+(layout[k]===n?' selected':'')+'>'+n+' lane'+(n===1?'':'s')+'</option>').join('')+'</select><label><input type="checkbox" id="sh'+k+'" '+(layout['s'+k]?'checked':'')+'> Shoulder</label></div>').join('')+'</div>'
}
function roadValues(heading){
 for(const k of ['a','b']){
  const d=!heading?(k==='a'?'Your side':'Other side'):k==='a'?heading:routeOpposite(heading);
  $('side'+k).textContent=d;
  $('lanes'+k).setAttribute('aria-label',d+' lanes');
  $('sh'+k).setAttribute('aria-label',d+' shoulder')
 }
 return {a:+$('lanesa').value,b:+$('lanesb').value,sa:$('sha').checked,sb:$('shb').checked}
}
function runFieldError(id,message){
 const el=$(id);el.setAttribute('aria-invalid','true');
 const hint=document.createElement('span');hint.className='fieldWarn';hint.textContent=message;
 el.after(hint);el.focus({preventScroll:true});el.scrollIntoView({block:'center'});
 throw Error(message)
}
function resetWarnings(){
 $('body').querySelectorAll('.fieldWarn').forEach(e=>e.remove());
 $('body').querySelectorAll('[aria-invalid]').forEach(e=>e.removeAttribute('aria-invalid'));
 $('runError').textContent=''
}
function runMetres(id,prompt){
 const v=$(id).value.trim();
 if(!v)runFieldError(id,prompt);
 if(!Number.isSafeInteger(routeMM(v))||Math.abs(+v*1000-routeMM(v))>0.00001)runFieldError(id,'Use metres with up to 3 decimal places.');
 return routeMM(v)
}
function routeForm(){
 const previous=routeActive();
 modal('Set up road run','<div id="simpleRun" class="runBox">'+
 '<div class="runGrid"><label>Road name<input id="runRoad" placeholder="Enter road name" autocomplete="off"></label><label>Tester<input id="runTester" placeholder="Your name" autocomplete="name"></label></div>'+
 '<h3 class="layoutTitle">Lanes &amp; shoulders</h3>'+
 roadFields({a:1,b:1})+
 '<label class="incDiff"><input type="checkbox" id="runDiff" checked> Include Diff between wheel paths</label>'+
 '<h3 class="layoutTitle" id="headingTitle">Which way does your lane run?</h3><div id="runHeading" class="headingPick" role="group" aria-labelledby="headingTitle" tabindex="-1">'+routeNames.map(d=>'<button type="button" data-heading="'+d+'" aria-label="'+headingWords[d]+'" aria-pressed="false">'+d+'</button>').join('')+'</div>'+
 '<div id="runPreview"></div><p id="runHint"></p><label class="incDiff"><input type="checkbox" id="planned"> Use chainage and spacing</label><div id="plannedFields" hidden>'+
 '<div class="runGrid"><label>Start CH (m)<input type="number" step="any" id="runStart"></label><label>End CH (m)<input type="number" step="any" id="runEnd"></label></div>'+
 '<label>Distance between stops (m)<input type="number" step="any" id="runGap" placeholder="Spacing in metres"></label></div>'+
 '<p id="quickNote">Stops are numbered. Chainage stays blank.</p>'+
 '<details><summary>Project and lot</summary><div class="runGrid"><label>Project<input id="runProject"></label><label>Lot<input id="runLot"></label></div></details>'+
 '<p id="runError" role="alert"></p><div class="runBar"><button class="btn primary full" id="runStartBtn">Start run</button></div></div>');
 for(const name of ['Road','Project','Lot'])$('run'+name).value=$(name.toLowerCase()).value;
 $('runTester').value=pref('tester');
 $('runStart').value=$('chain').value;
 if(previous)$('runDiff').checked=previous.diff;
 // Never guess the direction. It is saved with every test on the run.
 let heading='';
 $('runHeading').querySelectorAll('button').forEach(b=>b.onclick=()=>{
  heading=b.dataset.heading;
  $('runHeading').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));show()
 });
 // Driving on the left, the left wheel path is beside the road edge in both
 // directions. Each stop runs from the outermost spot across to the other side.
 function read(){
  return {road:$('runRoad').value.trim(),lot:$('runLot').value.trim(),project:$('runProject').value.trim(),heading,edge:'L',diff:$('runDiff').checked,alternate:false,shoulders:[],sections:[{...roadValues(heading),first:0,last:Number.MAX_SAFE_INTEGER}],start:0,end:999999,step:1,quick:!$('planned').checked}
 }
 function show(){
  resetWarnings();
  const p=read(),a=p.heading,b=a&&routeOpposite(a);
  const group=routeOrder(p,0).map(s=>{
   const name=s.side==='A'?'Your side':'Other side';
   return a?s:{...s,direction:name,position:s.position.replace(s.direction,name)}
  }),cross=group.find(x=>x.side==='B').number;
  $('runHint').textContent='Start on the '+(a?a+' ':'')+(group[0].path==='S'?'shoulder':'left wheel path')+', the outermost spot. Photos '+(cross-1)+' and '+cross+' sit either side of the centre line.'+(b?' Finish '+b+'.':'');
  $('plannedFields').hidden=p.quick;
  $('runPreview').innerHTML=routeMap(group,{slot:group[0]});
  $('quickNote').hidden=!p.quick;
  $('runStartBtn').textContent=a?'Start run · '+a+' first':'Choose the direction to start'
 }
 $('simpleRun').oninput=show;show();
 on('runStartBtn',()=>{
  resetWarnings();
  try{
   const p=read();
   if(!p.road)runFieldError('runRoad','Enter the road name.');
   if(!p.heading)runFieldError('runHeading','Choose the way your lane runs, facing the way the traffic goes.');
   if(!p.quick){
    p.start=runMetres('runStart','Enter the starting chainage.');
    p.end=runMetres('runEnd','Enter the last test chainage.');
    p.step=p.start===p.end&&$('runGap').value===''?1:runMetres('runGap','Enter the distance between stops.');
    if(p.step<=0)runFieldError('runGap','Spacing must be greater than zero.');
    if((p.end-p.start)%p.step)runFieldError('runEnd','Last test at this spacing is CH '+routeMetres(routeCh(p,routeStations(p)-1))+' m. Adjust the end or spacing.')
   }
   checkPlan(p);
   const same=routeStore.plans.find(r=>!r.closed&&['road','project','lot','start','end','step','heading','edge','diff','alternate','quick'].every(k=>p[k]===r[k])&&JSON.stringify(p.sections[0])===JSON.stringify(r.sections?.[0]));
   if(same&&routeCursor(same,records).slot){
    confirmM('This run already exists',runSummary(same)+'. Resume at the next unfinished photo, or cancel and use a different lot.','Resume',()=>{try{routeUse(same)}catch(e){toast(e.message)}});return
   }
   persist('tester',$('runTester').value.trim());$('tester').value=pref('tester');initials();
   routeUse({...p,id:crypto.randomUUID().toUpperCase()})
  }catch(e){if(!$('body').querySelector('.fieldWarn'))routeError(e)}
 })
 $('modal').scrollTop=0
}
function checkLayoutEdit(p,next,done,first,last){
 for(const key of done){
  const idx=+key.split('-')[0];if(idx<first||idx>last)continue;
  const before=routeOrder(p,idx).find(slot=>slot.key===key),after=routeOrder(next,idx).find(slot=>slot.key===key);
  if(!after||before?.position!==after.position||before?.number!==after.number)
   throw Error('This would move a saved patch. Choose a range starting at the next stop.')
 }
}
function routeShoulders(){
 if(dirty&&!m.sample)return toast('Save this test or return home first.');
 const p=routeActive(),s=routeProgress?.slot;
 if(!p||!s)return;
 const start=s.station,quick=p.quick,layout=roadLayout(p,start);
 const val=quick?start+1:s.chain;
 modal('Lanes & shoulders','<div class="runBox" id="adjustLayout"><p>'+esc(p.road)+' · '+stationText(s)+'</p>'+roadFields(layout)+
 '<label>Apply changes to<select id="area"><option value="here">This stop only</option><option value="rest">From here on</option><option value="range">A range of '+(quick?'stops':'chainages')+'</option></select></label>'+
 '<div class="runGrid" id="areaRange" hidden>'+['From','To'].map(k=>'<label>'+k+(quick?' stop':' CH (m)')+'<input type="number" step="any" value="'+val+'" id="range'+k+'"></label>').join('')+'</div>'+
 '<div id="areaPreview"></div><p id="crossHint"></p><p id="runError" role="alert"></p><button id="areaSave" class="btn primary full">Apply layout</button></div>');
 function preview(){
  resetWarnings();$('areaRange').hidden=$('area').value!=='range';
  const from=$('area').value==='range'?$('rangeFrom').value:'';
  const offset=quick?Number(from)-1:(routeMM(from)-p.start)*(p.end>=p.start?1:-1)/p.step;
  const at=from!==''&&offset>=start&&offset<routeStations(p)?Math.floor(offset):start;
  const rule={...roadValues(p.heading),first:at,last:at};
  const demo={...p,sections:[rule]};
  const group=routeOrder(demo,at);
  const crossing=group.findIndex(x=>x.side!==group[0].side);
  $('crossHint').textContent=group.length+' photos · '+crossing+' and '+(crossing+1)+' beside the centre line.';
  $('areaPreview').innerHTML=routeMap(group,{done:routeProgress.done,slot:group.find(x=>!routeProgress.done.has(x.key))});centreFocus('areaPreview')
 }
 $('adjustLayout').oninput=preview;preview();
 on('areaSave',()=>{
  resetWarnings();
  try{
   let first=start,last=start;
   if($('area').value==='rest'){last=routeStations(p)-1}
   if($('area').value==='range'){
    const nums=['rangeFrom','rangeTo'].map(id=>{
     const mm=runMetres(id,quick?'Enter a stop number.':'Enter chainage in metres.');
     if(quick&&mm%1000)runFieldError(id,'Use a whole stop number.');
     const v=quick?mm/1000-1:(mm-p.start)*(p.end>=p.start?1:-1)/p.step;
     if(v<0||v>routeStations(p)-1)runFieldError(id,'Outside this run.');
     return v
    });
    first=Math.ceil(Math.min(...nums));last=Math.floor(Math.max(...nums));
    if(first>last)throw Error('No stops in this range.')
   }
   if(first<start)throw Error('Choose this stop or an upcoming stop.');
   const next=cp(p),rule={first,last,...roadValues(p.heading)};
   (next.sections??=[]).push(rule);checkPlan(next);
   checkLayoutEdit(p,next,routeProgress.done,first,last);
   routeUse(next)
  }catch(e){if(!$('body').querySelector('.fieldWarn'))routeError(e)}
 })
}
on('routeMore',()=>routeSheet());
$('routeStrip').onclick=e=>{const key=e.target.closest?.('[data-key]')?.dataset.key;if(!key||busy||dirty&&!m.sample)return;try{if(key!==routeProgress.slot?.key&&routePickSpot(key))toast('Next: '+routeLine(routeProgress.slot))}catch(x){toast(x.message)}};
on('routeSetup',routeMenu);on('routeOptions',routeMenu);on('routeShoulder',routeShoulders);on('runTurn',finishPass);
routePaint();
