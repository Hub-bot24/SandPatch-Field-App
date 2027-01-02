'use strict';
// A cross-section is walked in one continuous line. Labels reverse at the
// centre because each set of wheel paths is named in its own heading.
const routeNames=['N','NE','E','SE','S','SW','W','NW'];
const headingWords={N:'North',NE:'North-east',E:'East',SE:'South-east',S:'South',SW:'South-west',W:'West',NW:'North-west'};
const routePaths={R:'Right WP',L:'Left WP',D:'Diff',S:'Shoulder',C:'Centre line'};
const routeKeys={R:'RWP',L:'LWP',D:'Diff',S:'SH',C:'CL'};
const routeOpposite=d=>routeNames[(routeNames.indexOf(d)+4)%8];
const routeMM=x=>Math.round(Number(x)*1000);
const routeMetres=n=>String(n/1000);
// Austroads Part 4K, 6.2.2: a stop at least every 400 to 500 m, extra ones where
// the texture visibly changes, and at least two on a short job.
const routeGapMax=500000;
// An uneven last gap still gets a stop at the end of the run.
const routeStations=p=>1+Math.ceil(Math.abs(p.end-p.start)/p.step);
// Extra stops are numbered from here, so adding one never renumbers saved tests.
const extraBase=1e9;
const extraStop=(p,i)=>i>=extraBase?p.extra?.[i-extraBase]:undefined;
const routeCh=(p,i)=>extraStop(p,i)?.ch??p.start+Math.sign(p.end-p.start)*Math.min(i*p.step,Math.abs(p.end-p.start));
const routeCount=p=>routeStations(p)+(p.extra?.length||0);
// Stops in the order they are reached. A stop's place and its number are the
// same until an extra stop is added.
function routeSeq(p){
 const from=i=>Math.abs(routeCh(p,i)-p.start);
 return [...Array(routeStations(p)).keys(),...p.extra.map((_,j)=>extraBase+j)].sort((a,b)=>from(a)-from(b))
}
const routeAt=(p,place)=>p.extra?.length?routeSeq(p)[place]:place;
const routePlace=(p,i)=>p.extra?.length?routeSeq(p).indexOf(i):i;
const routeKey='sandpatch.roadRuns.v1',routeKeyShape=/^\d+-[ABM]-(?:[23]-)?[RLDSC]$/;
const layoutValid=s=>[s.a,s.b].every(n=>Number.isInteger(n)&&n>0&&n<=3)&&typeof s.sa==='boolean'&&typeof s.sb==='boolean'&&['undefined','boolean'].includes(typeof s.mid);
const layoutSame=(x,y)=>!!x&&!!y&&['a','b','sa','sb'].every(k=>x[k]===y[k])&&!x.mid===!y.mid;
function checkPlan(p){
 if(!p.road.trim())throw Error('Enter the road name.');
 if(!routeNames.includes(p.heading)||!['R','L'].includes(p.edge))throw Error('Select the first heading and path.');
 if(![p.start,p.end,p.step].every(Number.isSafeInteger)||p.step<=0)throw Error('Check chainages and spacing.');
 if(p.sections!=null&&(!Array.isArray(p.sections)||p.sections.some(s=>!Number.isSafeInteger(s.first)||!Number.isSafeInteger(s.last)||s.first<0||s.first>s.last||!layoutValid(s))))throw Error('Check lanes and shoulders.');
 if(p.centre!==undefined&&typeof p.centre!=='boolean')throw Error('Check the centre line setting.');
 if(p.start===p.end&&p.alternate)p.alternate=false;
 const low=Math.min(p.start,p.end),high=Math.max(p.start,p.end);
 if(p.extra!==undefined&&(!Array.isArray(p.extra)||p.quick&&p.extra.length||p.extra.some(x=>!x||!Number.isSafeInteger(x.ch)||!p.closed&&(x.ch<=low||x.ch>=high)||!layoutValid(x))||new Set(p.extra.map(x=>x.ch)).size!==p.extra.length))throw Error('Check the extra stops.');
 for(const s of p.shoulders){
  if(![s.lo,s.hi].every(Number.isSafeInteger)||s.lo<low||s.hi>high||s.lo>s.hi||!['A','B','AB'].includes(s.side))throw Error('Keep the shoulder within the run.');
  if(Math.ceil((s.lo-low)/p.step)>Math.floor((s.hi-low)/p.step))throw Error('No test point falls in this shoulder section.')
 }
 if(p.skipped!==undefined&&(!p.skipped||typeof p.skipped!=='object'||Array.isArray(p.skipped)||Object.entries(p.skipped).some(([k,v])=>!routeKeyShape.test(k)||typeof v!=='string')))throw Error('Check skipped positions.');
 if(p.km!==undefined&&(!p.km||![1,-1].includes(p.km.dir)||!p.km.marks||Object.values(p.km.marks).some(v=>!Number.isFinite(v))||p.km.turns!==undefined&&(!p.km.turns||Object.values(p.km.turns).some(v=>v!==1&&v!==-1))||p.km.ways!==undefined&&(!p.km.ways||Object.values(p.km.ways).some(v=>v!==1&&v!==-1))))throw Error('Check the known chainage.');
 if(p.pick&&!routeKeyShape.test(p.pick))throw Error('Check the next position.');
 return p
}
function roadLayout(p,i){
 const extra=extraStop(p,i);
 if(extra)return extra;
 const ch=routeCh(p,i),rule=(p.sections||[]).findLast(s=>i>=s.first&&i<=s.last);
 if(rule)return rule;
 const side=d=>p.shoulders.some(s=>s.side.includes(d)&&s.lo<=ch&&ch<=s.hi);
 return {a:1,b:1,sa:side('A'),sb:side('B')}
}
function routeOrder(p,i){
 if(i<0||i>=routeStations(p)&&!extraStop(p,i))return [];
 const layout=roadLayout(p,i),edge=p.edge,inner=edge==='R'?'L':'R';
 const slots=[];
 for(const side of ['A','B']){
  const first=side==='A',n=first?layout.a:layout.b,arr=[];
  if(first?layout.sa:layout.sb)arr.push([side,'S',0]);
  for(let lane=1;lane<=n;lane++)
   for(const path of [edge,...(p.diff?['D']:[]),inner])arr.push([side,path,lane]);
  if(!first)arr.reverse();
  else if(p.centre)arr.push([side,'C',0]);
  slots.push(...arr);
  // A centre lane belongs to neither direction. It is walked on the way across,
  // with left and right named facing the first heading.
  if(first&&layout.mid)for(const path of [edge,...(p.diff?['D']:[]),inner])slots.push(['M',path,1])
 }
 if(p.alternate&&i%2)slots.reverse();
 return slots.map(([side,path,lane],j)=>{
  const direction=side==='B'?routeOpposite(p.heading):p.heading;
  const label=lane&&side!=='M'&&(side==='A'?layout.a:layout.b)>1?'Lane '+lane+' · ':'';
  return {id:p.id,key:i+'-'+side+'-'+(lane>1?lane+'-':'')+path,station:i,chain:p.quick?'':routeMetres(routeCh(p,i)),direction,path,side,lane,
   position:(side==='M'?'Centre lane':direction)+' · '+label+routePaths[path],number:j+1,total:slots.length,
   road:p.road,lot:p.lot,project:p.project}
 })
}
function walkRun(p,done){
 const n=routeCount(p),seq=p.extra?.length?routeSeq(p):null;
 for(let j=0;j<n;j++){
  const i=seq?seq[j]:j;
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
  const {done,slot,group}=routeCursor(p,records);
  // A form filled half way through a run must not look like the whole run. A run
  // of numbered stops has no known end, so there only the stop can be unfinished.
  if(slot&&!p.closed&&done.size){
   const here=group.filter(s=>done.has(s.key)).length;let all=0;
   if(!p.quick)for(let i=0;i<routeCount(p);i++)all+=routeOrder(p,routeAt(p,i)).length;
   if(!p.quick||here)rows.push({road:slot.road,project:slot.project,lot:slot.lot,direction:wayShown(slot),position:placeShown(slot),chain:slotChain(slot),stop_no:p.quick?slot.station+1:'',open:true,
    reason:p.quick?'Stop not finished, '+here+' of '+group.length+' spots tested so far':'Run not finished, '+done.size+' of '+all+' spots tested so far'})
  }
  // A test deleted or moved after the run was finished leaves its spot untested.
  const gone={};
  if(p.closed&&done.size)for(let i=0;i<routeCount(p);i++)for(const s of routeOrder(p,routeAt(p,i)))if(!done.has(s.key))gone[s.key]='Not tested';
  for(const [key,reason] of Object.entries({...gone,...p.skipped})){
   const s=done.has(key)?null:routeOrder(p,+key.split('-')[0]).find(x=>x.key===key);
   if(s)rows.push({road:s.road,project:s.project,lot:s.lot,direction:wayShown(s),position:placeShown(s),chain:slotChain(s),stop_no:p.quick?s.station+1:'',reason})
  }
 }
 return rows
}
// Two fixes can never be further apart than the road between them. So a fix that
// is, compared with the stops around it, means the wrong stop or chainage. One
// wrong test must not put the question on its neighbours too, so the closest
// four stops decide together. The first test of a run is held against earlier
// runs on the same road that day.
const groundGap=(a,b)=>{const rad=Math.PI/180;return 6371000*Math.hypot((b.lon-a.lon)*rad*Math.cos((a.lat+b.lat)/2*rad),(b.lat-a.lat)*rad)};
function routeFar(state,rows){
 const s=state?.route,a=state?.gps;if(!s||!a||a.shared||!(a.acc<=100))return '';
 const stops=new Map(),here=s.chain===''?'Stop '+(s.station+1):'CH '+s.chain;let still=null;
 for(const r of rows){
  const o=r.m.route,b=r.m.gps,own=o?.id===s.id;
  if(r.m===state||r.m.sample||!o||!b||b.shared||!(b.acc<=100)||own&&o.key===s.key)continue;
  if(!own&&(['road','project','lot'].some(k=>o[k]!==s[k])||!(Math.abs(Date.parse(b.at)-Date.parse(a.at))<432e5)))continue;
  // Numbered stops have no distance between them. Only one stop can be checked.
  const same=own&&o.station===s.station;
  if(own&&!same&&s.chain===''&&a.acc<=20&&b.acc<=20&&Date.parse(b.at)<Date.parse(a.at)&&groundGap(a,b)<=15)still={metres:0,o};
  if(!same&&(s.chain===''||o.chain===''))continue;
  const road=same?0:Math.abs(o.chain-s.chain),metres=groundGap(a,b),over=metres-road-a.acc-b.acc,id=same?'here':String(o.chain);
  // The other way round: the chainage moved on and the phone did not. The later
  // of the two is asked about.
  if(own&&road>=100&&metres<=Math.min(30,.2*road)&&a.acc<=20&&b.acc<=20&&Date.parse(b.at)<Date.parse(a.at)&&(!still||metres<still.metres))still={metres,o};
  if(!stops.has(id))stops.set(id,{road,all:0,far:0,worst:null});
  const stop=stops.get(id);stop.all++;
  if(over>(s.chain===''?40:Math.max(200,.2*road))){stop.far++;if(!stop.worst||over>stop.worst.over)stop.worst={over,metres,same,o}}
 }
 const near=[...stops.values()].sort((x,y)=>x.road-y.road).slice(0,4),far=near.filter(x=>s.chain===''?x.far&&2*x.far>=x.all:2*x.far>x.all);
 if(!far.length||far.length<Math.max(Math.min(2,near.length),near.length/2))return still&&s.chain===''?'Check the stop: this photo was taken at the same place as Stop '+(still.o.station+1)+', but is saved as Stop '+(s.station+1)+'.':still?'Check the chainage: this photo was taken at the same place as the test at CH '+still.o.chain+', but is saved as CH '+s.chain+'.':'';
 const {metres,same,o}=far.map(x=>x.worst).reduce((x,y)=>y.over>x.over?y:x),away=metres>=1000?format(metres/1000,1)+' km':Math.round(metres/10)*10+' m';
 return same?'Check the stop: this photo was taken '+away+' from the others saved at '+here+'.':
  'Check the chainage: this photo was taken '+away+' from the test at CH '+o.chain+', but is saved as CH '+s.chain+'.'
}
// How a saved test is named when the app has to point at it.
const testName=r=>[r.fields.road,r.m.route?routeLine(r.m.route):[r.fields.chain&&'CH '+r.fields.chain+' m',r.m.position].filter(Boolean).join(' · ')].filter(Boolean).join(', ')||'the test of '+String(r.fields.date||'').replace('T',' ');
const chainFor=r=>typeof chainOf==='function'?chainOf(r):r.fields.chain||'',slotChain=s=>typeof chainShown==='function'?chainShown(s):s.chain;
function stationText(s){const ch=slotChain(s);return s.chain===''?'Stop '+(s.station+1)+(ch===''?'':' · CH '+ch+' m'):'CH '+ch+' m'}
const placeShown=s=>typeof spotShown==='function'?spotShown(s):s.position,wayShown=s=>typeof laneWay==='function'?laneWay(s):s.direction;
function routeLine(s){return s?stationText(s)+' · '+placeShown(s):'Run complete'}
function routeMap(group,cursor,just=''){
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
  const s=row[0],sh=s.path==='S',cl=s.path==='C',same=!!i&&rows[i-1][0].side===s.side;
  const many=group.some(x=>x.side===s.side&&x.lane>1);
  const edge=sh||i&&rows[i-1][0].path==='S';
  return '<div class="drawLane '+(sh?'shoulderLane ':'')+(cl?'centreSpot centreLine':i?(same?(edge?'solidEdge':'dashedEdge'):rows[i-1][0].path==='C'?'afterCentre':'centreLine'):'')+'" style="flex:'+row.length+'"><strong>'+(sh?'SH':cl?'CL':s.side==='M'?'Centre lane':wayShown(s)+(typeof laneAsk==='function'&&laneAsk(s)?'?':'')+(many?' · L'+s.lane:''))+'</strong><div>'+row.map(p=>{
   const saved=done?.has(p.key),here=slot?.key===p.key,out=!saved&&!here&&cursor?.skipped?.[p.key];
   return '<span data-key="'+p.key+'" aria-label="'+esc(p.number+' '+placeShown(p)+(saved?' complete':here?' next':out?' skipped':''))+'" class="'+(saved?'runDone'+(p.key===just?' runJust':''):here?'runHere':out?'runSkip':'')+'"><b>'+(saved?'✓':out?'–':p.number)+'</b>'+(p.path==='S'?'SH':p.path==='C'?'Line':p.path==='D'?'Diff':p.path==='R'?'Right':'Left')+'</span>'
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
 if(slot.path==='S')return i===0?'Start on the shoulder':wayShown(slot)+' shoulder';
 if(slot.path==='C')return 'On the centre line';
 if(slot.side==='M')return group[i-1].side!=='M'?'Into the centre lane':slot.path==='D'?'Between the wheel paths of the centre lane':'Far side of the centre lane';
 if(i&&group[i-1].side!==slot.side)return group[i-1].side==='M'?'Just past the centre lane':'Just across the centre line';
 if(i&&group[i-1].lane!==slot.lane&&group[i-1].lane)return 'Next lane · nearest wheel path';
 if(group[i+1]&&(group[i+1].side!==slot.side||group[i+1].path==='C'))return group[i+1].side==='M'?'Beside the centre lane':'Beside the centre line';
 return slot.path==='D'?'Between the wheel paths':i===0?'Start at the road edge':i===group.length-1?'Last path at this stop':'Continue across the road'
}
// Where the photos meet the middle of the road, for the setup hints.
function besideCentre(group){
 const cross=group.findIndex(s=>s.side==='B');
 return [cross-(group[cross-1].path==='C'?1:0),cross+1]
}
function centreHint(group){
 const mid=group.filter(s=>s.side==='M'),[near,far]=mid.length?[mid[0].number,mid.at(-1).number]:besideCentre(group);
 return 'Photos '+near+(mid.length?' to '+far+' are in the centre lane.':' and '+far+' sit either side of the centre line.')
}
function canFinish(p,c){
 return !!(p&&!p.closed&&!p.shoulders.length&&c&&(c.done.size||Object.keys(c.skipped).length))
}
// The last stop with anything recorded, and what was never tested up to there.
function finishPlan(p,c){
 const seq=p.extra?.length?routeSeq(p):null,place=new Map(seq?.map((i,j)=>[i,j])),at=i=>seq?place.get(i):i;
 const end=Math.max(...[...c.done,...Object.keys(c.skipped)].map(k=>at(+k.split('-')[0]))),last=seq?seq[end]:end,missed=[];
 // Extra stops stay on the list when not reached, or later ones would renumber.
 const stops=seq?seq.filter((i,j)=>j<=end||i>=extraBase):Array.from({length:end+1},(_,i)=>i);
 for(const i of stops)for(const s of routeOrder(p,i))if(!c.done.has(s.key)&&!c.skipped[s.key])missed.push(s);
 const next=cp(p);
 next.end=routeCh(p,seq?seq.findLast((i,j)=>j<=end&&i<extraBase):last);next.openEnd=p.end;next.closed=true;delete next.pick;
 next.skipped={...(p.skipped||{}),...Object.fromEntries(missed.map(s=>[s.key,roadDoneSkip]))};
 return {next,last,missed}
}
// Road done can be undone: the stops, their numbers and the chainage go on.
const roadDoneSkip='Not tested, road done';
const canCarryOn=p=>!!p?.closed&&(p.quick||p.openEnd!==undefined);
function carryOn(p){
 const next=cp(p);delete next.closed;delete next.pick;next.end=p.openEnd??999999;delete next.openEnd;
 for(const k in next.skipped)if([roadDoneSkip,'Not tested, run finished'].includes(next.skipped[k]))delete next.skipped[k];
 routeUse(checkPlan(next));toast('Carrying on. Next: '+routeLine(routeProgress.slot))
}
// The road is closed. What comes next is the next road, or the file for the day.
function roadOver(p,n){
 modal('Road done','<div class="runBox"><p><b>'+esc(p.road)+'</b> is closed with '+n+' saved test'+(n===1?'':'s')+'.</p><button class="btn primary full" id="overNext">Next road</button><button class="btn dark full" id="overDay">Finish day</button><p>Next road keeps the project details. Finish day makes one file with your Excel form, the photos and a backup.</p><button class="btn full" id="overBack">Not done yet, carry on this road</button></div>');
 on('overBack',()=>{closeM();try{carryOn(routeStore.plans.find(x=>x.id===p.id))}catch(e){toast(e.message)}});
 on('overNext',()=>routeForm(true,p));on('overDay',finishDay)
}
// A photo that was refused holds nothing to lose. A reading that is not saved does.
function cardFree(){
 if(busy)return false;
 if(dirty&&!m.sample&&values(m).depth){toast('Save this test first.');return false}
 if(dirty&&!m.sample){dirty=false;draftClear()}
 return true
}
function roadDone(){
 const p=routeActive(),c=routeProgress;
 if(canCarryOn(p)){if(cardFree())try{carryOn(p)}catch(e){toast(e.message)}return}
 if(!canFinish(p,c)||!cardFree())return;
 const {next,missed}=finishPlan(p,c),n=c.done.size,tested=new Set([...c.done].map(k=>+k.split('-')[0])).size;
 confirmM('Road done?',p.road+' has '+n+' saved test'+(n===1?'':'s')+' at '+tested+' stop'+(tested===1?'':'s')+'.'+(tested<2?' Part 4K asks for at least two stops, even on a short job.':'')+(missed.length?' '+missed.length+' spot'+(missed.length===1?' was':'s were')+' not tested and will be listed that way in Excel.':''),'Road done',()=>{
  try{routeUse(next)}catch(e){return toast(e.message)}
  roadOver(p,n)
 })
}

let routeStore={plans:[],active:''},routeRaw='',routeFailed=false,routeReady=false,routeProgress=null;
try{
 routeRaw=pref(routeKey);
 if(routeRaw){
  routeStore=JSON.parse(routeRaw);
  // An open project from before chainages counts from its first stop, set to 0.
  for(const p of routeStore.plans)if(p.quick&&!p.closed&&!p.km)p.km={dir:1,marks:{0:0},zero:true};
  routeStore.plans.forEach(checkPlan);
  if(routeStore.active&&!routeStore.plans.some(p=>p.id===routeStore.active))throw Error()
 }
}catch{routeFailed=true;routeStore={plans:[],active:''}}
function routeActive(){return routeStore.plans.find(p=>p.id===routeStore.active)}
// A changed plan carries the time of the change, so that the newer of two backups
// can be told from the older one. Plans from a file keep the time they came with.
function routeWrite(store,stamp=true){
 if(stamp)for(const p of store.plans){const {time:a,...was}=routeStore.plans.find(x=>x.id===p.id)||{},{time:b,...now}=p;if(JSON.stringify(was)!==JSON.stringify(now))p.time=Date.now()}
 if(routeFailed||pref(routeKey)!==routeRaw)throw Error('Run settings changed. Reopen SandPatch before continuing.');
 const json=JSON.stringify(store);persist(routeKey,json);
 if(pref(routeKey)!==json)throw Error('Could not save the run. Check device storage.');
 routeRaw=json;routeStore=store
}
function routeRefresh(){
 routeReady=true;
 const p=routeActive();
 routeProgress=p?routeCursor(p,records):null;
 routePaint();
 if(p?.fixed&&!routeFixStuck&&!routeFixing&&routeBehind(p).length)setTimeout(()=>routeFollow(p),0)
}
function routePaint(){
 const p=routeActive();
 // A project that has just come back from Drive or a file has not been counted yet.
 if(p&&routeReady&&!routeProgress)routeProgress=routeCursor(p,records);
 const next=routeProgress?.slot;
 $('routePanel').hidden=!p&&!routeFailed;
 $('routeSetup').textContent=p?'Manage project':routeStore.plans.length?'Projects':'Start new project';
 if($('projectStart')){
  // Without a project its form asks for the stone, so the start screen has one job.
  $('routeSetup').hidden=!p&&!routeStore.plans.length&&!routeFailed;$('stoneHome').hidden=$('guideHome').hidden=!p;$('projectStart').hidden=!!p||routeFailed;$('projectText').textContent=p?'Leave the spreader standing in the middle of the patch and hold the phone over it. The spot and GPS are saved for you.':'Fill in the details once. After that it is one photo for each patch.';$('projectTitle').textContent=p?'Next patch':'New project'}
 $('routeStrip').innerHTML=next?routeMap(routeProgress.group,routeProgress):'';
 $('routeLabel').textContent=routeFailed?'Run settings unreadable. Your saved tests are safe.':p?p.road+' · '+p.heading+' / '+routeOpposite(p.heading):'';
 $('routeNow').textContent=routeReady?(next?'Next · ':'')+(p?.closed&&!next?'Road done':routeLine(next)):'Loading saved tests…';
 const out=p&&routeReady?Object.keys(routeProgress.skipped).length:0;
 $('routeCount').textContent=p&&routeReady?(next&&!p.quick?'Stop '+(routePlace(p,next.station)+1)+' of '+routeCount(p)+' · ':'')+routeProgress.done.size+' completed'+(out?' · '+out+' skipped':''):'';
 $('routeShoulder').hidden=!next;$('routeMore').hidden=!next&&!out;$('routeMore').textContent=next||!out?'Skip or change spot':'Test a skipped spot';
 $('runTurn').hidden=!canFinish(p,routeProgress)&&!canCarryOn(p);$('runTurn').textContent=canCarryOn(p)?'Carry on this road':'Road done';$('cardDay').hidden=!records.some(r=>!r.m.sample);
 if(typeof gpsWarm==='function')gpsWarm();
 if($('routeHint'))$('routeHint').textContent=next?stepNote(routeProgress.group,next)+' · '+next.number+' of '+next.total:'';
 if(next)centreFocus('routeStrip');
 $('routeShoulder').textContent='Lanes & shoulders';
 $('routeOptions').hidden=!p;
 if(m?.welcome){
  if(p){
   for(const k of ['road','project','lot'])$(k).value=p[k];
   $('chain').value=next?.chain||'';$('direction').value=next?.direction||'';
   m.position=next?.position||'';stoneShow()
  }
  $('roadPanel').hidden=!!p
 }
 if(!m?.welcome)$('roadPanel').hidden=false;
 const locked=!!m?.route;
 for(const k of ['road','project','lot','chain','direction'])$(k).readOnly=locked;
 $('layout').hidden=locked;
 if(routeFailed)$('routeSetup').textContent='Repair run settings';
 $('begin').disabled=routeFailed||!!p&&!next;
 if(p&&next)$('begin').setAttribute('aria-label','Measure patch, '+routeLine(next));
 else $('begin').setAttribute('aria-label','Measure patch')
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
 $('offset').value='';
 // The seal's description is asked once, at the start of the project.
 const surface=routeStore.plans.find(p=>p.id===slot.id)?.surface;if(typeof surface==='string')$('surface').value=surface
}
function routeReview(){
 const s=m.route;
 $('profile').innerHTML='<div class="runRead"><strong>'+esc(routeLine(s))+'</strong><br>Planned position · '+s.number+' of '+s.total+'</div>';
 $('roadstatus').textContent=s.chain===''?slotChain(s)===''?'Numbered stop · Chainage left blank.':'Chainage '+slotChain(s)+' m'+(kmPlan(s).km.zero?', measured from 0 at the first stop.':kmAt(s).how==='mark'?', as entered.':', worked out from GPS to the nearest 10 m.'):'Planned chainage · GPS recorded separately.';
 $('progress').textContent=wayShown(s);
 $('nextStation').innerHTML=recordId?'<button class="btn full" id="wrongSpot">Wrong spot? Move this test</button>':'';
 if(recordId&&$('wrongSpot'))on('wrongSpot',routeMoveMenu);
 $('station').textContent='Planned cross-section';
 $('job').lastChild.textContent=s.road+' · '+routeLine(s);
 $('layout').hidden=true
}
function outMapShow(s){
 const next=routeProgress.slot;$('outMap').hidden=false;
 $('outMap').innerHTML='<p>'+(next.station!==s.station?stationText(s)+' complete. Now ':'')+stationText(next)+'</p>'+routeMap(routeProgress.group,routeProgress,s.key);centreFocus('outMap')
}
function routeSaved(row){
 const s=row.m.route;if(!s||routeActive()?.id!==s.id)return false;
 const next=routeProgress.slot,change=next&&next.direction!==s.direction;
 const p=routeActive(),boundary=canFinish(p,routeProgress);
 const label=next?(next.station!==s.station?'Next stop · ':change?'Change to ':'Next · ')+placeShown(next)+(next.chain===''?'':' · CH '+next.chain):'Run complete';
 displayOutcome('passed','Saved on device','',label,()=>next?openScanner():homeScreen());
 if(next)nextPhoto([label,stoneNext()].filter(Boolean).join(' · '));
 savedMessage(row,routeLine(s),[laneNote(row).replace(/^\. /,'')]);
 // Where the test just saved sits across the road, and where the next one goes.
 if(next)outMapShow(s);
 $('outTurn').hidden=!boundary;
 if(boundary){
  $('outTurn').textContent='Road done';
  $('outTurn').onclick=()=>{outcome.close();roadDone()}
 }
 if($('outLayout')){
  $('outLayout').hidden=false;$('outLayout').onclick=()=>changeSheet(()=>savedFeedback(records.find(r=>r.id===row.id)||row));
  if(!next){$('outLayout').textContent='Finish day';$('outLayout').onclick=()=>{outcome.close();homeScreen();finishDay()}}
  $('outMore').hidden=!next&&!Object.keys(routeProgress.skipped).length;
  $('outMore').onclick=()=>{outcome.close();routeSheet()}
 }
 if($('outStep')){
  $('outStep').hidden=true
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
 const store=cp(routeStore),kept=typeof kmKeep==='function'&&store.plans.filter(p=>kmKeep(p,rows,true)).length;
 if(!ids.size&&!kept)return;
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
// Plans in a backup that are newer than the same plan here. One from an older
// version has no time of its own, so its newest test speaks for it.
function routeNewer(plans,rows,mine){
 const at=(p,list)=>p.time||list.reduce((t,r)=>r.m.route?.id===p.id&&!r.m.sample?Math.max(t,r.time):t,0);
 return plans.flatMap(p=>{
  const here=routeStore.plans.find(x=>x.id===p.id);if(!here||at(p,rows)<=at(here,mine))return [];
  const archived=[...new Set([...(here.archived||[]),...(p.archived||[])])];return [{...p,...(archived.length?{archived}:{}),...(here.gone||p.gone?{gone:{...here.gone,...p.gone}}:{})}]
 })
}
function routeError(e){$('runError').textContent=e.message;$('runError').scrollIntoView?.({block:'nearest'})}
function routeUse(plan){
 const store=cp(routeStore);
 if(plan){
  store.plans=store.plans.filter(x=>x.id!==plan.id);
  store.plans.unshift(plan)
 }
 store.active=plan?.id||'';
 routeWrite(store);closeM();stoneUnnamed={value:'',used:false};
 persist(placeKey,'');
 roadMemory=null;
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
// After a skip there is one thing to do: photograph the next spot.
function skipShow(was){
 const next=routeProgress.slot;if(!next)return false;
 displayOutcome('passed','Spot skipped','','',()=>{});
 $('outMessage').textContent=routeLine(was);$('outSecondary').textContent='Start screen';
 nextPhoto([(next.station!==was.station?'Next stop · ':'Next · ')+placeShown(next)+(next.chain===''?'':' · CH '+next.chain),stoneNext()].filter(Boolean).join(' · '));
 outMapShow(was);
 $('outLayout').hidden=false;$('outLayout').onclick=()=>changeSheet(()=>skipShow(was));
 $('outMore').hidden=false;$('outMore').onclick=()=>{outcome.close();routeSheet()};
 return true
}
function routeSheet(at){
 if(busy)return;
 if(dirty&&!m.sample&&values(m).depth)return toast('Save this test or return home first.');
 const p=routeActive(),c=routeProgress,out=Object.keys(c?.skipped||{});if(!p||!c?.slot&&!out.length)return routeMenu();
 const n=routeCount(p),place=clamp(at??routePlace(p,c.slot?c.slot.station:+out[0].split('-')[0]),0,n-1),group=routeOrder(p,routeAt(p,place)),failed=!!(m&&!m.sample&&dirty);
 modal('Change next spot','<div class="runBox" id="spotSheet">'+(failed?'<p>The photo that could not be read is kept for Finish day.</p>':'')+
 '<div class="row stopRow"><button class="btn" id="stopBack" '+(place?'':'disabled')+' aria-label="Previous stop">‹</button><b>'+stationText(group[0])+'</b><button class="btn" id="stopOn" '+(place<n-1?'':'disabled')+' aria-label="Next stop">›</button></div>'+
 '<p>Tap the spot to test next.</p>'+routeMap(group,c)+
 (c.slot?'<h3>Can\'t test '+esc(routeLine(c.slot))+'?</h3><div class="skipGrid">'+['Parked vehicle','Wet','Traffic','Other'].map(t=>'<button class="btn" data-skip="'+t+'">'+t+'</button>').join('')+'</div>':'')+
 '<div class="runExtras">'+(p.quick||p.start===p.end||!c.slot?'':'<button class="btn full" id="sheetExtra">Seal changes here: add a stop</button>')+(c.slot?'<button class="btn full" id="sheetLanes">Lanes &amp; shoulders</button>':'')+(canFinish(p,c)?'<button class="btn full" id="sheetFinish">Road done</button>':'')+(!failed&&recordId&&m.route?'<button class="btn full" id="sheetMove">Last photo was the wrong spot</button>':'')+'</div><p id="runError" role="alert"></p></div>');
 const act=fn=>{try{if(fn()===false)return;closeM();homeScreen();toast(routeProgress.slot?'Next: '+routeLine(routeProgress.slot):'Run complete. To test a skipped spot, tap Test a skipped spot.')}catch(e){routeError(e)}};
 on('stopBack',()=>routeSheet(place-1));on('stopOn',()=>routeSheet(place+1));
 $('spotSheet').querySelectorAll('[data-key]').forEach(b=>b.onclick=()=>act(()=>routePickSpot(b.dataset.key)));
 $('spotSheet').querySelectorAll('[data-skip]').forEach(b=>b.onclick=()=>{const was=c.slot;act(()=>routeEdit(x=>{(x.skipped??={})[was.key]=b.dataset.skip}));if(!$('modal').open)skipShow(was)});
 if($('sheetLanes'))on('sheetLanes',()=>{if(failed){dirty=false;draftClear()}routeShoulders()});
 if($('sheetExtra'))on('sheetExtra',()=>{if(failed){dirty=false;draftClear()}extraMenu()});
 if($('sheetFinish'))on('sheetFinish',()=>{if(failed){dirty=false;draftClear()}roadDone()});
 if($('sheetMove'))on('sheetMove',()=>routeMoveMenu())
}
// A change in the seal between two planned stops gets a stop of its own.
function withExtra(p,ch){
 const next=cp(p),low=Math.min(p.start,p.end),high=Math.max(p.start,p.end);
 if(ch<=low||ch>=high)throw Error('Enter a chainage between '+routeMetres(low)+' and '+routeMetres(high)+' m.');
 const stops=[...Array(routeStations(p)).keys(),...(p.extra||[]).map((_,j)=>extraBase+j)];
 if(stops.some(i=>routeCh(p,i)===ch))throw Error('This run already stops at CH '+routeMetres(ch)+' m.');
 const {a,b,sa,sb,mid=false}=roadLayout(p,Math.floor(Math.abs(ch-p.start)/p.step));
 const at=(next.extra??=[]).push({ch,a,b,sa,sb,mid})-1;
 next.pick=routeOrder(next,extraBase+at)[0].key;
 return checkPlan(next)
}
function extraMenu(){
 const p=routeActive();
 modal('Add a stop','<div class="runBox"><p>Use this where the texture or stone size visibly changes. You test it next, then carry on with the run.</p><label>Chainage of this stop (m)<input type="number" step="any" inputmode="decimal" id="extraCh"></label><p id="runError" role="alert"></p><button class="btn primary full" id="extraSave">Add stop</button></div>');
 on('extraSave',()=>{
  resetWarnings();
  try{
   const ch=runMetres('extraCh','Enter the chainage.');
   routeUse(withExtra(p,ch));toast('Next: '+routeLine(routeProgress.slot))
  }catch(e){if(!$('body').querySelector('.fieldWarn'))routeError(e)}
 })
}
// Correct a test saved against the wrong position. The photo, readings and GPS
// stay as they are. A position that already has a test swaps with it.
function relabelled(r,slot,note='Moved from '+routeLine(r.m.route)+'.',time=Date.now()){
 const place=state=>({...state,route:cp(slot),position:slot.position});
 return {...r,time,m:place(r.m),original:r.original?place(r.original):r.original,
  fields:{...r.fields,...Object.fromEntries(['road','project','lot','chain','direction'].map(k=>[k,slot[k]])),notes:[r.fields.notes,note].filter(Boolean).join(' ')}}
}
// An unsaved test keeps up with a road name or direction corrected since.
function routeDraft(d){
 const s=d.m.route,p=s&&routeStore.plans.find(x=>x.id===s.id),slot=p?.fixed&&routeOrder(p,s.station).find(x=>x.key===s.key);
 return slot&&!routeMatches(d,slot)?relabelled(d,slot,'',d.time):d
}
async function routeMove(row,slot){
 const other=records.find(r=>r.id!==row.id&&!r.m.sample&&r.m.route?.id===slot.id&&r.m.route.key===slot.key&&routeMatches(r,r.m.route)&&values(r.m).depth);
 if([row,other].some(r=>r&&keptRows.has(r.id)))throw Error('Not stored yet');
 // Safari cannot open a stored photo file again after it is stored a second time,
 // so each photo goes in as a new file made from its bytes.
 const changed=await Promise.all([relabelled(row,slot),...(other?[relabelled(other,row.m.route)]:[])].map(async r=>{
  const bytes=await photoRead(r.blob);if(!bytes)throw Error('Photo could not be read');
  return photoPack({...r,blob:photoMade(bytes,r.blob.type)})
 }));
 const tx=await storeTx('tests','readwrite');
 await new Promise((ok,bad)=>{for(const r of changed)tx.objectStore('tests').put(r);tx.oncomplete=ok;tx.onabort=tx.onerror=()=>bad(tx.error)});
 await refreshBook();
 return !!other
}
// Tests of the old stop that were taken where this one was, away from the rest,
// belong to the new stop too. [test, spot] for each, by the order of the photos.
function moveAlong(row,slot,group,done){
 const own=r=>r.m.gps&&!r.m.gps.shared&&r.m.gps.acc<=30,s=row.m.route;if(!own(row)||slot.station<=s.station)return [];
 const others=records.filter(r=>r.id!==row.id&&!r.m.sample&&r.m.route?.id===s.id&&r.m.route.station===s.station&&values(r.m).depth&&own(r)&&!keptRows.has(r.id));
 const near=others.filter(r=>groundGap(r.m.gps,row.m.gps)<=30),rest=others.filter(r=>!near.includes(r));
 if(!rest.length)return [];
 const spot=x=>x.key.slice(x.key.indexOf('-')),same=spot(slot)===spot(s),at=group.indexOf(slot),free=group.filter(x=>x!==slot&&!done.has(x.key)),out=[];
 for(const r of near.filter(r=>rest.every(o=>groundGap(o.m.gps,r.m.gps)>40)).sort((a,b)=>b.time-a.time)){
  const to=same&&free.find(x=>spot(x)===spot(r.m.route))||(r.time<row.time?free.findLast(x=>group.indexOf(x)<at):null)||free[0];
  if(!to)break;
  free.splice(free.indexOf(to),1);out.push([r,to])
 }
 return out
}
function routeMoveMenu(at){
 const row=records.find(r=>r.id===recordId),p=row?.m.route&&routeStore.plans.find(x=>x.id===row.m.route.id);
 if(!p)return toast('Open a saved test from a road run first.');
 if(dirty)return toast('Save your changes first.');
 const c=routeCursor(p,records),n=routeCount(p),place=clamp(typeof at==='number'?at:routePlace(p,row.m.route.station),0,n-1),group=routeOrder(p,routeAt(p,place));
 modal('Move this test','<div class="runBox" id="moveSheet"><p>Saved as <b>'+esc(routeLine(row.m.route))+'</b>. Tap where it was really taken.</p><div class="row stopRow"><button class="btn" id="moveBack" '+(place?'':'disabled')+' aria-label="Previous stop">‹</button><b>'+stationText(group[0])+'</b><button class="btn" id="moveOn" '+(place<n-1?'':'disabled')+' aria-label="Next stop">›</button></div>'+routeMap(group,{done:c.done,skipped:c.skipped,slot:row.m.route})+'<p id="runError" role="alert"></p></div>');
 on('moveBack',()=>routeMoveMenu(place-1));on('moveOn',()=>routeMoveMenu(place+1));
 $('moveSheet').querySelectorAll('[data-key]').forEach(b=>b.onclick=()=>{
  const slot=group.find(s=>s.key===b.dataset.key);if(slot.key===row.m.route.key)return;
  if((p.archived||[]).includes(slot.key))return routeError(Error('That test was exported and removed from this phone, so it cannot be swapped.'));
  const taken=c.done.has(slot.key);
  if(taken&&!values(row.m).depth)return routeError(Error('That spot already has a test. This one has no depth, so it cannot take its place.'));
  const along=p.quick&&!taken?moveAlong(row,slot,group,c.done):[];
  confirmM(taken?'Swap these two tests?':'Move this test?',routeLine(row.m.route)+(taken?' and ':' to ')+routeLine(slot)+(taken?' will change places.':'.')+(along.length?' Also taken there, so moved along: '+along.map(([r,x])=>placeShown(r.m.route)+' to '+placeShown(x)).join(', ')+'.':''),taken?'Swap':'Move',async()=>{
   try{
    const from=row.m.route.station;await routeMove(row,slot);for(const [r,x] of along)await routeMove(records.find(y=>y.id===r.id),x);
    // Moved on to a later stop: the work goes on there. What was left behind is
    // listed as not tested, and can still be tested as a skipped spot.
    if(p.quick&&!p.closed&&!taken&&slot.station>from&&routeActive()?.id===p.id){
     const c=routeProgress,left=[];for(let i=0;i<slot.station;i++)for(const x of routeOrder(p,i))if(!c.done.has(x.key)&&!c.skipped[x.key])left.push(x.key);
     routeEdit(q=>{delete q.pick;q.skipped={...q.skipped,...Object.fromEntries(left.map(k=>[k,'Not tested']))}})
    }
    homeScreen();toast((taken?'Tests swapped. ':along.length?along.length+1+' tests moved to '+stationText(slot)+'. ':'Test moved. ')+(routeProgress?.slot?'Next: '+routeLine(routeProgress.slot):''));
    const now=records.find(r=>r.id===row.id);if(now&&routeProgress?.slot&&routeActive()?.id===p.id)savedFeedback(now)
   }
   catch(e){console.error('Move',e);toast('Could not move the test. Nothing was changed.')}
  })
 })
}
// Correct the road name or direction of a whole run. The plan changes first and
// is marked, then its saved tests follow one at a time, so a closed app or a full
// phone never leaves half a run behind: the rest follow at the next start.
function routeBehind(p){
 if(!p?.fixed)return [];
 return records.filter(r=>{
  const s=r.m.route;if(r.m.sample||s?.id!==p.id||keptRows.has(r.id))return false;
  const slot=routeOrder(p,s.station).find(x=>x.key===s.key);
  return slot&&['road','project','lot','direction','position'].some(k=>slot[k]!==s[k])
 }).sort((a,b)=>a.time-b.time)
}
let routeFixing=false,routeFixStuck=false;
async function routeFollow(p,report=()=>{}){
 if(routeFixing||busy||dirty)return;
 const rows=routeBehind(p);if(!rows.length)return;
 routeFixing=busy=true;const from=Date.now();
 try{
  for(const [i,r] of rows.entries()){
   report(i+1,rows.length);
   const slot=routeOrder(p,r.m.route.station).find(x=>x.key===r.m.route.key);
   await storeRow('swap',relabelled(r,slot,'',from+i),was=>was?.time===r.time)
  }
 }catch(e){routeFixStuck=true;console.error('Correct run',e);toast('Not all tests have the new name yet. Open the app again to finish.')}
 finally{routeFixing=busy=false;await refreshBook().catch(()=>{})}
}
function routeCorrect(){
 const p=routeActive();if(!p)return;
 modal('Correct this run','<div class="runBox" id="fixRun"><p>Changes the run and every test already saved on it. Photos and readings stay as they are.</p><div class="runGrid"><label>Road name<input id="fixRoad" autocomplete="off"></label><label>Project<input id="fixProject"></label><label>Lot<input id="fixLot"></label></div>'+
 '<h3 class="layoutTitle" id="fixTitle">Which way does your lane run?</h3><div id="fixHeading" class="headingPick" role="group" aria-labelledby="fixTitle">'+routeNames.map(d=>'<button type="button" data-heading="'+d+'" aria-label="'+headingWords[d]+'" aria-pressed="'+(d===p.heading)+'">'+d+'</button>').join('')+'</div><p id="runError" role="alert"></p><button class="btn primary full" id="fixSave">Save the correction</button></div>');
 $('fixRoad').value=p.road;$('fixProject').value=p.project;$('fixLot').value=p.lot;let heading=p.heading;
 $('fixHeading').querySelectorAll('button').forEach(b=>b.onclick=()=>{heading=b.dataset.heading;$('fixHeading').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b))});
 on('fixSave',async()=>{
  try{
   if(records.some(r=>r.m.route?.id===p.id&&keptRows.has(r.id)))throw Error('A photo is still being stored. Try again in a moment.');
   const next=checkPlan({...cp(p),road:$('fixRoad').value.trim(),project:$('fixProject').value.trim(),lot:$('fixLot').value.trim(),heading,fixed:true});
   // What was set for the road goes with it.
   const guide=guideOf(p),stone=stoneRoads()[stoneKeyOf(p)],list=listSettings(),old=list.jobs?.[jobKey({fields:p})];
   routeUse(next);guideKeep(next,guide);if(stone)stoneKeep(stoneKeyOf(next),stone.value,stone.last);
   if(old)persist(listPref,JSON.stringify({...list,jobs:{...list.jobs,[jobKey({fields:next})]:old}}));
   routeFixStuck=false;await routeFollow(next,(i,n)=>toast('Correcting test '+i+' of '+n+'. Keep the app open.'));
   homeScreen();if(!routeFixStuck)toast('Corrected: '+next.road+', '+next.heading+' first.'+(p.archived?.length?' Tests already exported and removed keep the old name.':''))
  }catch(e){if($('runError'))routeError(e);else toast(e.message)}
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
 modal('Projects','<div class="runBox">'+(p?'<p><b>'+runSummary(p)+'</b><br>'+esc(routeLine(routeProgress.slot))+' · '+routeProgress.done.size+' completed</p><button id="runContinue" class="btn primary full">Back to field</button>'+(routeProgress.slot?'<button class="btn full" id="runSides">Lanes &amp; shoulders</button>':'')+(!routeProgress.slot&&Object.keys(routeProgress.skipped).length?'<button class="btn full" id="runSkipped">Test a skipped spot</button>':'')+(routeProgress.slot?'':'<button class="btn full" id="runSend">Export job</button><button class="btn full" id="runBackup">Back up</button>')+'<button class="btn full" id="runOff">'+(routeProgress.slot?'Pause run':'Close this run')+'</button>':'')+
 (p?'<button class="btn full" id="runFix">Correct road name or direction</button>':'')+(p?.quick&&routeProgress.slot?'<button class="btn full" id="runKm">Set the chainage</button>':'')+(p?'<button class="btn full" id="runNextRoad">Next road in this project</button>':'')+'<button class="btn dark full" id="runNew">Start a new project</button>'+
 routeStore.plans.map((r,i)=>r.id===p?.id?'':'<button class="btn full runOld" id="runOld'+i+'">'+(canCarryOn(r)?'Carry on ':'Resume ')+runSummary(r)+'</button>').join('')+'<p id="runError" role="alert"></p></div>');
 if(p){
  on('runContinue',()=>{closeM();homeScreen();routePaint()});if($('runSides'))on('runSides',routeShoulders);
  if($('runSkipped'))on('runSkipped',()=>{homeScreen();routeSheet()});
  if($('runSend')){on('runSend',exportJob);on('runBackup',storageMenu)}
  on('runOff',()=>{try{routeUse(null)}catch(e){routeError(e)}})
 }
 if($('runKm'))on('runKm',()=>kmSheet(()=>{homeScreen();routePaint()}));
 if(p)on('runFix',routeCorrect);
 if(p)on('runNextRoad',()=>routeForm(true));on('runNew',()=>routeForm());
 routeStore.plans.forEach((r,i)=>{if(r.id!==p?.id)on('runOld'+i,()=>{try{canCarryOn(r)?carryOn(r):routeUse(r)}catch(e){routeError(e)}})})
}
function roadFields(layout){
 return '<div class="roadFields">'+['a','b'].map(k=>'<div><b id="side'+k+'"></b><select id="lanes'+k+'">'+[1,2,3].map(n=>'<option value="'+n+'"'+(layout[k]===n?' selected':'')+'>'+n+' lane'+(n===1?'':'s')+'</option>').join('')+'</select><label><input type="checkbox" id="sh'+k+'" '+(layout['s'+k]?'checked':'')+'> Shoulder</label></div>').join('')+'<label class="midLane"><input type="checkbox" id="midLane" '+(layout.mid?'checked':'')+'> Centre lane, such as a turning lane</label></div>'
}
function roadValues(heading){
 for(const k of ['a','b']){
  const d=!heading?(k==='a'?'Your side':'Other side'):k==='a'?heading:routeOpposite(heading);
  $('side'+k).textContent=d;
  $('lanes'+k).setAttribute('aria-label',d+' lanes');
  $('sh'+k).setAttribute('aria-label',d+' shoulder')
 }
 return {a:+$('lanesa').value,b:+$('lanesb').value,sa:$('sha').checked,sb:$('shb').checked,mid:$('midLane').checked}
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
// What the run covers, and where it falls short of Part 4K 6.2.2. It never blocks.
function setOutText(p,spots){
 const notes=[];
 if(p.quick)notes.push('Stops are numbered. Test at least two stops, no more than '+routeMetres(routeGapMax)+' m apart.');
 else{
  const val=id=>$(id).value.trim()===''?NaN:routeMM($(id).value),start=val('runStart'),end=val('runEnd'),step=val('runGap');
  if([start,end].every(Number.isSafeInteger)&&(start===end||step>0)){
   const plan={start,end,step:step>0?step:1},n=routeStations(plan),left=Math.abs(end-start)%plan.step;
   notes.push(n+' stop'+(n===1?'':'s')+' × '+spots+' photos = '+(n*spots).toLocaleString('en-AU')+' photos.');
   if(left&&n>1)notes.push('The last stop is '+routeMetres(left)+' m after the one before it, at the end of the run.');
   if(n===1)notes.push('Part 4K asks for at least two stops, even on a short job.');
   else if(plan.step>routeGapMax&&Math.abs(end-start)>routeGapMax)notes.push('Part 4K asks for a stop at least every 400 to 500 m.')
  }
  notes.push('You can add a stop on the way where the seal changes.')
 }
 if(!p.diff)notes.push('Part 4K also recommends testing between the wheel paths.');
 return notes.join(' ')
}
// The way the top of the phone points, in degrees from true north. The photo cannot
// tell: its camera looks straight down at the road.
function compassPoint(at){return routeNames[Math.round((at%360+360)%360/45)%8]}
// A compass shows magnetic north. A plane through the published values of ten
// Australian cities is within about 2 degrees, plenty for eight directions.
function compassTrue(at,gps){
 const {lat,lon}=gps||{lat:-27.5,lon:153};
 return ((lat<-9&&lat>-45&&lon>111&&lon<156?at-48.8-.203*lat+.363*lon:at)%360+360)%360
}
// Follows the phone until `stop` is called. `found` gets a direction only while
// the phone is sure of it and held fairly still; otherwise `lost` says why not.
// Must be started by a tap: an iPhone asks for permission only then.
function compassFollow(found,lost){
 const O=window.DeviceOrientationEvent,names=['deviceorientation','deviceorientationabsolute'];
 let on=true,timer=0,seen=[],unsure=0,ticks=0,name='';
 const take=e=>{
  const iphone=typeof e.webkitCompassHeading==='number',at=iphone?e.webkitCompassHeading:e.absolute&&typeof e.alpha==='number'?360-e.alpha:NaN;
  if(iphone&&!(e.webkitCompassAccuracy>=0&&e.webkitCompassAccuracy<=30)){unsure=Date.now();return}
  if(Number.isFinite(at)&&at>=0)seen.push([Date.now(),at*Math.PI/180])
 };
 const stop=()=>{on=false;clearInterval(timer);for(const n of names)window.removeEventListener(n,take)};
 const look=()=>{
  ticks++;const now=Date.now();seen=seen.filter(s=>now-s[0]<1200);
  if(!seen.length){if(ticks>6){name='';lost(now-unsure<1500?'The compass is not sure here. Step away from the vehicle, or tap the direction below.':'The compass gave no direction. Tap the direction below.')}return}
  const x=seen.reduce((a,s)=>a+Math.cos(s[1]),0),y=seen.reduce((a,s)=>a+Math.sin(s[1]),0);
  if(Math.hypot(x,y)/seen.length<.94)return;
  const at=compassTrue(Math.atan2(y,x)*180/Math.PI,warmFix||records.find(r=>r.m.gps?.lat)?.m.gps),off=Math.abs((at-45*routeNames.indexOf(name)+540)%360-180);
  // Held between two directions it must not flip to and fro.
  if(!name||off>27)name=compassPoint(at);
  found(name,at)
 };
 (async()=>{
  if(!O)return lost('This phone gives no compass here. Tap the direction below.');
  if(O.requestPermission){
   let answer='denied';try{answer=await O.requestPermission()}catch(e){console.error('Compass',e)}
   if(!on)return;
   if(answer!=='granted')return lost('The phone did not allow the compass. Tap the direction below. To be asked again, close SandPatch fully and open it again.')
  }
  for(const n of names)window.addEventListener(n,take);
  timer=setInterval(look,250)
 })();
 return stop
}
// Every detail the Excel form needs is asked here, once. After that each patch is
// one photo. `sameProject` starts the next road with the project already filled in.
function routeForm(sameProject=false,closed=null){
 const previous=closed||routeActive();
 const text=(id,label,hint='',more='autocomplete="off"')=>'<label>'+label+'<input id="run'+id+'" placeholder="'+hint+'" '+more+'></label>';
 // Only what every patch needs is in view. The rest of the form's heading waits.
 const [runGuide,runProposed]=guideFields('run').split(/(?<=<\/label>)/);
 modal(sameProject?'Next road':'New project','<div id="simpleRun" class="runBox"><p>Asked once. Every patch then gets these by itself.</p>'+
 '<div class="runGrid">'+text('Road','Road name','Enter road name')+text('Tester','Tested by','Your name','autocomplete="name"')+'</div>'+
 '<div id="kmBox"><label>Start chainage in metres, if you know it<input type="number" step="any" inputmode="decimal" id="kmStart" placeholder="Blank: the first stop is 0"></label><div id="kmMore" hidden><p>Each later stop adds the GPS distance from the stop before it.</p>'+kmFields(1)+'</div></div>'+
 '<div class="runGrid"><label>Existing road stone<select id="runStone"><option value="">Choose</option>'+[...stoneSizes,...stoneOthers].map(s=>'<option value="'+s+'">'+esc(stoneText(s))+'</option>').join('')+'</select></label>'+runProposed+'</div>'+
 '<h3 class="layoutTitle">Lanes &amp; shoulders</h3>'+
 roadFields({a:1,b:1})+
 '<h3 class="layoutTitle" id="headingTitle">Which way does your lane run?</h3>'+
 '<button type="button" class="btn full" id="runCompass">Use the phone\'s compass</button><p id="compassText" role="status"></p>'+
 '<div id="runHeading" class="headingPick" role="group" aria-labelledby="headingTitle" tabindex="-1">'+routeNames.map(d=>'<button type="button" data-heading="'+d+'" aria-label="'+headingWords[d]+'" aria-pressed="false">'+d+'</button>').join('')+'</div>'+
 '<div id="runPreview"></div><p id="runHint"></p>'+
 '<p id="setOut" role="status"></p>'+
 '<details id="runExtra"><summary>More options and Excel details</summary>'+
 '<label class="incDiff"><input type="checkbox" id="planned"> The stops have fixed chainages from a start to an end</label><div id="plannedFields" hidden>'+
 '<div class="runGrid"><label>Start CH (m)<input type="number" step="any" id="runStart"></label><label>End CH (m)<input type="number" step="any" id="runEnd"></label></div>'+
 '<label>Distance between stops (m)<input type="number" step="any" id="runGap" value="'+routeMetres(routeGapMax)+'" placeholder="Spacing in metres"></label></div>'+
 '<label class="incDiff"><input type="checkbox" id="runDiff" checked> Include Diff between wheel paths</label>'+
 '<label class="incDiff"><input type="checkbox" id="runCentre"> Include one patch on the centre line</label>'+
 '<div class="runGrid">'+text('Project','Project or site')+text('Lot','Lot')+text('Customer','Customer')+text('Contract','Contract / job no.')+text('Surface','Existing surface','Such as spray seal')+runGuide+text('Mould','Sand patch mould ID')+text('Ruler','Ruler')+'</div></details>'+
 '<p id="runError" role="alert"></p><div class="runBar"><button class="btn primary full" id="runStartBtn">Start project</button></div></div>');
 // A new project starts empty. What stays the same from job to job is filled in.
 for(const name of ['Road','Project','Lot'])$('run'+name).value=!previous?$(name.toLowerCase()).value:sameProject&&name!=='Road'?previous[name.toLowerCase()]:'';
 const list=listSettings(),job=sameProject&&previous&&list.jobs?.[jobKey({fields:previous})]||{},tool=currentTool();
 $('runCustomer').value=job.customer??(previous&&!sameProject?'':list.last?.customer??'');$('runContract').value=job.job||'';
 $('runMould').value=job.mould??(tool.mark||list.last?.mould||'');$('runRuler').value=job.ruler??list.last?.ruler??'';
 if(sameProject)$('runSurface').value=previous?.surface||'';
 let stoneTouched=false;$('runStone').addEventListener('change',()=>{stoneTouched=true});
 $('runTester').value=pref('tester');
 let guideTouched=false;
 const runRoad=()=>({project:$('runProject').value,road:$('runRoad').value}),showGuide=()=>{
  const key=stoneKeyOf(runRoad());
  if(!guideTouched)guideFill('run',sameProject&&previous&&!guideStore().roads[key]?previous:runRoad());
  if(!stoneTouched)$('runStone').value=(key?stoneDefault(key):stoneUnnamed.value)||sameProject&&previous&&stoneDefault(stoneKeyOf(previous))||''
 };
 showGuide();for(const id of ['runRoad','runProject'])$(id).onchange=showGuide;for(const id of ['runGuide','runProposed'])$(id).onchange=()=>{guideTouched=true};
 $('runStart').value=$('chain').value;
 if(previous){$('runDiff').checked=previous.diff;$('runCentre').checked=!!previous.centre}
 // Never guess the direction. It is saved with every test on the run.
 // The compass follows the phone by itself until a direction is tapped. The
 // direction it will save is always on the start button.
 let heading='',follow=null;
 const note=$('compassText'),setWay=d=>{
  if(d===heading)return;heading=d;
  $('runHeading').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x.dataset.heading===d));show()
 };
 const say=text=>{if(note.textContent!==text)note.textContent=text},unfollow=()=>{follow?.();follow=null;$('runCompass').hidden=false};
 const useCompass=()=>{
  follow?.();$('runCompass').hidden=true;say('Reading the compass…');
  const stop=follow=compassFollow((d,at)=>{
   if(!note.isConnected||!$('modal').open)return stop();
   setWay(d);say('Point the top of the phone the way your lane runs. It points '+headingWords[d].toLowerCase()+' now ('+Math.round(at)%360+'°). Not right? Tap the right one below.')
  },why=>{
   if(!note.isConnected||!$('modal').open)return stop();
   setWay('');say(why);$('runCompass').hidden=false
  })
 };
 $('runHeading').querySelectorAll('button').forEach(b=>b.onclick=()=>{unfollow();setWay(b.dataset.heading);say('Your lane runs '+headingWords[heading].toLowerCase()+', the way you picked.')});
 on('runCompass',useCompass);
 // Driving on the left, the left wheel path is beside the road edge in both
 // directions. Each stop runs from the outermost spot across to the other side.
 function read(){
  return {road:$('runRoad').value.trim(),lot:$('runLot').value.trim(),project:$('runProject').value.trim(),surface:$('runSurface').value.trim(),heading,edge:'L',diff:$('runDiff').checked,centre:$('runCentre').checked,alternate:false,shoulders:[],sections:[{...roadValues(heading),first:0,last:Number.MAX_SAFE_INTEGER}],start:0,end:999999,step:1,quick:!$('planned').checked}
 }
 function show(){
  resetWarnings();
  const p=read(),a=p.heading;
  const group=routeOrder(p,0).map(s=>{
   const name=s.side==='A'?'Your side':'Other side';
   return a?s:{...s,direction:name,position:s.position.replace(s.direction,name)}
  });
  $('runHint').textContent='Start on the '+(a?a+' ':'')+(group[0].path==='S'?'shoulder':'left wheel path')+', the outermost spot.';
  $('plannedFields').hidden=p.quick;$('kmBox').hidden=!p.quick;$('kmMore').hidden=$('kmStart').value.trim()==='';
  // A fault in the drawing must never keep a project from starting.
  try{$('runPreview').innerHTML=routeMap(group,{slot:group[0]})}catch(e){console.error('Drawing',e);$('runPreview').innerHTML=''}
  $('setOut').textContent=setOutText(p,group.length);
  $('runStartBtn').textContent=a?'Start · your lane runs '+headingWords[a].toLowerCase():'Choose the direction to start'
 }
 kmWire();$('simpleRun').oninput=show;show();useCompass();
 on('runStartBtn',()=>{
  resetWarnings();
  try{
   const p=read();
   if(!p.road)runFieldError('runRoad','Enter the road name.');
   if(!$('runTester').value.trim())runFieldError('runTester','Enter who does the tests.');
   if(!$('runStone').value)runFieldError('runStone','Choose the stone size in the road now.');
   if(!p.heading)runFieldError('runHeading','Choose the way your lane runs, facing the way the traffic goes.');
   if(!p.quick){
    p.start=runMetres('runStart','Enter the starting chainage.');
    p.end=runMetres('runEnd','Enter the last test chainage.');
    p.step=p.start===p.end&&$('runGap').value===''?1:runMetres('runGap','Enter the distance between stops.');
    if(p.step<=0)runFieldError('runGap','Spacing must be greater than zero.')
   }
   else p.km=$('kmStart').value.trim()?{dir:kmRead(),marks:{0:runMetres('kmStart','')/1000}}:{dir:1,marks:{0:0},zero:true};
   checkPlan(p);
   const same=routeStore.plans.find(r=>!r.closed&&['road','project','lot','start','end','step','heading','edge','diff','alternate','quick'].every(k=>p[k]===r[k])&&p.centre===!!r.centre&&(!p.km||p.km.zero||p.km.marks[0]===r.km?.marks[0])&&layoutSame(p.sections[0],r.sections?.[0]));
   if(same&&routeCursor(same,records).slot){
    const guide=guideRead('run');
    const stone=$('runStone').value,head=runHead();
    confirmM('This project already exists',runSummary(same)+'. Resume at the next unfinished photo, or cancel and use a different lot.','Resume',()=>{guideKeep(same,guide);runKeep(same,stone,head);try{routeUse(same)}catch(e){toast(e.message)}});return
   }
   const guide=guideRead('run'),stone=$('runStone').value,head=runHead(),tester=$('runTester').value.trim();
   const start=()=>{guideKeep(p,guide);runKeep(p,stone,head);persist('tester',tester);testerSet(pref('tester'));initials();routeUse({...p,id:crypto.randomUUID().toUpperCase()})};
   // The same road again: two runs would both start at Stop 1.
   const plain=x=>String(x??'').trim().toLowerCase().replace(/\s+/g,' '),again=p.quick&&routeStore.plans.find(r=>r.quick&&['road','project','lot'].every(k=>plain(r[k])===plain(p[k]))&&records.some(x=>x.m.route?.id===r.id));
   if(!again)return start();
   const n=new Set(records.filter(x=>x.m.route?.id===again.id).map(x=>x.m.route.station)).size;
   modal('Carry on '+again.road+'?','<div class="runBox"><p>This road already has '+n+' stop'+(n===1?'':'s')+'. Carry on, and the stop numbers and the chainage go on from there. Its lanes and direction stay as they were.</p><button class="btn primary full" id="againOn">Carry on this road</button><button class="btn full" id="againNew">Start it again from Stop 1</button></div>');
   on('againOn',()=>{closeM();try{guideKeep(again,guide);runKeep(again,stone,head);persist('tester',tester);testerSet(pref('tester'));initials();again.closed?carryOn(again):routeUse(again)}catch(e){toast(e.message)}});
   on('againNew',()=>{closeM();try{start()}catch(e){toast(e.message)}})
  }catch(e){if(!$('body').querySelector('.fieldWarn'))routeError(e)}
 })
 $('modal').scrollTop=0
}
// The heading of the Excel form, kept for this road. An empty box is left for the
// list to ask, so it never hides a value the app knows.
const runHead=()=>Object.fromEntries([['customer','Customer'],['job','Contract'],['mould','Mould'],['ruler','Ruler']].map(([k,id])=>[k,$('run'+id).value.trim()]).filter(x=>x[1]));
function runKeep(p,stone,head){
 const all=listSettings(),key=jobKey({fields:p}),{job,...last}=head;
 stoneKeep(stoneKeyOf(p),stone,'');
 persist(listPref,JSON.stringify({...all,last:{...all.last,...last},jobs:{...all.jobs,[key]:{...all.jobs?.[key],...head}}}))
}
const stoneNow=()=>{const p=routeActive(),key=p?stoneKeyOf(p):stoneKey();return key?stoneDefault(key):stoneUnnamed.value};
const stoneNext=()=>{const v=stoneNow();return v?stoneText(v)+(stoneSize(v)?' stone':''):''};
// The new layout from the next patch on. When the stop is half done and the
// change would move a saved patch, it starts at the next stop instead.
function layoutFrom(p,slot,values,done){
 const at=routeCh(p,slot.station),gone=x=>Math.abs(x-p.start),extra=extraStop(p,slot.station),last=routeStations(p)-1;let problem;
 const from=extra?1+Math.floor(gone(at)/p.step):slot.station;
 for(const later of [false,true]){
  const next=cp(p),first=later&&!extra?from+1:from;
  if(first<=last)(next.sections??=[]).push({first,last,...values});
  let stops=first<=last;
  for(const x of next.extra||[])if(later?gone(x.ch)>gone(at):gone(x.ch)>=gone(at)){Object.assign(x,values);stops=true}
  if(!stops)break;
  try{
   checkPlan(next);checkLayoutEdit(p,next,done,first,last);
   if(extra&&!later)checkLayoutEdit(p,next,[...done].filter(k=>+k.split('-')[0]===slot.station),0,last);
   return {next,later}
  }catch(e){problem=e}
 }
 throw problem&&!/move a saved patch/.test(problem.message)?problem:Error('This is the last stop and part of it is already tested, so its lanes stay as they are.')
}
// The two things that change along a road. Saved patches keep what they had.
function changeSheet(done){
 if(busy)return;
 const p=routeActive(),slot=p&&routeProgress?.slot,layout=slot&&roadLayout(p,slot.station),was=stoneNow();let stone=was;
 modal(slot?'Change stone or lanes':'Change stone size','<div class="runBox" id="changeBox"><p>Used from the next patch on. Saved patches stay as they are.</p><h3 class="layoutTitle">Existing road stone, mm</h3>'+stoneButtons()+'<div id="stoneType" hidden><div class="skipGrid">'+stoneOthers.map(t=>'<button type="button" class="btn" data-stone="'+t+'">'+t+'</button>').join('')+'</div></div>'+
 (slot?'<h3 class="layoutTitle">Lanes &amp; shoulders</h3>'+roadFields(layout)+'<p id="changeFrom" role="status"></p>'+(p.quick?'<button type="button" class="btn full" id="changeKm">Set the chainage</button>':''):'')+'<p id="runError" role="alert"></p><div class="runBar"><button class="btn primary full" id="changeSave">Use from the next patch</button></div></div>');
 const picks=[...$('body').querySelectorAll('[data-stone]')],paint=()=>picks.forEach(b=>b.setAttribute('aria-pressed',b.dataset.stone===stone));paint();
 for(const b of picks)b.onclick=()=>{stone=b.dataset.stone;paint()};
 $('stoneType').hidden=!stoneOthers.includes(stone);on('stoneOther',()=>{$('stoneType').hidden=false;$('stoneType').scrollIntoView({block:'nearest'})});
 const plan=()=>{const values=roadValues(p.heading);return layoutSame(values,layout)?null:layoutFrom(p,slot,values,routeProgress.done)};
 const look=()=>{
  if(!slot)return;$('runError').textContent='';let change=null;
  try{change=plan()}catch(e){$('changeFrom').textContent=e.message;return}
  $('changeFrom').textContent=!change?'':change.later?'This stop is partly done, so the new lanes start at the next stop.':'The new lanes start at this stop, with the next patch.'
 };
 $('changeBox').onchange=look;look();
 if($('changeKm'))on('changeKm',()=>kmSheet(done));
 on('changeSave',()=>{
  try{
   const change=slot&&plan();
   if(change)routeEdit(q=>{for(const k of ['sections','extra'])if(change.next[k])q[k]=change.next[k]});
   if(stone!==was){const key=p?stoneKeyOf(p):stoneKey();if(key)stoneKeep(key,stone,'');else stoneUnnamed={value:stone,used:false}}
   closeM();if(!recordId)stoneShow();done();if(stoneHeld)toast('The phone is full, so this stone size is only kept until the app is closed. Free some space.')
  }catch(e){routeError(e)}
 })
}
function checkLayoutEdit(p,next,done,first,last){
 for(const key of done){
  const idx=+key.split('-')[0];if(idx<extraBase&&(idx<first||idx>last))continue;
  const before=routeOrder(p,idx).find(slot=>slot.key===key),after=routeOrder(next,idx).find(slot=>slot.key===key);
  if(!after||before?.position!==after.position||before?.number!==after.number)
   throw Error('This would move a saved patch. Choose a range starting at the next stop.')
 }
}
function routeShoulders(){
 if(dirty&&!m.sample)return toast('Save this test or return home first.');
 const p=routeActive(),s=routeProgress?.slot;
 if(!p||!s)return;
 // An extra stop keeps its own layout. Planned stops change from the next one on.
 const extra=extraStop(p,s.station),mm=routeCh(p,s.station),quick=p.quick,layout=roadLayout(p,s.station);
 const start=extra?1+Math.floor(Math.abs(mm-p.start)/p.step):s.station;
 const val=quick?start+1:s.chain;
 modal('Lanes & shoulders','<div class="runBox" id="adjustLayout"><p>'+esc(p.road)+' · '+stationText(s)+'</p>'+roadFields(layout)+
 '<label>Apply changes to<select id="area"><option value="here">This stop only</option><option value="rest">From here on</option><option value="range">A range of '+(quick?'stops':'chainages')+'</option></select></label>'+
 '<div class="runGrid" id="areaRange" hidden>'+['From','To'].map(k=>'<label>'+k+(quick?' stop':' CH (m)')+'<input type="number" step="any" value="'+val+'" id="range'+k+'"></label>').join('')+'</div>'+
 '<div id="areaPreview"></div><p id="crossHint"></p><p id="runError" role="alert"></p><button id="areaSave" class="btn primary full">Apply layout</button></div>');
 function preview(){
  resetWarnings();$('areaRange').hidden=$('area').value!=='range';
  const from=$('area').value==='range'?$('rangeFrom').value:'';
  const offset=quick?Number(from)-1:routeMM(from)===p.end?routeStations(p)-1:(routeMM(from)-p.start)*(p.end>=p.start?1:-1)/p.step;
  const at=from!==''&&offset>=start&&offset<routeStations(p)?Math.floor(offset):start;
  const rule={...roadValues(p.heading),first:at,last:at};
  const demo={...p,sections:[rule]};
  const group=routeOrder(demo,at);
  $('crossHint').textContent=group.length+' photos. '+centreHint(group);
  $('areaPreview').innerHTML=routeMap(group,extra?{slot:group[0]}:{done:routeProgress.done,slot:group.find(x=>!routeProgress.done.has(x.key))});centreFocus('areaPreview')
 }
 $('adjustLayout').oninput=preview;preview();
 on('areaSave',()=>{
  resetWarnings();
  try{
   let first=start,last=start,from=mm,to=mm;
   const within=x=>Math.min(from,to)<=x.ch&&x.ch<=Math.max(from,to)&&Math.abs(x.ch-p.start)>=Math.abs(mm-p.start);
   if($('area').value==='rest'){last=routeStations(p)-1;to=p.end}
   if($('area').value==='range'){
    const marks=['rangeFrom','rangeTo'].map(id=>runMetres(id,quick?'Enter a stop number.':'Enter chainage in metres.'));
    [from,to]=marks;
    const nums=['rangeFrom','rangeTo'].map((id,i)=>{
     const mm=marks[i];
     if(!quick&&(mm-p.end)*(p.end>=p.start?1:-1)>0)runFieldError(id,'Outside this run. It ends at CH '+routeMetres(p.end)+'.');
     if(quick&&mm%1000)runFieldError(id,'Use a whole stop number.');
     const v=quick?mm/1000-1:mm===p.end?routeStations(p)-1:(mm-p.start)*(p.end>=p.start?1:-1)/p.step;
     if(v<0||v>routeStations(p)-1)runFieldError(id,'Outside this run.');
     return v
    });
    first=Math.ceil(Math.min(...nums));last=Math.floor(Math.max(...nums));
    if(first>last&&!p.extra?.some(within))throw Error('No stops in this range.')
   }
   if(first<start)throw Error('Choose this stop or an upcoming stop.');
   const next=cp(p),values=roadValues(p.heading);
   if(first<=last&&!(extra&&$('area').value==='here'))(next.sections??=[]).push({first,last,...values});
   if(!quick)for(const x of next.extra||[])if(within(x))Object.assign(x,values);
   checkPlan(next);
   checkLayoutEdit(p,next,routeProgress.done,first,last);
   routeUse(next)
  }catch(e){if(!$('body').querySelector('.fieldWarn'))routeError(e)}
 })
}
on('routeMore',()=>routeSheet());
$('routeStrip').onclick=e=>{const key=e.target.closest?.('[data-key]')?.dataset.key;if(!key||busy||dirty&&!m.sample)return;try{if(key!==routeProgress.slot?.key&&routePickSpot(key))toast('Next: '+routeLine(routeProgress.slot))}catch(x){toast(x.message)}};
on('projectStart',()=>{if(busy||!routeReady)return toast('Wait for saved readings to load.');routeForm()});on('routeSetup',routeMenu);on('routeOptions',routeMenu);on('routeShoulder',routeShoulders);on('runTurn',roadDone);on('cardDay',()=>{if(cardFree())finishDay()});
routePaint();
