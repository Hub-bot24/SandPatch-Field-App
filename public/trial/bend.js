'use strict';
// Roads bend, so the way a lane runs changes along a run. A lane keeps the name it
// had at the start, because every saved spot is known by it. What is worked out
// here, from the GPS of the stops, is the way that same lane runs at each stop.
// Nothing here is stored: it is read again from the saved tests every time.
const bendNames=['N','NE','E','SE','S','SW','W','NW'];
const turnOf=(a,b)=>((a-b)%360+540)%360-180;
const bendBack=d=>bendNames[(bendNames.indexOf(d)+4)%8];
function bendFix(r){const g=r.m.gps;return !g?.shared&&Number.isFinite(g?.lat)&&Number.isFinite(g?.lon)&&g.acc>0&&g.acc<=20?g:null}
// From one stop to the next, in metres. The same spot at both stops is best, as
// spots across a wide road would tilt a short leg.
function bendLeg(a,b){
 const both=[...a.spots.keys()].filter(k=>b.spots.has(k)),mid=s=>{const all=[...s.spots.values()],mean=k=>all.reduce((t,g)=>t+g[k],0)/all.length;return {lat:mean('lat'),lon:mean('lon'),acc:Math.max(...all.map(g=>g.acc))}};
 const pairs=both.length?both.map(k=>[a.spots.get(k),b.spots.get(k)]):[[mid(a),mid(b)]],rad=Math.PI/180;
 let x=0,y=0,acc=0;
 for(const [p,q] of pairs){x+=(q.lon-p.lon)*Math.cos((p.lat+q.lat)/2*rad);y+=q.lat-p.lat;acc=Math.max(acc,Math.hypot(p.acc,q.acc))}
 const n=pairs.length;
 return {at:Math.atan2(x,y)/rad,metres:6371000*rad*Math.hypot(x,y)/n,acc:acc+(both.length?0:4)}
}
const middle=(a,b)=>a+turnOf(b,a)/2;
// The heading of the first side at every stop of one run: {name, sure}. `back` says
// which stops were reached going back: the lanes keep their direction there.
function bendStops(id,rows,gone=[],back=()=>false){
 const stops=new Map();let start='';
 for(const r of rows){
  const s=r.m.route;if(!s||s.id!==id||r.m.sample)continue;
  start||=s.side==='B'?bendBack(s.direction):s.direction;
  if(!stops.has(s.station))stops.set(s.station,{station:s.station,along:s.chain===''||s.chain==null?s.station:+s.chain,spots:new Map()});
  const g=bendFix(r);if(g)stops.get(s.station).spots.set(s.key.slice(s.key.indexOf('-')),g)
 }
 // Stops whose tests are no longer on the phone still show the way the road runs.
 for(const [station,g] of gone){const s=stops.get(station);if(s?.spots.size)continue;stops.set(station,{station,along:g.chain===''||g.chain==null?station:+g.chain,spots:new Map([['gone',g]])})}
 // A planned run can go down in chainage. The stops go in the order they are driven.
 const set=[...stops.values()].filter(s=>!(s.station>=(typeof extraBase==='number'?extraBase:Infinity))).sort((a,b)=>a.station-b.station),down=set.length>1&&set.at(-1).along<set[0].along?-1:1;
 const out=new Map(),list=[...stops.values()].sort((a,b)=>down*(a.along-b.along));
 if(!bendNames.includes(start))return out;
 // Stops far enough apart for their GPS to show a direction, within about 14 degrees.
 const marks=[];
 for(const s of list)if(s.spots.size){
  const last=marks.at(-1);if(!last){marks.push({s});continue}
  const leg=bendLeg(last.s,s);if(leg.metres>=Math.max(20,4*leg.acc)){if(back(s.station))leg.at+=180;marks.push({s,leg})}
 }
 // Stops can be done with the first lane or against it. The compass at the first
 // stop tells which, unless the road turns a corner straight after it.
 let way=0,name=start,was=null;
 const first=marks[1]&&Math.abs(turnOf(marks[1].leg.at,45*bendNames.indexOf(start)));
 if(marks[1])way=first<70?1:first>110?-1:0;
 const at=leg=>leg&&(way<0?leg.at+180:leg.at),found=new Map();
 marks.forEach((mark,i)=>{
  const back=at(mark.leg),on=at(marks[i+1]?.leg);
  if(!i)return void found.set(mark.s.station,{name,sure:true});
  if(!way)return void found.set(mark.s.station,{name,sure:false});
  const turned=on===undefined?was===null?0:Math.abs(turnOf(back,was)):Math.abs(turnOf(on,back)),here=on===undefined?back:middle(back,on);
  was=back;
  // A road along the edge between two names must not flip from stop to stop.
  if(Math.abs(turnOf(here,45*bendNames.indexOf(name)))>30)name=bendNames[Math.round((here%360+360)%360/45)%8];
  found.set(mark.s.station,{name,sure:turned<=60})
 });
 // A stop without a clear GPS of its own lies between its neighbours.
 let before={name:start,sure:true},any=!!marks.length;
 list.forEach((s,i)=>{
  const own=found.get(s.station);
  if(own)before=own;
  else{
   const next=list.slice(i+1).map(x=>found.get(x.station)).find(Boolean);
   out.set(s.station,{name:before.name,sure:before.sure&&(!any||!i||(next?next.name===before.name:!!s.spots.size)),blind:!s.spots.size});return
  }
  out.set(s.station,own)
 });
 return out
}
let bendSeen={rows:null,runs:new Map()};
function bendAt(slot){
 if(!slot?.id||typeof records==='undefined')return null;
 if(bendSeen.rows!==records)bendSeen={rows:records,runs:new Map()};
 if(!bendSeen.runs.has(slot.id))bendSeen.runs.set(slot.id,bendStops(slot.id,records,typeof goneStops==='function'?goneStops(routeStore.plans.find(p=>p.id===slot.id)):[],s=>{const p=typeof kmRun==='function'&&routeStore.plans.find(p=>p.id===slot.id);return !!p&&!!kmRun(p).get(s)?.back}));
 const run=bendSeen.runs.get(slot.id),own=run.get(slot.station);
 if(own)return own;
 // The next stop has no test yet. The road runs on from the last one.
 const last=[...run].filter(([i])=>i<slot.station).sort((a,b)=>b[0]-a[0])[0]?.[1];
 return last?{name:last.name,sure:true}:null
}
// The way this lane runs at this stop, such as E for the lane that started as N.
function laneWay(slot){
 const here=bendAt(slot);if(!here)return slot.direction;
 return slot.side==='B'?bendBack(here.name):here.name
}
const laneSure=slot=>bendAt(slot)?.sure!==false;
// On the drawing a stop still waiting for its first GPS is not called unsure yet.
const laneAsk=slot=>!laneSure(slot)&&!bendAt(slot).blind;
// How a spot is shown. The name it is stored under stays as it was.
const spotShown=slot=>slot.side==='M'?slot.position:slot.position.replace(slot.direction+' · ',laneWay(slot)+' · ');
// For the Excel files: said once, for the stops it is about.
function bendNotes(rows){
 const say=new Map(),unsure=new Set();
 for(const r of rows){
  const s=r.m.route;if(!s)continue;
  const ch=typeof slotChain==='function'?slotChain(s):s.chain,stop=ch===''?'Stop '+(s.station+1):'CH '+ch,way=laneWay(s);
  if(!laneSure(s))unsure.add(stop);
  if(way!==s.direction&&s.side!=='M'){const k='The lane that starts as '+s.direction+' runs '+way+' at ';if(!say.has(k))say.set(k,new Set());say.get(k).add(stop)}
 }
 return [...[...say].map(([k,v])=>'Direction: the road bends. '+k+[...v].join(', ')+'.'),...(unsure.size?['Direction: not sure from the GPS at '+[...unsure].join(', ')+'. Check it.']:[])]
}
