'use strict';
// Chainage from one known point. Each later stop adds the GPS distance from the
// stop before it, whatever that distance is. Numbered stops keep their number as
// their name; the chainage is worked out here, every time, from the saved tests.
// Without a known chainage the first stop is 0 and `zero` is set: the files then
// say that it was measured from the first stop. Older projects have no plan.km.
// plan.km={dir:1|-1, marks:{station: metres}, zero, ways:{station: 1|-1}, driven:[station]}. `ways` is
// for a direction changed at a later marker: the stops before it keep theirs.
const kmTurn=20,kmRound=10;
// One chosen for a stop before it was tested is `driven`: as it is driven there, so
// it turns round if that stop turns out to be on the way back.
const kmWay=(km,s,back=()=>false)=>{const k=Object.keys(km?.ways||{}).map(Number).sort((a,b)=>a-b).findLast(k=>k<=s);return k===undefined?km?.dir??1:km.ways[k]*(km.driven?.includes?.(k)&&back(k)?-1:1)};
const kmKnown=p=>!!p?.km&&Object.keys(p.km.marks).length>0;
// Where a stop is: the first patch there with a usable GPS, so the chainage does
// not move while the rest of the stop is done. If the others show that the first
// one was wrong, the one in the middle of them all is used instead.
function kmFixes(id,rows){
 const stops=new Map(),out=new Map();
 for(const r of rows){
  const s=r.m.route,g=r.m.gps;
  if(!s||s.id!==id||r.m.sample||g?.shared||!Number.isFinite(g?.lat)||!Number.isFinite(g?.lon)||!(g.acc>0&&g.acc<=30))continue;
  if(!stops.has(s.station))stops.set(s.station,[]);
  stops.get(s.station).push({lat:g.lat,lon:g.lon,acc:g.acc,date:String(r.fields.date||''),time:r.time})
 }
 for(const [station,all] of stops){
  all.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:a.time-b.time);
  const sum=f=>all.reduce((t,o)=>t+groundGap(f,o),0),first=all[0];
  const mid=all.length>2?all.reduce((a,b)=>sum(b)<sum(a)?b:a):all.reduce((a,b)=>b.acc<a.acc?b:a);
  out.set(station,groundGap(first,mid)>30+first.acc+mid.acc?mid:first)
 }
 return out
}
// Where a stop was whose tests are no longer on the phone, so that the chainages
// after it stay as they were. plan.gone={station:{lat, lon, acc, chain, keep}}. With
// `keep` its tests were exported and checked; without, the last one there was deleted,
// and a new test at that stop takes its place.
const goneStops=p=>Object.entries(p?.gone||{}).filter(([s,g])=>/^\d+$/.test(s)&&[g?.lat,g?.lon,g?.acc].every(Number.isFinite)).map(([s,g])=>[+s,g]);
function kmPlaces(p,rows){
 const out=kmFixes(p.id,rows);
 for(const [s,g] of goneStops(p))if(g.keep||!out.has(s))out.set(s,g);
 return out
}
// Writes that down in the plan before the tests go. Says whether the plan changed.
function kmKeep(p,rows,keep){
 const mine=records.filter(r=>r.m.route?.id===p.id&&!r.m.sample),ids=new Set(rows.map(r=>r.id)),left=kmFixes(p.id,mine.filter(r=>!ids.has(r.id))),was=kmPlaces(p,mine);let changed=false;
 for(const r of rows){
  const s=r.m.route;if(s?.id!==p.id||r.m.sample)continue;
  const g=was.get(s.station);if(!g||p.gone?.[s.station]?.keep||!keep&&left.has(s.station))continue;
  (p.gone??={})[s.station]={lat:g.lat,lon:g.lon,acc:g.acc,chain:s.chain,...(keep?{keep:true}:{})};changed=true
 }
 return changed
}
// {m, how:'mark'|'gps', bend, back, ask} for each stop. A straight line is short on
// a bend, so a stop is marked when the road turns before or after the way to it. A
// stop beside road already driven is counted back to that place. Turning round
// anywhere else can be a hairpin bend or going back, so `ask` is set until
// km.turns holds the answer: 1 the road turns, -1 went back.
const kmBeside=30;
function kmStops(km,fixes,stations){
 const out=new Map(),rad=Math.PI/180,legs=[],driven=[],along=new Map(),back=new Set(),ask=new Set(),turn=(a,b)=>Math.abs(((a-b)%360+540)%360-180);
 const all=[...new Set([...stations,...Object.keys(km.marks).map(Number)])].sort((a,b)=>a-b);
 // Where a place lies on a stretch between two stops: metres along it and beside it.
 const on=(d,f)=>{
  const k=6371000*rad,c=Math.cos(d.a.lat*rad),x=(d.b.lon-d.a.lon)*c*k,y=(d.b.lat-d.a.lat)*k,u=(f.lon-d.a.lon)*c*k,v=(f.lat-d.a.lat)*k,n=Math.hypot(x,y);
  return {at:(u*x+v*y)/n,off:Math.abs(u*y-v*x)/n,n}
 };
 let at=null,x=0,ahead=null,aside=null,rev=false,top=0;
 for(const s of all){
  const fix=fixes.get(s);if(!fix)continue;
  if(at){
   const metres=groundGap(at,fix),way=Math.atan2((fix.lon-at.lon)*Math.cos(fix.lat*rad),fix.lat-at.lat)/rad,off=ahead===null?0:turn(way,ahead);
   // Going back, a corner of the road is not a new bend: the stop is looked for on
   // road already driven, behind the last one.
   const behind=rev&&metres>15&&!km.turns?.[s]?driven.map(d=>({d,...on(d,fix)})).filter(h=>h.off<=kmBeside&&h.at>=-15&&h.at<=h.n+15).map(h=>h.d.x+h.at/h.n*(h.d.to-h.d.x)).filter(v=>v<x-5&&x-v<=metres*1.6+15).sort((a,b)=>Math.abs(x-a-metres)-Math.abs(x-b-metres))[0]:undefined;
   if(behind!==undefined){x=behind;back.add(s);aside=null}
   else if(metres<=50){
    // Between close stops a step to the side can be the GPS or the other lane. It is
    // a bend when it is far more than the GPS can be out, or the next step agrees.
    const bent=off>60&&off<=120&&(metres>25&&metres>=3*Math.hypot(at.acc||0,fix.acc||0)||metres>=15&&aside!==null&&turn(way,aside)<=45);
    const from=x;x+=off>60&&!bent?metres*Math.cos(off*rad):metres;if(metres>=15&&x>top)driven.push({a:at,b:fix,x:from,to:x});
    aside=off>60&&off<=120&&!bent&&metres>=15?way:null;
    if(bent){ahead=way;legs.push({s,way})}else if(metres>25&&off<=60)ahead=way;
    if(off>120&&metres>20)back.add(s)
   }
   else if(off>120){
    const hits=driven.map(d=>({d,...on(d,fix)})).filter(h=>h.off<=kmBeside).sort((a,b)=>a.off-b.off),hit=hits.find(h=>h.at>=-15&&h.at<=h.n+15),said=km.turns?.[s];
    if(hit&&!said){x=hit.d.x+hit.at/hit.n*(hit.d.to-hit.d.x);back.add(s)}
    else{
     // Straight back past the first stop is most likely going back.
     const way1=said||(hits.length?-1:1);if(!said)ask.add(s);
     x+=way1*metres;if(way1<0)back.add(s);else{ahead=way;legs.push({s,way})}
    }
   }else{const from=x;x+=metres;ahead=way;legs.push({s,way});driven.push({a:at,b:fix,x:from,to:x})}
  }
  if(at&&groundGap(at,fix)>15)rev=back.has(s);
  top=Math.max(top,x);along.set(s,x);at=fix
 }
 const marks=all.filter(s=>km.marks[s]!=null);
 for(const s of all){
  if(km.marks[s]!=null){out.set(s,{m:km.marks[s],how:'mark',bend:false,back:back.has(s)});continue}
  // Counted from the known chainage before it, or back from the first one. Where
  // that stop has no GPS there is nothing to measure from.
  const from=marks.findLast(k=>k<s)??marks[0];
  if(along.has(s)&&along.has(from))out.set(s,{m:km.marks[from]+kmWay(km,from,k=>back.has(k))*(along.get(s)-along.get(from)),how:'gps',bend:false,back:back.has(s),ask:ask.has(s)})
 }
 legs.forEach((leg,i)=>{
  const k=out.get(leg.s);
  if(k?.how==='gps')k.bend=[legs[i-1],legs[i+1]].some(o=>o&&turn(o.way,leg.way)>kmTurn)
 });
 return out
}
let kmSeen={};
function kmRun(p){
 if(!kmKnown(p))return new Map();
 if(kmSeen.rows!==records||kmSeen.km!==p.km||kmSeen.gone!==p.gone){
  const mine=records.filter(r=>r.m.route?.id===p.id&&!r.m.sample);
  const at=kmPlaces(p,mine);kmSeen={rows:records,km:p.km,gone:p.gone,id:p.id,run:kmStops(p.km,at,[...at.keys(),...mine.map(r=>r.m.route.station)])}
 }
 return kmSeen.run
}
const kmPlan=s=>s&&s.chain===''&&typeof records!=='undefined'?routeStore.plans.find(p=>p.id===s.id):null;
const kmAt=s=>{const p=kmPlan(s);return p?kmRun(p).get(s.station)||null:null};
// GPS puts a stop within some metres, so what is counted from it is given to 10 m.
const kmShown=k=>k.how==='mark'?+k.m.toFixed(3):Math.round(k.m/kmRound)*kmRound+0;
// The chainage of a stop for the screens and the files, or '' when it is not known.
function chainShown(s){if(!s)return '';if(s.chain!=='')return s.chain;const k=kmAt(s);return k?String(kmShown(k)):''}
const chainOf=r=>r.m.route?chainShown(r.m.route):r.fields.chain??'';
const chainSource=s=>{const k=kmAt(s);return k?kmPlan(s).km.zero?k.how==='mark'?'First stop, set to 0':'GPS from the first stop, nearest '+kmRound+' m':k.how==='mark'?'Known chainage':'GPS, nearest '+kmRound+' m':'Numbered stop'};
function chainNotes(rows){
 const gps=new Set(),bend=new Set(),back=new Set(),ask=new Set();let zero=false;
 for(const r of rows){const s=r.m.route,k=s&&kmAt(s);if(k&&kmPlan(s).km.zero)zero=true;if(k?.how!=='gps')continue;gps.add('CH '+kmShown(k));if(k.bend)bend.add('CH '+kmShown(k));if(k.ask)ask.add('CH '+kmShown(k));else if(k.back)back.add('CH '+kmShown(k))}
 return [...(zero?['Chainage: measured from the first stop of the run, which is set to 0. It is not the chainage of the road.']:[]),...(gps.size?['Chainage: worked out from the GPS distance between stops, to the nearest '+kmRound+' m, at '+[...gps].join(', ')+'.'+(bend.size?' The road bends near '+[...bend].join(', ')+', where a straight line is a little short. Check it at a marker.':'')+(back.size?' Taken going back along the road, so counted back: '+[...back].join(', ')+'.':'')+(ask.size?' Not sure from '+[...ask].join(', ')+' on: the way turned round there. Check it at a marker.':'')]:[])]
}
// The GPS of a photo comes a moment after it is saved. The chainage and the
// direction of that stop are known from then on, also on the open green screen.
function gpsPlaced(row){
 kmSeen={};bendSeen={rows:null,runs:new Map()};
 const s=row.m.route,now=routeProgress;if(!s||!outcome.open||recordId!==row.id||!outcome.className.startsWith('passed'))return;
 const place=$('outMessage').querySelector('.bigPlace');if(place)place.textContent=routeLine(s);
 if(now?.slot&&routeActive()?.id===s.id&&!$('outMap').hidden)outMapShow(s)
}
// The first way driven tells whether the direction chosen for the lane can be right.
function wayAsk(row){
 const s=row?.m.route,g=row?.m.gps,p=s&&routeStore.plans.find(x=>x.id===s.id);
 if(!p?.quick||!g||g.shared)return '';
 const here=records.filter(r=>r.m.route?.id===s.id&&!r.m.sample&&r.m.gps&&!r.m.gps.shared),fixes=kmPlaces(p,here);
 if(fixes.size!==2||here.some(r=>r.id!==row.id&&r.m.route.station===s.station))return '';
 const [a,b]=[...fixes.keys()].sort((x,y)=>x-y);if(b!==s.station)return '';
 const f=fixes.get(a),t=fixes.get(b),metres=groundGap(f,t);if(metres<Math.max(20,3*(f.acc+t.acc)))return '';
 const way=Math.atan2((t.lon-f.lon)*Math.cos(t.lat*Math.PI/180),t.lat-f.lat)*180/Math.PI,off=Math.abs(((way-45*routeNames.indexOf(p.heading))%360+540)%360-180);
 if(off<=38)return '';
 return 'Check the direction: from Stop '+(a+1)+' to Stop '+(b+1)+' you went '+headingWords[compassPoint(way)].toLowerCase()+', but your lane is set to run '+headingWords[p.heading].toLowerCase()+'. '+(off>=140?'That is right if you work against the traffic.':'That is right if the road bends here.')
}
// A known point, such as a marker post. Later stops are counted from it; the
// stops before it stay as they were.
function kmSheet(done){
 const p=routeActive(),c=routeProgress;if(!p?.quick||busy)return;
 const run=kmRun(p),tested=[...new Set([...c.done].map(k=>+k.split('-')[0]))].sort((a,b)=>b-a),next=c.slot?.station;
 const choices=[...new Set([...(next!==undefined&&!tested.includes(next)?[next]:[]),...tested])].slice(0,8);
 // At a marker further on, before the first photo there, it is the next stop that is meant.
 const last=kmPlaces(p,records.filter(r=>r.m.route?.id===p.id&&!r.m.sample)).get(tested[0]),here=warmFix&&Math.abs(Date.now()-Date.parse(warmFix.at))<60000?warmFix:null,
  away=choices[0]===next&&!tested.includes(next)&&last&&here&&groundGap(last,here)>20+last.acc+here.acc,start=away?next:tested[0]??next;
 if(start===undefined)return;
 // Going back along the road, the chainage goes the other way than the lane does.
 const isBack=s=>!!run.get(tested.includes(s)?s:tested.find(k=>k<s))?.back,going=s=>kmWay(p.km,s,isBack)*(isBack(s)?-1:1);
 modal('Set the chainage','<div class="runBox" id="kmBox"><p>Type a chainage you know, such as from a marker. '+(p.km&&!p.km.zero?'The stops after it follow from there. The stops before it stay as they are.':'The whole run moves with it.')+'</p>'+
 '<label>Stop<select id="kmStop">'+choices.map(s=>'<option value="'+s+'">Stop '+(s+1)+(run.has(s)?' · CH '+kmShown(run.get(s)):'')+(tested.includes(s)?'':' · not tested yet')+'</option>').join('')+'</select></label>'+
 '<label>Chainage at this stop (m)<input type="number" step="any" inputmode="decimal" id="kmValue"></label>'+kmFields(going(start))+
 '<p id="runError" role="alert"></p><div class="runBar"><button class="btn primary full" id="kmSet">Save</button>'+(kmKnown(p)&&!p.km.zero?'<button class="btn full" id="kmOff">Count from 0 at the first stop instead</button>':'')+'</div></div>');
 $('kmStop').value=String(start);kmWire();
 $('kmStop').onchange=()=>$('kmDir').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.dir===going(+$('kmStop').value)));
 on('kmSet',()=>{try{
  resetWarnings();const at=+$('kmStop').value,value=runMetres('kmValue','Enter the chainage.')/1000,same=kmRead()===going(at),placed=kmPlaces(p,records.filter(r=>r.m.route?.id===p.id&&!r.m.sample)).has(at),ahead=!placed&&(!same||!!p.km?.driven?.includes(at)),dir=ahead?kmRead():kmRead()*(isBack(at)?-1:1);
  routeEdit(q=>{
   const marks={...q.km?.zero?{}:q.km?.marks,[at]:value},first=Math.min(...Object.keys(marks).map(Number))===at,ways={...q.km?.zero?{}:q.km?.ways};
   if(first&&!ahead)delete ways[at];else ways[at]=dir;
   const driven=[...(q.km?.zero?[]:q.km?.driven||[]).filter(s=>s!==at),...(ahead?[at]:[])];
   q.km={dir:first?dir:q.km.dir,marks,...(Object.keys(ways).length?{ways}:{}),...(driven.length?{driven}:{}),...(q.km?.turns?{turns:q.km.turns}:{})}});closeM();toast('Stop '+(at+1)+' is CH '+value+'.');done()
 }catch(e){if(!$('body').querySelector('.fieldWarn'))routeError(e)}});
 if($('kmOff'))on('kmOff',()=>{try{routeEdit(q=>{q.km={dir:1,marks:{0:0},zero:true,...(q.km?.turns?{turns:q.km.turns}:{})}});closeM();done()}catch(e){routeError(e)}})
}
function kmFields(dir){
 return '<h3 class="layoutTitle">As you go along, the chainage goes</h3><div class="skipGrid" id="kmDir" role="group">'+[[1,'Up'],[-1,'Down']].map(([d,t])=>'<button type="button" class="btn" data-dir="'+d+'" aria-pressed="'+(d===dir)+'">'+t+'</button>').join('')+'</div>'
}
function kmWire(){const all=[...$('kmDir').querySelectorAll('button')];for(const b of all)b.onclick=()=>all.forEach(x=>x.setAttribute('aria-pressed',x===b))}
const kmRead=()=>+$('kmDir').querySelector('[aria-pressed=true]').dataset.dir;
