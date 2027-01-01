'use strict';
// Field workflow. A draft can be saved without publishing a numerical depth.
// Checked target sizes last for the day, not just until iOS reloads the page.
const targetKey=k=>'sandpatch.check.'+k,targetToday=k=>{const [day,size]=pref(targetKey(k)).split('|');return day===now().slice(0,10)?+size:0};
const targetSpec={pair:[64,.32],frame:[340,1.7]};
let pairChecked=!!targetToday('pair'),frameChecked=!!targetToday('frame'), lift=false, pendingPosition='', demoLight='shade',filter='all';
const reasons={
 disagree:['Shots disagree','The three shots gave different sizes. Hold still and retake.'],
 incomplete:['Retake needed','At least one of the three shots failed. Hold still and retake.'],
 skipped:['Not assessed','An earlier shot failed.'],
 shadow:['Shadow on the patch','The sand edge could not be read across the shadow on it. Retake with the phone over the tube, or tap a diameter below and type your ruler readings.'],
 kit:['Targets changed','Use the same targets and keep them visible for all three shots.'],
 volume:['Set volume','Enter a valid sand volume.'],
 example:['Edge obscured','Your hand covers part of the patch. Retake with clear edges and both targets in view.'],
 count:['Squares not found','Show both black and white squares in the same photo, with no glare on them.'],
 blur:['Photo blurred','The squares are not sharp enough to measure. Hold still and retake.'],
 pair:['Missing target','Place both square targets flat outside the patch, one on either side.'],
 unequal:['Phone not level','The two squares look different sizes. Hold the phone flat above the patch and lay both squares flat.'],
 placement:['Move the targets','Keep the patch centred between the two squares. Allow a clear gap on both sides.'],
 geometry:['Frame distorted','Place the frame flat. Centre the phone over it and retake.'],
 angle:['Phone not above the tube','Move the phone until you look straight down the tube, then retake.'],
 size:['Check frame','The printed marker dimensions do not match the frame. Check the layout or retake.'],
 noSpreader:['Spreader not found','Stand the spreader in the middle of the sand, with the tube up, and keep it near the middle of the photo.'],
 far:['Too far away','Hold the phone closer, about half a metre above the spreader.'],
 offCentre:['Spreader near the edge','Keep the spreader near the middle of the photo.'],
 noTube:['Tube not clear','The top of the tube could not be seen. Hold the phone above the spreader and look straight down the tube.'],
 tubeAngle:['Tube not clear','The top of the tube could not be read. Hold the phone above the spreader and look straight down the tube.'],
 zoom:['Size check failed','The base and the top of the tube do not fit together. Set the camera to 1x, wipe any sand off the base and retake.'],
 outline:['Base not clear','The edge of the spreader\'s base could not be read. Wipe any sand off the base and retake.'],
 bright:['Sand too bright','Nearly all of the sand is burnt out to plain white in the photo, so its edge cannot be trusted. Retake with the phone a little lower, so the sand fills more of the picture and the camera darkens it.'],
 cut:['Patch runs out of the photo','Lift the phone higher, so that all of the sand is in the photo with road showing around it, and retake.'],
 small:['Patch too small','The sand is hardly wider than the spreader, so a photo cannot measure it. Measure this patch four ways with a ruler and type the readings in.'],
 shape:['Edge not clear','Centre the patch and keep hands and tools off the edge, then retake. Or tap a diameter below and type your ruler readings.'],
 edge:['Check edges','One or more edges could not be read. Clear anything lying on them and retake. Or tap a diameter below and type your ruler readings.'],
 spacing:['Confirm scale','Measure your printed target before a depth is shown.'],
 screened:['Photo result','Experimental result. Check the four axes against independent field readings before QA use.']
};
// A photo with no scale in it is kept as the record. The readings are typed in.
const plainPhoto=s=>!s.sample&&!s.burst&&!s.frame?.valid&&!manualComplete(s);
const whyNot=(s,gate)=>plainPhoto(s)?['Readings needed','Measure across the sand four ways with a ruler or tape, then tap here to type them in.']:reasons[gate];
function setBackdrop(im){
 const a=document.createElement('canvas');a.width=48;a.height=48;
 a.getContext('2d').drawImage(im,0,0,48,48);
 $('wash').style.backgroundImage='url('+a.toDataURL()+')'
}
function paintResult(){
 renderBurst();
 const {depth,ds,mean,hand,gate}=values(m);
 const clear=!!depth,range=sandEstimate(m);
 const plain=plainPhoto(m),info=whyNot(m,gate),weak=m.weak||[],nMarks=m.frame?.count||0;
 $('filename').textContent=m.burst?m.name:m.synthetic?'Simulation · '+(demoLight==='pair'?'Pocket kit':$('lighting').value):m.sample?'Field example':m.name;
 $('try').textContent=m.synthetic?'Field example':'Test a scan';
 $('try').hidden=!m.sample;
 $('status').textContent=m.synthetic?'Simulation':m.sample?'Example only':hand?'Manual':range?'Estimate':clear?'Experimental':'Depth withheld';
 $('status').classList.toggle('ok',clear&&!m.sample);
 $('mainValue').classList.toggle('blocked',!clear);
 $('depth').textContent=clear?(range?'≈ ':'')+format(depth,2):!m.vol?'Set volume':m.altered?'Guides edited':info[0];
 $('mmUnit').hidden=!clear;
 $('mean').textContent=range?'About '+format(mean,0)+' mm, '+range.least+' to '+range.most:mean?format(mean)+' mm':'—';
 const labels=hand?['4 manual readings','Photo kept as record']:plain?['Photo kept','Type 4 readings']:[m.frame?.spreader?(m.frame.valid?'Spreader read':'Spreader not read'):nMarks+' / '+(m.frame?.compact||!nMarks?2:8)+' targets',m.ready?(8-weak.length)+' / 8 edges':'Edges unclear'];
 $('checks').innerHTML=labels.map((s,i)=>'<button data-check="'+i+'" class="'+(hand||(i?m.ready&&!weak.length&&!m.altered:m.frame?.valid)?'good':'bad')+'">'+icon(hand||(i?m.ready&&!weak.length&&!m.altered:m.frame?.valid)?'check':'warn')+s+'</button>').join('');
 // On a saved test it would open the camera and file the photo at the next spot.
 $('auto').hidden=!!recordId||!m.frame?.valid&&!m.burst;$('scale').hidden=!m.frame?.valid&&!m.burst||!!m.frame?.spreader;
 $('checks').children[0].onclick=plain?()=>typeDiameters(true):hand?()=>$('edit').click():m.frame?.spreader?showScale:openFrame;
 $('checks').children[1].onclick=plain?()=>typeDiameters(true):hand?showCalculation:()=>inspectAxis(weak.length?weak[0]>>1:active);
 $('readings').innerHTML=ds.map((v,i)=>{
   const bad=!hand&&(!m.ready||weak.some(k=>(k>>1)===i));
   const label=hand?'Manual':plain?'':bad?'Obscured':v?'':'No scale';
   return '<button class="drow '+(active===i?'active':'')+'" data-num="'+i+'" style="--c:'+colors[i]+'"><span class="axisIcon" style="--angle:'+45*i+'deg"></span><b>D'+(i+1)+'</b><span>'+45*i+'°</span>'+(label?'<small class="'+(bad?'flag':'')+'">'+label+'</small>':'')+'<strong>'+(v?format(v)+' <em>mm</em>':'—')+'</strong>'+icon('expand')+'</button>'
 }).join('');
 $('readings').querySelectorAll('button').forEach(b=>b.onclick=()=>inspectAxis(+b.dataset.num));
 const bySpreader=spreaderMean(m);
 let message=hand?'Calculated from four manually entered diameters.'+(bySpreader?' '+spreaderGap(bySpreader,mean):''):range?sandWords(m):clear&&bySpreader?spreaderDoubt:m.synthetic&&clear?'Simulation only. This result is excluded from field records.':m.burst&&!clear&&!hand&&gate==='incomplete'?'An image failed the checks. Open the three-frame details and retake.':m.altered?'The guides were moved, so no depth is given. Tap here to put them back.':info[1];
 $('alert').innerHTML=icon(clear?'info':'warn')+'<span>'+message+'</span>';
 $('alert').classList.toggle('clear',clear);
 $('alert').onclick=()=>plain?typeDiameters(true):hand||clear?showCalculation():m.altered?$('reset').click():m.burst&&gate!=='spacing'?showBurst():m.frame?.spreader?showScale():openFrame();
 $('hint').innerHTML=icon('move')+'<span>Tap a diameter to inspect both edges. Pinch or scroll to zoom.</span>';
 $('save').lastChild.textContent=$('save2').lastChild.textContent=m.sample?(m.synthetic?'Try another scan':'Start field test'):recordId?'Update test':clear?'Save test':'Save draft';
 $('save').onclick=()=>m.sample?(m.synthetic?demoMenu():startTest()):saveRecord();
 $('save2').onclick=$('save').onclick;
 $('light').title=lift?'Restore original lighting':'Lift shadows for inspection'
}
function showCalculation(){
 const v=values(m);
 modal('Calculation & checks','<div class="eq">D = (D1 + D2 + D3 + D4) / 4<br>MTD = 4,000 × volume (mL) / (π × D²)<br><b>'+(v.depth?format(v.mean,2)+' mm mean · '+m.vol+' mL · '+depthText(m)+' depth':'No depth released')+'</b></div>'+(sandWords(m)?'<p>'+sandWords(m)+'</p>':'')+'<p>'+esc(v.hand?'Four independent entries were used.':whyNot(m,v.gate)[1])+'</p>'+(m.frame?.valid?'<p>'+(m.frame.compact?'Difference in apparent target size ':'Largest midpoint discrepancy ')+format(m.frame.residual,2)+' mm. This only checks the frame geometry. It does not establish overall measurement accuracy.</p>':'')+'<p>For field evaluation, pair photo results with independent reference measurements. Use the method specified by your project for acceptance.</p>')
}
function inspectAxis(id){
 active=id;hidden=false;update();
 const v=values(m),a=m.axes[id],weak=m.weak;
 modal('Inspect diameter '+(id+1),'<div class="segs">'+[0,1,2,3].map(i=>'<button data-axis="'+i+'" class="'+(id===i?'chosen':'')+'">D'+(i+1)+'</button>').join('')+'</div><div class="loupe">'+a.map((p,i)=>'<div><canvas id="mag'+i+'" width="420" height="420"></canvas><b>Edge '+(i+1)+'</b><span>'+(weak.includes(id*2+i)||!m.ready?'Check visibility':'Located')+'</span></div>').join('')+'</div><p>'+(v.ds[id]?format(v.ds[id])+' mm · ':'')+(v.hand?'Reading entered manually. Guides show image locations only.':weak.some(k=>k>>1===id)?'The edge is obscured or lacks contrast. A new photo is required.':'The crosshairs show the selected endpoints. Check that the sand ends at both marks.')+'</p><div class="actions"><button class="btn" id="enhance">Lift shadows</button><button class="btn dark" id="nextAxis">'+(id===3?'Done':'Next diameter')+'</button></div>');
 let boosted=false;
 function redraw(){
 a.forEach(([x,y],i)=>{
 const g=$('mag'+i).getContext('2d'),z=420/(Math.min(img.width,img.height)*.13);
 g.save();g.fillStyle='#151c25';g.fillRect(0,0,420,420);
 if('filter' in g){if(boosted)g.filter='brightness(1.7) contrast(.8)'}else $('mag'+i).style.filter=boosted?'brightness(1.7) contrast(.8)':'';
 g.drawImage(img,210-x*z,210-y*z,img.width*z,img.height*z);g.restore();
 g.strokeStyle=colors[id];g.lineWidth=4;g.beginPath();
 for(let j=0;j<4;j++){g.moveTo(...polar([210,210],10,j*Math.PI/2));g.lineTo(...polar([210,210],74,j*Math.PI/2))}g.stroke()
 })
 }
 redraw();$('body').querySelectorAll('[data-axis]').forEach(b=>b.onclick=()=>inspectAxis(+b.dataset.axis));
 on('enhance',()=>{boosted=!boosted;$('enhance').textContent=boosted?'Original light':'Lift shadows';redraw()});
 on('nextAxis',()=>id===3?closeM():inspectAxis(id+1))
}
// Real patches have not yet shown that the spreader reads true, so say so
// wherever one of its results is shown.
// The correction taken off a spreader reading, in words, or '' when there is none.
const trimNote=()=>photoTrim.spreader===1?'':format(100*(1-photoTrim.spreader),1)+'% taken off, a correction based on the ruler';
const spreaderDoubt='Not yet proven. On the two real patches checked so far the spreader read about 2% wide'+(photoTrim.spreader===1?'':', so '+trimNote())+'. Add your four ruler readings to check it.';
function spreaderGap(photo,ruler){
 const gap=100*(photo/ruler-1);
 return 'The spreader photo read '+format(photo)+' mm across'+(trimNote()?' after the '+format(100*(1-photoTrim.spreader),1)+'% correction':'')+', '+(Math.abs(gap)<.05?'the same as':format(Math.abs(gap))+'% '+(gap>0?'wider':'narrower')+' than')+' the ruler.'
}
// How the scale was read from the spreader in this photo.
function showScale(){
 const f=m.frame||{},t=m.tool||currentTool(),line=(k,v)=>'<tr><th>'+k+'</th><td>'+v+'</td></tr>';
 modal('Scale from the spreader','<p>The base of the spreader is the ruler in this photo. The top of the tube shows how squarely the phone looked down.</p><table class="audit"><tbody>'+
  line('Base used',format(t.disc||t.pad,1)+' mm across, '+format(t.base,1)+' mm thick')+
  (f.valid?line('Scale on the sand',format(f.pixelsPerMM,2)+' pixels per mm')+line('Phone above the spreader','about '+Math.round(f.distance/10)*10+' mm')+line('Angle off straight down',format(f.view,1)+'°')+line('Fit of the base outline',format(f.rms,2)+' mm')+(f.shadow!=null?line('Sun','Shadow side of the base left out'):''):line('Result',esc((reasons[f.issue]||reasons.noSpreader)[1])))+
  '</tbody></table><p>'+(t.disc?'':'The metal disc is taken to be the same width as the rubber pad. ')+'Check the sizes under Spreaders. A wrong size puts every depth out.</p><button id="scaleDone" class="btn dark full">Done</button>');
 on('scaleDone',closeM)
}
function openFrame(then){kit(m?.frame?.count&&!m?.frame?.compact?'frame':'pair',typeof then==='function'?then:null)}
function kit(type,then){
 const large=type==='frame',key=large?'frame':'pair',file='SandPatch-'+(large?'Frame':'Pair')+'.svg';
 const spec=large?'390 mm square':'Two 80 mm tabs';
 const detail=large?'300 mm opening<br>340 mm centre spacing':'64 mm black squares<br>One on each side';
 const prep=large?'Place the frame flat around one patch. Leave the entire sand edge visible.':'Place both tabs flat on opposite sides, with the patch centred between them. Leave about 30 mm of clear road between the sand and each tab. Keep the spreading cylinder out of the shot.';
 const size=large?'340 mm spacing between adjacent corner centres in both directions':'64 mm outside width and height of both black squares';
 modal('Field kit','<div class="segs"><button id="smallKit" class="'+(!large?'chosen':'')+'">Pocket targets</button><button id="bigKit" class="'+(large?'chosen':'')+'">Full frame</button></div><div class="frameCard '+(large?'':'tabs')+'"><img src="'+file+'" alt="Reference design"><div><b>'+spec+'</b><p>'+detail+'</p></div></div><p>'+prep+' Hold the phone square to the road. Fill the view with the entire setup. Avoid glare.</p><div class="actions"><a class="btn" href="'+file+'" download="'+file+'">Get drawing</a><button class="btn" id="printTag">Print '+(large?'A2':'A4')+'</button></div><p>Use thin, rigid, matte targets. Paper is for trials only.</p>');
 const check='<div class="sizeCheck"><h3>Measure your '+(large?'frame':'squares')+' once a day</h3><p>'+(large?'Measure from the centre of one corner square to the next. It should be 340 mm.':'Measure across the outside of a black square with a steel rule. It should be 64 mm.')+' If it was printed at the wrong size, every depth will be wrong.</p><label>'+(large?'Corner spacing (mm)':'Black square width (mm)')+'<input id="targetSize" type="number" inputmode="decimal" step="any" placeholder="Your measurement"></label><p id="targetError" class="fieldWarn" role="alert"></p><button class="btn primary full" id="frameDone">'+(then?'Save and open camera':'Save size')+'</button>'+'</div>';
 $('body').querySelector('.segs').insertAdjacentHTML('afterend',check);$('modal').scrollTop=0;
 on('smallKit',()=>kit('pair',then));on('bigKit',()=>kit('frame',then));
 $('targetSize').value=targetToday(key)||'';
 on('frameDone',()=>{
 const [want,slack]=targetSpec[key],size=+$('targetSize').value;
 if(!(size>0)){$('targetError').textContent='Enter your measurement in millimetres.';$('targetSize').focus();return}
 if(Math.abs(size-want)>slack){
  persist(targetKey(key),'');if(large)frameChecked=false;else pairChecked=false;
  $('targetError').textContent='That is '+Math.abs(100*(size/want-1)).toFixed(1)+'% off '+want+' mm. Print it again at actual size (100%), not Fit to page.';return
 }
 persist(targetKey(key),now().slice(0,10)+'|'+size);
 if(large)frameChecked=true;else pairChecked=true;
 if(m&&!m.synthetic&&m.frame?.valid){m.spacingChecked=m.frame.compact?pairChecked:frameChecked;m.checked=false;update()}
 closeM();then?.()
 });
 on('printTag',async()=>{
 closeM();$('print').innerHTML='<img class="sheet '+(large?'':'pairSheet')+'" src="'+file+'"><p>SandPatch Field · Print at actual size. '+(large?'Cut out the 300 mm centre.':'Cut around each 80 mm tab, keeping the white border.')+' Verify '+size+' before use.</p>';
 const css=document.createElement('style');css.textContent='@page{size:'+(large?'A2':'A4')+' portrait;margin:12mm}';document.head.append(css);
 await $('print').querySelector('img').decode();window.addEventListener('afterprint',()=>css.remove(),{once:true});window.print()
 })
}
function demoMenu(){
 modal('Test the detector','<p>Run the same detector on a simulated 190 × 180 mm oval with 50 mL of sand. The expected depth is about 1.86 mm. The last three single images should withhold the result.</p><h3>Three-frame burst</h3><div class="demogrid" style="margin:12px 0 18px"><button class="btn primary" id="burstDemo">Mixed light</button><button class="btn" id="burstFault">Blocked shot</button></div><h3>Single photo</h3><div class="demogrid" style="margin-top:12px">'+Object.entries({pair:'Pocket targets',sun:'Direct sun',overcast:'Overcast',shade:'Sun & shadow',blocked:'Blocked edge',missing:'Missing target',bent:'Shifted target'}).map(([k,v])=>'<button class="btn" data-sim="'+k+'">'+v+'</button>').join('')+'</div><p>This tests the software only. Real road surfaces may behave differently.</p>');
 on('burstDemo',()=>{closeM();launchScanner('light')});
 on('burstFault',()=>{closeM();launchScanner('fault')});
 $('body').querySelectorAll('[data-sim]').forEach(b=>b.onclick=()=>{
 closeM();demoLight=b.dataset.sim;
 const {data,w,h}=fixture(demoLight),a=document.createElement('canvas');a.width=w;a.height=h;
 a.getContext('2d').putImageData(new ImageData(data,w,h),0,0);a.toBlob(b=>acceptFile(b,'simulation'),'image/png')
 })
}
on('try',()=>m.synthetic?example():demoMenu());
on('light',()=>{lift=!lift;$('light').classList.toggle('lit',lift);draw();toast(lift?'Shadows lifted for display only.':'Original lighting restored.')});
function startTest(){
 modal('Start a field test','<p>Leave the spreader standing in the middle of the patch, then hold the phone over it. The app measures the sand from the photo.</p><div class="actions"><button class="btn primary full" id="startCamera">'+icon('camera')+'Measure patch</button><button class="btn full" id="startRuler">Use a ruler</button><button class="btn full" id="startFile">Import photo</button></div>');
 on('startCamera',()=>{closeM();openScanner()});on('startRuler',()=>{closeM();rulerTest()});on('startFile',()=>{closeM();$('file').click()})
}
function stationRows(){
 const key=s=>String(s||'').trim().toLowerCase();
 return records.filter(r=>!r.m.sample&&$('road').value.trim()&&$('chain').value!==''&&r.fields.chain!==''&&['road','project','lot'].every(k=>key(r.fields[k])===key($(k).value))&&Number(r.fields.chain)===Number($('chain').value))
}
function stationUpdate(){
 if(!m)return;
 if(m.route)return routeReview();
 const rows=stationRows(),chain=$('chain').value;
 const buttons=Array.from($('profile').querySelectorAll('[data-position]'));
 const title=[$('road').value.trim(),chain!==''?'CH '+chain:'',m.position].filter(Boolean).join('  ·  ');
 $('job').lastChild.textContent=title||'Set up road';
 $('station').textContent=chain!==''?'Chainage '+chain+' m':'Cross-section';
 let count=0;
 buttons.forEach(b=>{
 let record=rows.find(r=>r.m.position===b.dataset.position&&values(r.m).depth);
 b.classList.toggle('logged',!!record);
 b.dataset.result=record?(sandEstimate(record.m)?'≈':'')+format(values(record.m).depth,2):'';
 b.setAttribute('aria-pressed',b.classList.contains('sel'));
 if(record)count++
 });
 $('progress').textContent=count+' of '+buttons.length+' positions recorded';
 $('nextStation').innerHTML=rows.length?'<span>Recorded depths in mm</span><button class="textBtn" id="continueAt">Next position</button>':'';
 if($('continueAt'))on('continueAt',()=>nextPatch())
}
function nextPatch(){
 if(routeActive())return openScanner();
 const buttons=Array.from($('profile').querySelectorAll('[data-position]'));
 const next=buttons.find(b=>!b.classList.contains('logged'));
 modal('Next patch','<p>'+esc($('road').value||'Road unspecified')+' · CH '+esc($('chain').value||'—')+' m</p><label>Choose a position<select id="nextPos">'+buttons.map(b=>'<option value="'+esc(b.dataset.position)+'">'+esc(b.dataset.position)+(b.dataset.result?' · recorded':'')+'</option>').join('')+'</select></label><div class="actions"><button id="nextShot" class="btn primary">'+icon('camera')+'Measure patch</button><button class="btn" id="nextFile">Import</button><button class="btn" id="newCH">Change chainage</button></div>');
 if(next)$('nextPos').value=next.dataset.position;
 function start(id){pendingPosition=$('nextPos').value;closeM();if(id==='camera')openScanner();else $(id).click()}
 on('nextShot',()=>start('camera'));on('nextFile',()=>start('file'));// The new chainage is for the next patch, never for the one just saved.
 on('newCH',()=>{closeM();replace(()=>{roadMemory=null;homeScreen();$('chain').focus();$('chain').select()})})
}
on('job',()=>{$('roadPanel').scrollIntoView({behavior:'smooth',block:'start'});if(!$('road').value)$('road').focus({preventScroll:true})});
async function saveRecord(){
 if(busy||!m)return;
 stoneSync();
 let v=values(m),hasDepth=!!v.depth;
 if(m.sample)return startTest();
 if(!(m.vol>0&&m.vol<=1000))return toast('Check the sand volume.');
 const missing=[!m.position&&'position',!$('road').value.trim()&&'road',!$('date').value&&'time',!$('tester').value.trim()&&'tester',!m.gps&&'GPS',!$('chain').value&&!m.route&&'chainage'].filter(Boolean);
 const repeated=stationRows().some(r=>r.m.position===m.position&&r.id!==recordId);
 modal(hasDepth?'Save test':'Save a retake reminder','<p>'+esc($('job').textContent)+'</p><p>'+esc(toolText(m.tool))+' · Test volume '+m.vol+' mL</p><div class="eq">'+(hasDepth?'<b>'+depthText(m)+'</b> · '+(v.hand?'Manual diameters':sandWords(m)||'Experimental photo result')+'<br>'+v.ds.map(x=>format(x)).join(' / ')+' mm':'Depth withheld. This photo stays in Retakes and is excluded from the readings CSV.')+'</div><div id="stoneSave">'+($('stone').value?'<span>Existing road stone <b>'+esc(stoneText($('stone').value))+'</b></span><button class="textBtn" id="stoneOther">Change</button>':'<p>Existing road stone, mm</p>'+stoneButtons())+'</div>'+(hasDepth?'<button type="button" class="stoneRow" id="guideSave">'+guideResult(guideNow())+'</button>':'')+(repeated?'<p>This position already has a record. Saving adds a separate test.</p>':'')+(missing.length?'<p>Missing '+missing.join(', ')+'.</p>':hasDepth?'<p><label><input type="checkbox" id="checked"> I checked all four measurements and the location in the field.</label></p>':'')+'<div class="actions"><button class="btn dark" id="saveNow">'+(hasDepth?'Save test':'Save draft')+'</button>'+(hasDepth&&m.position&&$('road').value&&($('chain').value||m.route)?'<button class="btn primary" id="saveNext">Save & next</button>':'')+'<button class="btn" id="revisit">Edit details</button></div>');
 const checked=()=>!!$('checked')?.checked,again=was=>{saveRecord();if(was&&$('checked'))$('checked').checked=true};
 $('body').querySelectorAll('[data-stone]').forEach(b=>b.onclick=()=>{const was=checked();stoneSet(b.dataset.stone);again(was)});
 on('stoneOther',()=>{const was=checked();stonePick(()=>again(was),!$('stone').value)});
 if(hasDepth)on('guideSave',()=>{const was=checked();guidePick(()=>again(was))});
 on('saveNow',()=>commitRecord(false));if($('saveNext'))on('saveNext',()=>commitRecord(true));
 on('revisit',()=>{closeM();$('roadPanel').scrollIntoView({behavior:'smooth'})})
}
async function commitRecord(next){
 if(busy)return;busy=true;
 const checked=!!$('checked')?.checked;
 const row={id:recordId||'SP-'+Date.now().toString(36).toUpperCase(),time:Date.now(),blob,original,m:{...cp(m),checked,design:guideOf(guideHere())},fields:Object.fromEntries(fields.map(k=>[k,$(k).value]))};
 closeM();
 const old=records.find(r=>r.id===row.id),was=row.id;
 // A test with only its small picture still waits for its full one.
 if(old&&recordId&&(old.small?blob?.size===old.blob?.size:!old.blob?.size))row.small=true;
 try{
 await verifiedPut(row);if(values(row.m).depth)failedShots=0;
 for(const id of new Set([was,row.id])){const k=keptRows.get(id);if(k){keptRows.delete(id);keptDrop(id,k.note)}}
 draftClear();stoneSaved(row,!recordId);records=[row,...records.filter(r=>r.id!==row.id)];syncExcel();m.checked=checked;dirty=false;recordId=row.id;update();stationUpdate();
 const odd=oddCheck(row,old);
 if(values(row.m).depth)savedFeedback(row,odd);else toast('Retake saved. No depth recorded.')
 }catch(e){
  if(e?.told||!values(row.m).depth){draftSave();toast(e?.told?e.message:'Not saved yet. Keep this screen open and try again.');return}
  console.error('Save',e);await keptHold(row,!!recordId,e);records=[row,...records.filter(r=>r.id!==row.id)];
  recordId=row.id;dirty=false;m.checked=checked;syncExcel();stationUpdate();update();savedFeedback(row);const kept=[...keptRows.values()].find(k=>k.row===row);if(kept)keptFeedback(row,kept)
 }finally{busy=false}
}
function passFilter(r){
 const v=values(r.m);
 return filter==='all'||!r.m.sample&&(filter==='draft'?!v.depth:!!v.depth&&(filter==='hand'?v.hand:!v.hand))
}
function showStats(rows){
 let real=rows.filter(r=>!r.m.sample),depths=real.map(r=>values(r.m).depth).filter(Boolean);
 $('stats').innerHTML=[[depths.length,'Readings'],[real.length-depths.length,'Retakes'],[new Set(real.map(r=>r.fields.road).filter(Boolean)).size,'Roads']].map(([n,label])=>'<div><b>'+n+'</b> '+(n===1?label.slice(0,-1):label)+'</div>').join('');
}
$('filters').querySelectorAll('button').forEach(b=>b.onclick=()=>{
 filter=b.dataset.filter;$('filters').querySelectorAll('button').forEach(t=>t.classList.toggle('selected',t===b));renderLog()
});
// Closing the camera keeps the position that was chosen for the next photo.
for(const id of ['file','camera'])$(id).oncancel=()=>{rulerNext=false;if(pendingPosition)toast('No photo taken. Next: '+pendingPosition)};
initials();
