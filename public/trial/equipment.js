'use strict';
const kitKey='sandpatch.spreaders.1';
const dimensions={tube:'Cylinder outside Ø',height:'Height above disc',disc:'Metal disc Ø',pad:'Rubber pad Ø',base:'Disc + pad thickness',rubber:'Rubber thickness'};
const firstTool={id:'green-01',name:'Green spreader',mark:'',vol:50,tube:34.2,height:74,disc:75.1,pad:75.1,base:8.4,rubber:2.6,date:'',note:'Cylinder, height, disc, base and metal thickness (5.8 mm) read from caliper photos, December 2026. Operator states 50 mL when filled level.',verified:false,rev:1};
function loadKit(){
 const raw=pref(kitKey);
 if(!raw)return {active:firstTool.id,list:[cp(firstTool)]};
 try{
 const data=JSON.parse(raw);
 if(Array.isArray(data.list)&&data.list.some(t=>t.id===data.active)){
  // The metal disc has since been measured: as wide as the pad, 5.8 mm thick.
  // A profile nobody has edited takes those sizes.
  const old=data.list.find(t=>t.id===firstTool.id&&t.rev===1&&t.disc==null);
  if(old){Object.assign(old,{disc:firstTool.disc,rubber:firstTool.rubber,note:firstTool.note});persist(kitKey,JSON.stringify(data))}
  return data
 }
 }catch{}
 // Unreadable: put aside, or the sizes could never be saved again.
 persist(kitKey+'.damaged',raw);persist(kitKey,'');
 return {active:firstTool.id,list:[{...firstTool,name:'Check device profiles'}]}
}
let toolsDB=loadKit();
function currentTool(){return cp(toolsDB.list.find(d=>d.id===toolsDB.active))}
function persistKit(next){
 if(pref(kitKey)&&JSON.stringify(toolsDB)!==pref(kitKey))throw Error('Profiles changed in another tab. Reload before editing.');
 const data=JSON.stringify(next);
 persist(kitKey,data);
 if(pref(kitKey)!==data)throw Error('Could not store profiles. Check browser storage.');
 toolsDB=next
}
function checkTool(t,list){
 if(t.mark&&list.some(x=>x.id!==t.id&&x.mark&&x.mark.toLowerCase()===t.mark.toLowerCase()))return 'Another spreader already uses this number.';
 if(!t.name)return 'Give this spreader a name.';
 if(list.some(x=>x.id!==t.id&&x.name.toLowerCase()===t.name.toLowerCase()))return 'Use a different name for each spreader.';
 if(!(Number.isFinite(t.vol)&&t.vol>0&&t.vol<=1000))return 'Enter a volume above zero and up to 1,000 mL.';
 for(const k in dimensions)if(t[k]!=null&&!(Number.isFinite(t[k])&&t[k]>0))return 'Check '+dimensions[k]+'. Use a positive measurement in mm.';
 if(t.rubber&&t.base&&t.rubber>=t.base)return 'Rubber must be thinner than the combined disc and pad.';
 if(t.disc&&t.tube&&t.tube>=t.disc)return 'The metal disc must be wider than the cylinder.';
 if(t.verified&&(!t.date||!t.pad||!t.disc||!t.base||!t.height||!t.tube))return 'Enter a date and all dimensions except optional rubber thickness to confirm.';
 if(t.date>now().slice(0,10))return 'Choose today or an earlier date.';
 return ''
}
function revise(db,t){
 const error=checkTool(t,db.list);if(error)throw Error(error);
 const previous=db.list.find(d=>d.id===t.id);
 const saved={...t,rev:(previous?.rev||0)+1,at:new Date().toISOString()};
 return {active:t.id,list:[saved,...db.list.filter(d=>d.id!==t.id)],history:previous?[previous,...(db.history||[])]:db.history||[]}
}
function toolColumns(d){
 return {spreader:d?.name,marking:d?.mark,device_id:d?.id,revision:d?.rev,measured_on:d?.date,dimensions_status:d?(d.verified?'Operator confirmed':d.id===firstTool.id&&d.vol===50?'Volume lab calibrated':'Not confirmed'):'',device_volume_mL:d?.vol,cylinder_OD_mm:d?.tube,height_above_disc_mm:d?.height,disc_OD_mm:d?.disc,pad_OD_mm:d?.pad,base_thickness_mm:d?.base,rubber_thickness_mm:d?.rubber,equipment_note:d?.note?.replace('Operator states 50 mL when filled level.','Volume 50 mL, lab calibrated.')}
}
function toolText(d){
 if(!d)return 'No spreader recorded';
 return [d.name,d.mark?'No. '+d.mark:'','Rev '+d.rev,d.vol+' mL',d.verified?'Operator confirmed':'Unconfirmed',d.date].filter(Boolean).join(' · ')
}
function dimsText(d){
 return d?Object.keys(dimensions).filter(k=>d[k]!=null).map(k=>dimensions[k]+' '+d[k]+' mm').join(' · '):''
}
function drawTools(){
 const d=currentTool();
 $('kitName').textContent=d.name;
 $('kitCode').textContent=d.mark?'Spreader No. '+d.mark:'Add spreader number';
 $('kitNumber').setAttribute('aria-label',d.mark?'Edit spreader number '+d.mark:'Add spreader number');
 $('kitMeta').textContent=['Rev '+d.rev,d.verified?'Checked '+d.date:d.id===firstTool.id&&d.vol===50?'50 mL, lab calibrated':'Sizes not checked'].filter(Boolean).join(' · ');
 $('kitData').innerHTML=[['Volume',d.vol,'mL'],['Metal disc Ø',d.disc||d.pad,'mm'],['Disc + pad',d.base,'mm']].map(([k,v,u])=>'<div>'+k+'<b>'+(v==null?'—':v+' <small>'+u+'</small>')+'</b></div>').join('');
 $('equipmentLine').textContent=d.name+(d.mark?' · No. '+d.mark:'')+' · '+d.vol+' mL';
 if(m){
 $('testTool').textContent=m.sample?'Spreader · '+d.name:toolText(m.tool)+(m.tool&&m.vol!==m.tool.vol?' · Volume overridden':'');
 $('testTool').title=m.sample?'Manage spreaders':'View equipment used'
 }
}
function applyTool(t){
 if(!m||m.sample||recordId||busy)return;
 // The size was read with the other spreader as the scale, so it does not carry over.
 if(values(m).depth&&!values(m).hand&&m.tool&&Object.keys(dimensions).some(k=>(m.tool[k]??null)!==(t[k]??null)))return 'This photo was measured with '+m.tool.name+', so this test keeps it. Take the photo again for the new one.';
 snapshot();m.tool=cp(t);m.vol=t.vol;$('volume').value=t.vol;update()
}
function chooseTool(t,apply){
 try{persistKit({...toolsDB,active:t.id})}catch(e){$('toolError').textContent=e.message;return}
 const kept=apply&&applyTool(t);
 drawTools();closeM();toast(kept||t.name+(apply?' applied to this test and new tests.':' selected for new tests.'))
}
function toolSummary(t){
 return '<div class="toolSummary"><b>'+esc(toolText(t))+'</b><p>'+esc(dimsText(t))+'</p>'+(t?.note?'<p>'+esc(t.note)+'</p>':'')+'</div>'
}
function manageTools(){
 const canApply=m&&!m.sample&&!recordId&&!busy&&!$('work').hidden;
 const d=currentTool();
 modal('Spreaders','<p>Each tool keeps its own measurements on this device. Saved tests keep the revision used.</p>'+
 (canApply?'<label class="agree"><input type="checkbox" id="useHere"> Apply selection and volume to this unsaved test too</label>':'')+
 toolsDB.list.map((t,i)=>'<div class="toolRow"><div><b>'+esc(t.name)+'</b>'+(d.id===t.id?' <span class="activeTag">Active</span>':'')+'<p>'+esc([t.mark?'No. '+t.mark:'',t.vol+' mL','Rev '+t.rev,t.verified?t.date:'Unconfirmed'].filter(Boolean).join(' · '))+'</p></div><button class="btn small" id="editTool'+i+'">Edit</button>'+(d.id!==t.id||canApply?'<button class="btn small dark" id="useTool'+i+'">Use</button>':'')+'</div>').join('')+
 '<div role="alert" id="toolError"></div><button class="btn primary full" id="addTool">Add spreader</button><p class="toolNote">Volume sets the depth. The photo scale comes from the metal disc width (the pad width if the disc is blank), the disc and pad thickness and the height above the disc, so measure them with care.</p>');
 const here=()=>!!$('useHere')?.checked;
 toolsDB.list.forEach((t,i)=>{
 on('editTool'+i,()=>toolForm(t,here()));
 if($('useTool'+i))on('useTool'+i,()=>chooseTool(t,here()))
 });
 on('addTool',()=>toolForm(null,here()));$('modal').scrollTop=0
}
function toolForm(source,apply){
 const t=source||{id:crypto.randomUUID(),name:'',vol:50};
 const input=(k,label,type='text')=>'<label>'+label+'<input id="eq_'+k+'" type="'+type+'" '+(type==='number'?'step="any" inputmode="decimal" min="0.001"':type==='date'?'max="'+now().slice(0,10)+'"':'maxlength="64"')+' value="'+esc(t[k])+'"></label>';
 const prior=(toolsDB.history||[]).filter(x=>x.id===t.id);
 modal(source?'Edit spreader':'Add spreader','<form id="equipForm"><div class="toolFigure"><img src="spreader.svg" alt="Cylinder above the metal disc and rubber pad"><div><b>Measure in millimetres</b><p>Measure from the top of the disc to the rim. Include the rubber in the total base thickness.</p></div></div><div class="form">'+
 input('name','Spreader name')+input('mark','Spreader No. (optional)')+input('vol','Sand volume (mL)','number')+input('date','Measured on','date')+
 Object.entries(dimensions).map(([k,title])=>input(k,title+' (mm)','number')).join('')+'</div><label>Service notes<textarea maxlength="320" id="eq_note" placeholder="Wear, new pad or recheck">'+esc(t.note)+'</textarea></label>'+
 '<label class="agree"><input id="eq_verified" type="checkbox" '+(t.verified?'checked':'')+'> I checked the dimensions on this tool.</label><p class="toolNote">Leave unknown dimensions blank. Rubber thickness is optional. Saving selects this spreader for '+(apply?'this unsaved test and ':'')+'new tests.</p><div role="alert" id="toolError"></div><div class="actions"><button class="btn dark" type="submit">Save & select</button><button class="btn" type="button" id="cancelTool">Back</button></div></form>'+
 (prior.length?'<details><summary>Previous measurements ('+prior.length+')</summary>'+prior.map(toolSummary).join('')+'</details>':''));
 $('modal').scrollTop=0;
 on('cancelTool',manageTools);
 for(const k of [...Object.keys(dimensions),'vol','date'])$('eq_'+k).oninput=()=>$('eq_verified').checked=false;
 $('equipForm').onsubmit=e=>{
 e.preventDefault();
 const data={id:t.id,verified:$('eq_verified').checked};
 for(const k of ['name','mark','date','note'])data[k]=$('eq_'+k).value.trim();
 for(const k of ['vol',...Object.keys(dimensions)])data[k]=$('eq_'+k).value===''?null:Number($('eq_'+k).value);
 // A slip here puts every later size out, so a large change is asked about once.
 const big=source?['vol','tube','height','disc','pad','base'].filter(k=>source[k]&&data[k]&&Math.abs(data[k]/source[k]-1)>.02):[],key=JSON.stringify(data);
 if(big.length&&$('equipForm').dataset.sure!==key){
  $('equipForm').dataset.sure=key;
  $('toolError').textContent='Check: '+big.map(k=>(k==='vol'?'Sand volume':dimensions[k])+' goes from '+source[k]+' to '+data[k]).join(', ')+'. This changes every test measured from now on. Tap Save again if it is right.';return
 }
 try{persistKit(revise(toolsDB,data))}
 catch(err){$('toolError').textContent=err.message;return}
 const kept=apply&&applyTool(currentTool());
 closeM();drawTools();toast(kept||data.name+' saved on this device.')
 }
}
function seeTool(){
 if(!m||m.sample)return manageTools();
 modal('Spreader used',toolSummary(m.tool)+'<p>Test volume '+m.vol+' mL. '+(recordId?'This saved test keeps its original profile.':'You can change the spreader for this unsaved test.')+'</p><button class="btn dark full" id="toolList">Manage spreaders</button>');
 on('toolList',manageTools)
}
for(const k of ['equipment','switchKit','equipmentLine'])on(k,manageTools);
on('changeKit',()=>toolForm(currentTool(),false));
on('testTool',seeTool);
drawTools();

function editMark(){
 const d=currentTool();
 modal('Spreader number','<form id="markForm"><p>'+esc(d.name)+'</p><label for="newMark">Number or marking (optional)</label><input id="newMark" type="text" maxlength="64" autocomplete="off" spellcheck="false" placeholder="Enter your marking"><p class="toolNote">Use letters, digits or symbols. Leave blank to remove the marking. Saved tests keep their original number.</p><div id="toolError" role="alert"></div><div class="actions"><button class="btn dark" type="submit">Save number</button><button type="button" class="btn" id="cancelMark">Cancel</button></div></form>');
 $('newMark').value=d.mark||'';
 on('cancelMark',closeM);
 $('markForm').onsubmit=e=>{
  e.preventDefault();
  const mark=$('newMark').value.trim();
  if(mark===d.mark)return closeM();
  try{persistKit(revise(toolsDB,{...d,mark}))}
  catch(err){$('toolError').textContent=err.message;return}
  drawTools();closeM();toast(mark?'Spreader number saved.':'Spreader number cleared.')
 };
 $('newMark').focus()
}
on('kitNumber',editMark);
