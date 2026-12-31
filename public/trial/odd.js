'use strict';
// Ask for a second look at a reading that stands well apart from comparable
// patches nearby, while the tester is still there. It never blocks a save and
// never changes a reading.
//
// These limits are this app's own choice. They are NOT from Part 4K, TN175 or a
// test method, and a reading inside them is not proven right. They are wide so
// the question stays rare: real seals vary a lot from spot to spot, while the
// mistakes worth catching (wrong sand volume, a mistyped diameter, sand left in
// the tube) usually move the depth by half or more. tests/odd.cjs measures both.
const oddRatio=1.6;    // times deeper or shallower than the middle neighbour
const oddGap=.3;       // and at least this many mm, or smooth surfaces nag
const oddUsual=.15;    // usual scatter between like patches, until the road shows its own
const oddTimes=3.2;    // a road that varies more than that gets a wider limit
const oddPeers=3;      // fewer neighbours than this say too little
const oddNearest=6;    // compare with the closest few only
const oddReach=2000;   // metres along the road
const oddStops=4;      // the same for numbered stops, which have no chainage
const oddAcross=1.25;  // largest to smallest diameter, as for typed readings
const oddSame=.01;      // two photos of one patch have outlines within 1% of each other
const oddClean=s=>String(s??'').trim().replace(/\s+/g,' ').toLowerCase();
// Like with like: same road, stone size, lane, and part of the lane. The two
// wheel paths of one lane count together. Shoulders and the strip between the
// wheel paths are only ever compared with their own kind.
function oddPlace(r){
 const s=r.m.route,f=r.fields,road=oddClean(f.road);
 if(!road)return null;
 let spot;
 if(s)spot=[f.direction,s.side,s.path==='S'||s.path==='C'?0:s.lane,'LR'.includes(s.path)?'wheel path':s.path];
 else if(r.m.position){
  const bits=r.m.position.split(' · '),path=bits.at(-1);
  spot=['','',bits.length>1?bits[0]:'',/WP$/.test(path)?'wheel path':path]
 }else return null;
 const quick=s&&s.chain==='',chain=f.chain===''||f.chain==null?NaN:+f.chain;
 if(!quick&&!Number.isFinite(chain))return null;
 return {key:JSON.stringify([road,oddClean(f.project),f.stone||'',spot,quick?s.id:'']),at:quick?s.station:chain,quick,
  name:spot[3]==='wheel path'?'in the wheel paths':spot[3]==='S'||/^SH$|shoulder/i.test(spot[3])?'on the shoulder':spot[3]==='C'?'on the centre line':'between the wheel paths'}
}
const oddLimit=(a,b,ratio)=>Math.max(a,b)>=ratio*Math.min(a,b)&&Math.abs(a-b)>=oddGap;
// Depths vary in proportion, so the scatter is taken on their logarithms. The
// usual scatter counts as four readings, so a few patches cannot swing it far.
function oddWidth(d){
 const logs=d.map(Math.log),n=d.length,mean=logs.reduce((a,b)=>a+b)/n;
 const scatter=Math.sqrt((4*oddUsual**2+logs.reduce((a,b)=>a+(b-mean)**2,0))/(3+n));
 return Math.max(oddRatio,Math.exp(oddTimes*scatter*Math.sqrt(1+1/n)))
}
// Working out a depth takes far longer than anything else here, and one Excel
// file asks for each many times. A saved test is replaced when it is changed.
const oddSizes=new WeakMap();
function oddSize(r){if(!oddSizes.has(r)){const {depth,mean}=values(r.m);oddSizes.set(r,{depth,mean})}return oddSizes.get(r)}
const oddDepth=r=>oddSize(r).depth;
function oddNeighbours(row,rows){
 const here=oddPlace(row);if(!here)return null;
 const peers=[];
 for(const r of rows){
  if(r.id===row.id||r.m.sample)continue;
  const p=oddPlace(r);if(p?.key!==here.key)continue;
  const depth=oddDepth(r),far=Math.abs(p.at-here.at);
  if(depth&&far<=(here.quick?oddStops:oddReach))peers.push({depth,far,time:r.time})
 }
 peers.sort((a,b)=>a.far-b.far||b.time-a.time);
 const near=peers.slice(0,oddNearest),d=near.map(p=>p.depth).sort((a,b)=>a-b),n=d.length;
 if(n<oddPeers)return null;
 const middle=n%2?d[(n-1)/2]:(d[n/2-1]+d[n/2])/2;
 // One neighbour that stands apart by itself, such as a bad early reading, must
 // not make the next bad one look usual, nor widen the limit.
 const away=v=>Math.abs(Math.log(v/middle)),at=away(d[0])>away(d[n-1])?0:n-1,rest=d.filter((_,i)=>i!==at);
 const alone=oddLimit(d[at],middle,oddRatio)&&rest.every(v=>Math.max(v,d[at])>=1.25*Math.min(v,d[at])),like=alone?rest:d;
 return {name:here.name,near,n,low:d[0],high:d[n-1],from:like[0],to:like[like.length-1],ratio:oddWidth(like),middle}
}
// Away from its neighbours: 1 deeper, -1 shallower, 0 not.
function oddSide(row,rows){
 const depth=oddDepth(row),g=depth&&oddNeighbours(row,rows);
 if(!g||!oddLimit(depth,g.middle,g.ratio))return 0;
 // Inside the neighbours' own range, or close to one at the last stop, the
 // surface has changed and the reading is no surprise.
 if(depth>=g.from&&depth<=g.to)return 0;
 if(g.near.some(p=>p.far===g.near[0].far&&Math.max(depth,p.depth)<1.25*Math.min(depth,p.depth)))return 0;
 return depth>g.middle?1:-1
}
function oddReading(row,rows){
 const v=values(row.m);if(!v.depth||row.m.sample)return null;
 const side=oddSide(row,rows);
 // If another patch at this stop is out the same way, the seal itself is
 // different here. One question per stop is enough.
 const s=row.m.route,same=r=>r.id!==row.id&&!r.m.sample&&(s?r.m.route?.id===s.id&&r.m.route.station===s.station:!r.m.route&&row.fields.chain!==''&&oddClean(r.fields.road)===oddClean(row.fields.road)&&oddClean(r.fields.project)===oddClean(row.fields.project)&&+r.fields.chain===+row.fields.chain&&r.fields.chain!=='');
 if(side&&!rows.some(r=>same(r)&&oddSide(r,rows.filter(x=>x.id!==row.id))===side)){
  const g=oddNeighbours(row,rows),low=format(g.low,2),high=format(g.high,2);
  return 'Much '+(side>0?'deeper':'shallower')+' than the '+g.n+' nearest patches '+g.name+' ('+(low===high?low:low+' to '+high)+' mm). Check the sand volume, the edge of the sand and the diameters.'
 }
 // Typed readings this far apart were already questioned as they were entered.
 const low=Math.min(...v.ds),high=Math.max(...v.ds);
 if(!v.hand&&high>low*oddAcross)return 'The four diameters run from '+format(low,0)+' to '+format(high,0)+' mm. Check that the sand is spread in a circle and the photo found its edge.';
 return null
}
// The same patch saved twice, however long ago today. The camera only asks about
// the last one. Tests known to be apart on the ground are never compared.
const oddRings=r=>(r.m.burst?.rows||[]).filter(x=>x.ds&&x.ring?.length).map(x=>x.ring);
function oddTwin(row,rows){
 const mine=oddRings(row),mean=oddSize(row).mean;if(!mine.length||!mean)return null;
 return rows.find(r=>{
  if(r.id===row.id||r.m.sample||r.time>=row.time||row.time-r.time>432e5)return false;
  const was=oddSize(r).mean,a=row.m.gps?.shared?null:row.m.gps,b=r.m.gps?.shared?null:r.m.gps;if(!was||Math.abs(was/mean-1)>.015)return false;
  if(a?.acc&&b?.acc&&groundGap(a,b)>a.acc+b.acc+20)return false;
  return oddRings(r).some(x=>mine.some(y=>x.length===y.length&&ringGap(x,y)<oddSame))
 })||null
}
const oddTwinText=r=>'Looks like the same patch as '+testName(r)+'. If it is, delete one of them in Register.';
// Where the method itself is weak. 50 mL is little sand for a rough road: Main
// Roads WA 311.1 wants a patch of at least 170 mm, and more sand below that.
function sandNotes(row){
 const v=values(row.m);if(!v.depth)return [];
 return [sandWords(row.m),
  v.depth<.3?'Under 0.3 mm, smoother than this test is meant for. Judge the texture by eye.':v.depth<.5?'Very smooth, so judge the texture by eye as well.':'',
  v.mean<170&&row.m.vol<=50?'Under 170 mm across, so '+row.m.vol+' mL is little sand here and the depth is less certain.':''].filter(Boolean)
}
// The tests that can matter to one test, so that a road with thousands of patches
// is not gone through from end to end for each of them. The checks themselves
// decide as before: `near` holds every test within reach along the road, `today`
// every one within half a day on that road, `stops` all that routeFar looks at.
function oddCloseBy(real){
 const add=(map,key,i)=>map.has(key)?map.get(key).push(i):map.set(key,[i]),along=new Map(),roads=new Map(),runs=new Map(),planned=new Map(),ground=new Map();
 const where=r=>{const s=r.m.route,ch=r.fields.chain;return s?.chain===''?[s.id,s.station,oddStops,1]:ch===''||ch==null||!Number.isFinite(+ch)?null:['',+ch,oddReach,oddReach]};
 const cell=(road,at,n)=>JSON.stringify([road,at[0],n]);
 real.forEach((r,i)=>{
  const road=oddClean(r.fields.road),at=where(r),s=r.m.route;add(roads,road,i);
  if(at)add(along,cell(road,at,Math.floor(at[1]/at[3])),i);
  if(s)add(runs,JSON.stringify([road,s.id,s.station]),i);
  if(s&&s.chain!==''){if(!planned.has(road))planned.set(road,new Map());add(planned.get(road),+s.chain,i)}
  const g=r.m.gps;if(g)add(ground,cell(road,[Math.floor(g.lat/6e-4)],Math.floor(g.lon/6e-4)),i)
 });
 const chains=new Map([...planned].map(([road,at])=>[road,[...at.keys()].sort((a,b)=>a-b)]));
 const beside=(g,road,out)=>{
  const y=Math.floor(g.lat/6e-4),x=Math.floor(g.lon/6e-4);
  for(let j=-1;j<2;j++)for(let k=-1;k<2;k++)for(const i of ground.get(cell(road,[y+j],x+k))||[])if(real[i].m.route)out.add(i);
  return [...out]
 };
 // routeFar goes by the four nearest stops with a usable GPS, and by any test
 // taken within 30 m. So only those tests are handed to it.
 const reach=(r,road)=>{
  const s=r.m.route,g=r.m.gps,out=new Set(runs.get(JSON.stringify([road,s.id,s.station]))),all=chains.get(road),at=planned.get(road);if(!g)return [];
  const usable=i=>{const x=real[i];return x.m.route.id===s.id&&x.m.route.key!==s.key&&x.m.gps?.acc<=100};
  let hi=0,lo=all.length;while(hi<lo){const mid=hi+lo>>1;if(all[mid]<+s.chain)hi=mid+1;else lo=mid}lo=hi-1;
  for(let n=0,far=Infinity;lo>=0||hi<all.length;){
   const down=lo<0?Infinity:s.chain-all[lo],up=hi<all.length?all[hi]-s.chain:Infinity,d=Math.min(down,up);if(d>far)break;
   const list=at.get(all[down<=up?lo--:hi++]);list.forEach(i=>out.add(i));if(list.some(usable)&&++n===5)far=d
  }
  return beside(g,road,out)
 };
 for(const list of roads.values())list.sort((a,b)=>real[a].time-real[b].time||a-b);
 const pick=list=>list.sort((a,b)=>a-b).map(i=>real[i]);
 return r=>{
  const road=oddClean(r.fields.road),at=where(r),s=r.m.route,near=[],today=[],all=roads.get(road)||[];
  if(at){const mid=Math.floor(at[1]/at[3]),n=Math.ceil(at[2]/at[3]);for(let k=mid-n;k<=mid+n;k++)near.push(...(along.get(cell(road,at,k))||[]))}
  let lo=0,hi=all.length;while(lo<hi){const mid=lo+hi>>1;if(real[all[mid]].time<r.time-432e5)lo=mid+1;else hi=mid}
  for(;lo<all.length&&real[all[lo]].time<r.time;lo++)today.push(all[lo]);
  return {near:pick(near),today:pick(today),stops:!s?[]:pick(!r.m.gps?[]:s.chain===''?beside(r.m.gps,road,new Set(runs.get(JSON.stringify([road,s.id,s.station])))):reach(r,road))}
 }
}
// What to check in each test, for the Excel files. The question asked on site is
// worked out again from the tests before it, then from all of them, which also
// finds a bad first reading that nothing could be compared with at the time.
function checkColumn(rows,all=records){
 const real=all.filter(r=>!r.m.sample),out=new Map();
 const close=oddCloseBy(real);
 for(const r of rows){
  if(r.m.sample||!oddDepth(r))continue;
  const {near,today,stops}=close(r),twin=oddTwin(r,today);
  const text=[oddReading(r,near.filter(x=>x.time<r.time))||oddReading(r,near),twin&&'Looks like the same patch as '+testName(twin)+'.',routeFar(r.m,stops)||typedFar(r),placeMissing(r).length&&'Not filled in: '+placeMissing(r).join(', ')+'.',!r.m.gps&&r.m.burst&&pref('autoGPS')!=='0'&&'No GPS on this test.',r.m.gps?.shared&&'The GPS is from another patch at this stop.',...sandNotes(r)].filter(Boolean).join(' ');
  if(text)out.set(r.id,text)
 }
 return out
}
// Asked once for a test. A second save is the answer, whatever it says.
const oddAsked=new Set(),oddTwins=new Map();
function oddCheck(row,old){
 if(oddAsked.has(row.id)||old&&values(old.m).depth===values(row.m).depth)return '';
 let text='';try{text=oddReading(row,records)||''}catch(e){console.error(e)}
 if(!text)try{const last=records.filter(r=>r.id!==row.id&&!r.m.sample).reduce((a,r)=>!a||r.time>a.time?r:a,null),twin=oddTwin(row,records.filter(r=>r!==last||row.time-r.time>6e5));if(twin)oddTwins.set(row.id,text=oddTwinText(twin))}catch(e){console.error(e)}
 if(text)oddAsked.add(row.id);
 return text
}
function oddShow(row,text){
 $('outOdd').hidden=!text;if(!text)return;
 outcome.className='passed odd';$('outTitle').textContent='Saved. Please check it';$('outOdd').textContent=text;
 if(oddTwins.get(row.id)===text){$('outRuler').hidden=true;return}
 $('outRuler').hidden=false;$('outRuler').textContent=values(row.m).hand?'Check my 4 readings':'Check it with a ruler';
 $('outRuler').onclick=()=>{outcome.close();typeDiameters(true,true)}
}
