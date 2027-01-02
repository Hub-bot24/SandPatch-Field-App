'use strict';
// Surface texture allowance for the binder rate, in L/m2.
// The table is Table Q6.3 of Technical Note TN175 (December 2025), State of
// Queensland (Department of Transport and Main Roads), used under CC BY 4.0.
// Part 4K is held only as the places where its limits differ from TN175.
// Each entry is [lowest texture, allowance], for a texture to the nearest 0.1 mm.
// Where two bands share a limit in the document (1.4 to 1.8, then 1.8 to 2.2),
// the entry ends in `shared`: the depth as measured decides, below the limit for
// the lower band and from it up for the higher one. Every patch has one value.
const guideNames={TN175:'TN175','4K':'Part 4K'},guideTable={TN175:'TN175 Table Q6.3','4K':'Austroads Part 4K Table 6.3'};
const guideNotes={1:'Too little texture for an allowance. Stone sinking into the old surface decides the rate.',2:'No allowance for this seal size on this texture. It needs a specialised treatment.',3:'Too deep for an allowance. This seal size might not suit. Look at another treatment.'};
// A note goes in the allowance cell as words, so no sheet takes it for a number.
const noteText=v=>typeof v==='string'?'None ('+v+')':v;
const shared=true;
const allowanceBands={
 '14 to 7':[[0,'Note 1'],[.4,'Note 2'],[.7,.1],[1,.2],[1.4,.3],[2,.4],[3,.5]],
 '14 to 10':[[0,-.1],[.4,0],[.6,.1],[.8,.2],[1,.3],[1.4,.4],[1.8,.5,shared],[2.3,'Note 3']],
 '14 to 14':[[0,-.1],[.4,0],[.5,.1,shared],[.6,.2,shared],[.8,.3],[1,.4],[1.4,.5],[2.3,'Note 3']],
 '10 to 7':[[0,'Note 1'],[.4,.1],[1,.2],[1.5,.3],[2.1,.4],[2.8,.5]],
 '10 to 10':[[0,'Note 1'],[.4,.1],[.8,.2],[1.2,.3],[1.7,.4,shared],[2.3,'Note 3']],
 '10 to 14':[[0,'Note 1'],[.3,.1],[.7,.2],[1,.3],[1.3,.4],[1.7,.5,shared],[2.3,'Note 3']],
 '7 to 7':[[0,'Note 1'],[.4,.1],[1,.2],[1.6,.3],[2.3,.4],[3.3,.5]],
 '7 to 10':[[0,'Note 1'],[.4,.1],[.7,.2,shared],[.8,.2],[1.2,.3],[1.8,.4,shared],[2.3,'Note 3']],
 '7 to 14':[[0,'Note 1'],[.3,.1],[.7,.2],[1,.3],[1.5,.4],[2.1,.5]],
 asphalt:[[0,0],[.2,.1],[.5,.2],[.9,.3],[1.5,.4]]
};
// Part 4K gives no number above these textures. It also starts the second band
// for 10 mm on 5 or 7 mm at 0.8, so 0.7 is not a shared limit there. Its only
// shared limits are 0.5 and 0.6, for 14 mm on 14 mm.
const allowance4K={'14 to 10':1.8,'14 to 14':1.8,'10 to 10':1.7,'10 to 14':1.7,'7 to 10':1.8};
const allowanceFor={TN175:allowanceBands,'4K':{...allowanceBands,...Object.fromEntries(Object.entries(allowance4K).map(([k,top])=>
 [k,[...allowanceBands[k].filter(b=>b[0]<top&&!(k==='7 to 10'&&b[0]===.7)),[+(top+.1).toFixed(1),'Note 3']]]))}};
// Where a band starts in the depth as measured, in mm.
const bandStart=([low,,exact])=>exact||!low?low:+(low-.05).toFixed(2);
const allowanceNumber=v=>v>0?'+'+v:String(v);
// The bands for one pair of sizes, or the reason there are none.
function allowanceRow(guide,existing,proposed){
 const paved=/asphalt/i.test(existing)||existing==='MicroSurfacing',group={5:7,7:7,10:10,14:14,16:14,20:14};
 if(!existing)return {missing:true,why:'Set the existing road stone.'};
 if(!paved&&!group[existing])return {why:guideNames[guide]+' has no texture allowance for this surface ('+existing+').'};
 if(!paved&&!group[proposed])return {missing:true,why:'Set the proposed stone size.'};
 return {bands:allowanceFor[guide][paved?'asphalt':group[existing]+' to '+group[proposed]],paved}
}
// guide: 'TN175' or '4K'. existing: a stone size or surface name. proposed: a
// stone size. texture: mm, not rounded. Gives text to show, plus either value
// (always one number) or note (1 to 3). A note is never a number.
function textureAllowance(guide,existing,proposed,texture){
 const {bands,...none}=allowanceRow(guide,existing,proposed);
 if(!bands)return {text:'',...none};
 if(!(texture>0))return {text:'',why:'No texture depth yet.'};
 const t=+texture.toFixed(6),[,v]=bands.findLast(b=>t>=bandStart(b));
 if(typeof v==='string')return {text:noteText(v),note:+v.slice(5),why:guideNotes[v.slice(5)]};
 return {text:allowanceNumber(v),value:v}
}

// Each road keeps its own guide and proposed size until they are changed. A new
// road starts on the guide used last, and the first one of all on TN175.
const guidePref='sandpatch.guide.v1';
function guideStore(){try{return {roads:{},...JSON.parse(pref(guidePref))}}catch{return {roads:{}}}}
function guideOf(road){
 const key=stoneKeyOf(road),all=guideStore();
 // A restored backup has the tests but not the setting.
 const kept=all.roads[key]||key&&records.find(r=>!r.m.sample&&r.m.design&&stoneKeyOf(r.fields)===key)?.m.design||{};
 return {guide:guideNames[kept.guide]?kept.guide:guideNames[all.last]?all.last:'TN175',proposed:stoneSize(String(kept.proposed??''))}
}
function guideKeep(road,{guide,proposed}){
 const all=guideStore();all.last=guide;all.roads[stoneKeyOf(road)]={guide,proposed};
 persist(guidePref,JSON.stringify(all));guidePaint()
}
// A choice made before the road is named moves to that road.
function guideNamed(){
 const all=guideStore(),key=stoneKey();if(!key||!all.roads[''])return;
 all.roads[key]??=all.roads[''];delete all.roads[''];persist(guidePref,JSON.stringify(all))
}
const guideHere=()=>({project:$('project').value,road:$('road').value});
const guideFields=id=>'<label>Allowances from<select id="'+id+'Guide">'+Object.entries(guideNames).map(([k,n])=>'<option value="'+k+'">'+n+'</option>').join('')+'</select></label><label>Proposed stone size<select id="'+id+'Proposed"><option value="">Not set</option>'+stoneSizes.map(s=>'<option value="'+s+'">'+s+' mm</option>').join('')+'</select></label>';
function guideFill(id,road){const g=guideOf(road);$(id+'Guide').value=g.guide;$(id+'Proposed').value=g.proposed}
const guideRead=id=>({guide:$(id+'Guide').value,proposed:$(id+'Proposed').value});
// Uses the texture from whole-millimetre diameters, as the patch list does, so
// the app and the list always agree.
const rowAllowance=(r,g)=>textureAllowance(g.guide,r.fields.stone,g.proposed,values(r.m).depth?listReading(r).texture:0);
function guideNow(){
 const g=guideOf(guideHere()),r={m,fields:{stone:$('stone').value}};
 return {...g,...rowAllowance(r,g),texture:values(m).depth?texture1(listReading(r).texture):'',...guideRange(m,r,g)}
}
// The allowance always comes from the measured size. Where that size is only an
// estimate and could reach another band, this says so, beside the value.
function guideRange(state,r,g){
 const e=sandEstimate(state);if(!e||!values(state).depth)return {};
 const ends=[e.most,e.least].map(d=>textureAllowance(g.guide,r.fields.stone,g.proposed,4*state.vol*1000/(Math.PI*d*d)).text);
 if(!ends[0]||!ends[1])return {};
 return {range:ends[0]===ends[1]?'':'Allowance from an estimated size: within its range it could be '+ends.join(ends.some(t=>t.startsWith('None'))?' or ':' to ').replace(/None/g,'none')+'.'}
}
// For the app's own Excel: one number, or the note, with the reason and any doubt
// for Please check. The depth there is from tenths of a millimetre, the allowance
// from whole ones, so a row says so where that puts them in different bands.
function allowanceColumns(r){
 if(r.m.sample||!values(r.m).depth)return {};
 const g=guideOf(r.fields),a=rowAllowance(r,g);if(!a.text)return {};
 const depth=values(r.m).depth,whole=listReading(r).texture,apart=textureAllowance(g.guide,r.fields.stone,g.proposed,depth).text!==a.text;
 return {allowance_Lm2:a.value??a.text,allowance_why:a.note?'No allowance from '+guideNames[g.guide]+' (Note '+a.note+'). '+a.why:'',
  allowance_range:[apart&&'On the edge of two rows of the table. The allowance goes by diameters to the nearest 1 mm, which give '+whole.toFixed(3)+' mm, not '+depth.toFixed(3)+'.',guideRange(r.m,r,g).range].filter(Boolean).join(' '),allowance_from:guideNames[g.guide]+(g.proposed?', '+g.proposed+' mm proposed':'')}
}
const guideLabel=g=>guideNames[g.guide]+(g.proposed?' · '+g.proposed+' mm proposed':'')+(g.texture?' · texture '+g.texture+' mm':'');
const guideResult=a=>'<span>Allowance, L/m²</span><b>'+(a.text?esc(a.text):'None yet')+'</b><em>Change</em><small>'+esc(guideLabel(a))+'</small>'+([a.why,a.range].filter(Boolean).length?'<p>'+esc([a.why,a.range].filter(Boolean).join(' '))+'</p>':'');
function guidePaint(){
 const g=guideOf(guideHere());
 $('guideHome').innerHTML='<span>Proposed stone</span><b>'+(g.proposed?g.proposed+' mm':'Not set')+' · '+guideNames[g.guide]+'</b><em>'+(g.proposed?'Change':'Set')+'</em>';
 $('guideLine').hidden=!m||m.sample;
 if(m&&!m.sample)$('guideLine').innerHTML=guideResult(guideNow())
}
function guidePick(done=closeM){
 stoneSync();const road=guideHere();let g=guideOf(road);
 function show(){
  const pick=(name,value,label)=>'<button type="button" class="btn" data-'+name+'="'+value+'" aria-pressed="'+(g[name]===value)+'">'+label+'</button>';
  modal('Texture allowance','<p>Used for every patch on this road until you change it.</p><p>Work to</p><div class="guidePair">'+Object.entries(guideNames).map(([k,n])=>pick('guide',k,n)).join('')+'</div><p>Proposed stone size in mm</p><div class="stoneGrid">'+stoneSizes.map(s=>pick('proposed',s,s)).join('')+'</div><button class="btn primary full" id="guideDone">Done</button><p class="guideSource">TN175 allowances are from Table Q6.3, © State of Queensland (Department of Transport and Main Roads) 2025, CC BY 4.0.</p>');
  for(const name of ['guide','proposed'])$('body').querySelectorAll('[data-'+name+']').forEach(b=>b.onclick=()=>{
   g={...g,[name]:b.dataset[name]};guideKeep(road,g);show();$('body').querySelector('[data-'+name+'="'+g[name]+'"]').focus()
  });
  on('guideDone',done)
 }
 show()
}

// Part 4K 6.2.2 and TN175 3.4.1: from 0.3 L/m2 between the wheel paths and the
// rest of the lane, consider a variable spray rate. Checked lane by lane at each
// stop of a road run. Notes have no number, so they are never compared.
const laneLimit=3; // tenths of a L/m2
function laneFlags(rows,guideFor=r=>guideOf(r.fields)){
 const stops=new Map(),flags=[];
 for(const r of rows){
  const s=r.m.route;if(!s||r.m.sample||!values(r.m).depth)continue;
  const id=s.id+'|'+s.station;if(!stops.has(id))stops.set(id,new Map());
  const seen=stops.get(id).get(s.key);if(!seen||seen.time<r.time)stops.get(id).set(s.key,r)
 }
 for(const stop of stops.values()){
  const tested=[...stop.values()].map(r=>{
   const {value}=rowAllowance(r,guideFor(r));
   return {r,s:r.m.route,v:value==null?null:Math.round(value*10)}
  });
  const middle=tested.some(t=>t.s.side==='M');
  for(const side of ['A','M','B']){
   const plan=routeStore.plans.find(p=>p.id===tested[0].s.id),layout=plan&&roadLayout(plan,tested[0].s.station);
   const inner=side==='M'?+middle:layout?layout[side==='A'?'a':'b']:Math.max(...tested.filter(t=>t.s.side===side).map(t=>t.s.lane));
   for(let lane=1;lane<=inner;lane++){
    // The shoulder is beside the outer lane and the centre line beside the inner one.
    // With a centre lane, the line tested is the one before it.
    const here=tested.filter(({s})=>s.path==='C'?lane===inner&&!(middle&&side==='B'):s.side===side&&(s.path==='S'?lane===1:s.lane===lane));
    const paths=here.filter(t=>t.v!=null&&'LR'.includes(t.s.path)),others=here.filter(t=>t.v!=null&&!'LR'.includes(t.s.path));
    let most=0;const ids=new Set();
    for(const w of paths)for(const o of others){
     const gap=Math.abs(w.v-o.v);if(gap<laneLimit)continue;
     most=Math.max(most,gap);ids.add(w.r.id).add(o.r.id)
    }
    if(!ids.size)continue;
    const s=paths[0].s,rough=here.some(t=>ids.has(t.r.id)&&sandEstimate(t.r.m)),sure=!rough;
    flags.push({ids,sure,rough,stop:s,place:(side==='M'?'Centre lane':s.direction)+(inner>1?' lane '+lane:''),
     text:'Texture allowance '+(sure?'differs':'may differ')+' by '+(most/10).toFixed(1)+' L/m² across this lane'+(rough?', worked out from an estimated size':'')+'. Consider a variable spray rate.'})
   }
  }
 }
 return flags
}
function laneNote(row){
 const s=row.m.route;if(!s)return '';
 const flag=laneFlags(records.filter(r=>r.m.route?.id===s.id&&r.m.route.station===s.station)).find(f=>f.ids.has(row.id));
 return flag?'. '+flag.text:''
}
// Excel shows the flag beside every patch that takes part in it.
function laneColumn(rows){
 const text=new Map();
 for(const f of laneFlags(rows))for(const id of f.ids)text.set(id,[text.get(id),f.place+': '+f.text].filter(Boolean).join(' '));
 return text
}
