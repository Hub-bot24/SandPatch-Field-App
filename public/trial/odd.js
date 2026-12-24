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
 return n<oddPeers?null:{name:here.name,near,n,low:d[0],high:d[n-1],ratio:oddWidth(d),middle:n%2?d[(n-1)/2]:(d[n/2-1]+d[n/2])/2}
}
// Away from its neighbours: 1 deeper, -1 shallower, 0 not.
function oddSide(row,rows){
 const depth=values(row.m).depth,g=depth&&oddNeighbours(row,rows);
 if(!g||!oddLimit(depth,g.middle,g.ratio))return 0;
 // Inside the neighbours' own range, or close to one at the last stop, the
 // surface has changed and the reading is no surprise.
 if(depth>=g.low&&depth<=g.high)return 0;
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
// Asked once for a test. A second save is his answer, whatever it says.
const oddAsked=new Set();
function oddCheck(row,old){
 if(oddAsked.has(row.id)||old&&values(old.m).depth===values(row.m).depth)return '';
 let text='';try{text=oddReading(row,records)||''}catch(e){console.error(e)}
 if(text)oddAsked.add(row.id);
 return text
}
function oddShow(row,text){
 $('outOdd').hidden=!text;if(!text)return;
 outcome.className='passed odd';$('outTitle').textContent='Saved. Please check it';$('outOdd').textContent=text;
 $('outRuler').hidden=false;$('outRuler').textContent=values(row.m).hand?'Check my 4 readings':'Check it with a ruler';
 $('outRuler').onclick=()=>{outcome.close();typeDiameters(true,true)}
}
