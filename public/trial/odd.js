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
function oddNeighbours(row,rows){
 const here=oddPlace(row);if(!here)return null;
 const peers=[];
 for(const r of rows){
  if(r.id===row.id||r.m.sample)continue;
  const p=oddPlace(r);if(p?.key!==here.key)continue;
  const depth=values(r.m).depth,far=Math.abs(p.at-here.at);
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
 const depth=values(row.m).depth,g=depth&&oddNeighbours(row,rows);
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
 const mine=oddRings(row),mean=values(row.m).mean;if(!mine.length||!mean)return null;
 return rows.find(r=>{
  if(r.id===row.id||r.m.sample||r.time>=row.time||row.time-r.time>432e5)return false;
  const was=values(r.m).mean,a=row.m.gps?.shared?null:row.m.gps,b=r.m.gps?.shared?null:r.m.gps;if(!was||Math.abs(was/mean-1)>.015)return false;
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
// What to check in each test, for the Excel files. The question asked on site is
// worked out again from the tests before it, then from all of them, which also
// finds a bad first reading that nothing could be compared with at the time.
function checkColumn(rows,all=records){
 const real=all.filter(r=>!r.m.sample),out=new Map();
 for(const r of rows){
  if(r.m.sample||!values(r.m).depth)continue;
  const near=real.filter(x=>oddClean(x.fields.road)===oddClean(r.fields.road)),twin=oddTwin(r,near);
  const text=[oddReading(r,near.filter(x=>x.time<r.time))||oddReading(r,near),twin&&'Looks like the same patch as '+testName(twin)+'.',routeFar(r.m,near)||typedFar(r),placeMissing(r).length&&'Not filled in: '+placeMissing(r).join(', ')+'.',!r.m.gps&&r.m.burst&&pref('autoGPS')!=='0'&&'No GPS on this test.',r.m.gps?.shared&&'The GPS is from another patch at this stop.',...sandNotes(r)].filter(Boolean).join(' ');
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
