'use strict';
const $=id=>document.getElementById(id),on=(id,fn)=>$(id).onclick=fn;
const icons={frame:'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h6v6h-6z',check:'M4 12l5 5L20 6',layers:'M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5',sun:'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',scan:'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5 M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',book:'M4 3h16v18H4zM8 3v18m4-13h5m-5 4h5',tool:'M4 6h16a1 1 0 0 1 1 1v13H3V7a1 1 0 0 1 1-1M8 6V3h8v3M3 12h18M9 11v3m6-3v3',drive:'M3 13l3-9h12l3 9v7H3zM3 13h18m-14 3h1m3 0h1',camera:'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',upload:'M12 16V3M7 8l5-5 5 5M3 15v5h18v-5',download:'M12 3v12m-5-5 5 5 5-5M3 16v5h18v-5',image:'M3 3h18v18H3zM3 18l6-6 3 3 4-5 5 6M9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',eye:'M2 12Q12-4 22 12 12 28 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',expand:'M4 9V4h5m6 0h5v5m0 6v5h-5M4 15v5h5',minus:'M5 12h14',plus:'M5 12h14M12 5v14',fit:'M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6',diameter:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M3 21 21 3',ruler:'M2 16 16 2l6 6L8 22zM7 11l3 3m1-7 3 3m1-7 3 3',undo:'M4 10h11a6 6 0 0 1 0 12h-3M9 5l-5 5 5 5',reset:'M3 11a9 9 0 1 1 2 7M3 4v7h7',info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.5',pencil:'M3 21l1-5L17 3l4 4-13 13zM14 6l4 4',save:'M4 3h13l4 4v14H3V3zM8 3v6h8V3M7 21v-8h10v8',pin:'M12 22S4 14 4 9a8 8 0 0 1 16 0c0 5-8 13-8 13M15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0',locate:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 2v5m0 10v5M2 12h5m10 0h5M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0',settings:'M3 6h10m4 0h4M3 12h4m4 0h10M3 18h10m4 0h4M13 4v4m-6 2v4m6 2v4',clipboard:'M8 5H4v16h16V5h-4M8 3h8v4H8zM8 12h8m-8 4h5',close:'M5 5l14 14M5 19 19 5',warn:'M12 3 2 21h20zM12 10v4m0 3v.1',move:'M3 12h18M12 3v18M6 9l-3 3 3 3m12-6 3 3-3 3M9 6l3-3 3 3m-6 12 3 3 3-3'};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[k]+'"/></svg>';
document.querySelectorAll('[data-i]').forEach(e=>e.insertAdjacentHTML('afterbegin',icon(e.dataset.i)));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
let timer;
function toast(s){clearTimeout(timer);$('toast').textContent=s;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,3900)}
function modal(t,html){$('mt').textContent=t;$('body').innerHTML=html;if(!$('modal').open)$('modal').showModal()}
function closeM(){$('modal').close()}on('close',closeM);
function confirmM(title,detail,label,fn){modal(title,'<p>'+esc(detail)+'</p><div class="actions"><button class="btn dark" id="ok">'+label+'</button><button class="btn" id="no">Cancel</button></div>');on('ok',()=>{closeM();fn()});on('no',closeM)}
const C=$('scene'),ctx=C.getContext('2d'),colors=['#ff702c','#29c6e7','#9371fa','#39cd92'],fields=['road','chain','offset','direction','project','lot','tester','date','surface','lighting','notes','stone'];
// The tester for the next test, while an older one is open.
let testerNext=null;
function testerSet(name){testerNext=name;if(!recordId)$('tester').value=name}
let roadMemory=null,openTime=null,img,blob,m,original,historyStack=[],active=0,scaleMode=false,points=[],view={x:0,y:0,k:1},cw=0,ch=0,zoom=1,hidden=false,drag=null,dirty=false,db,recordId=null,busy=false,records=[],objectURLs=[],loadSeq=0;
const now=()=>{let d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
const format=(n,d=1)=>Number.isFinite(n)?n.toFixed(d):'—', cp=o=>JSON.parse(JSON.stringify(o)), show=p=>[(p[0]-view.x)*view.k+cw/2,(p[1]-view.y)*view.k+ch/2],source=p=>[clamp((p[0]-cw/2)/view.k+view.x,0,img.width),clamp((p[1]-ch/2)/view.k+view.y,0,img.height)];
// Shown on the retake screen and kept with every photo, so a report from site
// says which version it came from. Change it with every version put online.
const APP_VERSION='2 Jan, 5';
const persist=(k,v)=>{try{localStorage.setItem('trial:'+k,v)}catch{}},pref=k=>{try{return localStorage.getItem('trial:'+k)||''}catch{return ''}};
function newState(name,sample){return {name,sample,vol:50,mm:100,manual:[null,null,null,null],tag:null,scale:null,ready:false,gps:null,position:'',lanes:2,centreLane:false,left:false,right:false,mixed:false,weak:[],axes:[],checked:false,mode:'auto',auto:false}}
function snapshot(){historyStack.push(cp(m));if(historyStack.length>30)historyStack.shift();dirty=true;m.checked=false}
function setInputs(){$('volume').value=m.vol||'';$('known').value=m.mm;roadView();update()}
function defaultView(fit=false){
 if(!img||!m.axes.length)return;
 let pts=m.axes.flat(),x=pts.map(p=>p[0]),y=pts.map(p=>p[1]),W=Math.max(...x)-Math.min(...x),H=Math.max(...y)-Math.min(...y);
 view.x=fit?img.width/2:(Math.max(...x)+Math.min(...x))/2;view.y=fit?img.height/2:(Math.max(...y)+Math.min(...y))/2;
 view.k=fit?Math.min(cw/img.width,ch/img.height):Math.max(Math.min(cw/Math.max(W*1.28,1),ch/Math.max(H*1.38,1)),Math.min(cw/img.width,ch/img.height));
 if(m.frame?.valid&&!fit){
 const corners=m.frame.corners;
 view.x=corners.reduce((a,b)=>a+b[0]/4,0);
 view.y=corners.reduce((a,b)=>a+b[1]/4,0);
 view.k=Math.min(cw/(2.52*Math.max(...corners.map(p=>Math.abs(p[0]-view.x)))),ch/(2.52*Math.max(...corners.map(p=>Math.abs(p[1]-view.y)))));
 }
 if(cw>img.width*view.k)view.x=img.width/2;zoom=view.k;draw()
}
function resize(){let r=C.getBoundingClientRect(),d=Math.min(2,devicePixelRatio||1);if(r.width<1)return;cw=r.width;ch=r.height;C.width=cw*d;C.height=ch*d;ctx.setTransform(d,0,0,d,0,0);defaultView()}
new ResizeObserver(resize).observe(C);
function draw(){
 if(!m||!img||m.welcome)return;
 ctx.clearRect(0,0,cw,ch);let [x,y]=show([0,0]);ctx.save();C.style.filter='';if(lift)if('filter' in ctx)ctx.filter="brightness(1.5) contrast(.85)";else C.style.filter='brightness(1.5) contrast(.85)';ctx.drawImage(img,x,y,img.width*view.k,img.height*view.k);ctx.restore();
 $('percent').textContent=Math.round(100*view.k/zoom)+'%';
 if(hidden)return;
 const line=(a,b,col,l=2)=>{ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=col;ctx.lineWidth=l;ctx.stroke()};
 function dot(p,c,r=5){ctx.beginPath();ctx.arc(...p,r,0,Math.PI*2);ctx.fillStyle=c;ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#fff';ctx.stroke()}
 function label(p,str,col){ctx.font='bold 12px Arial';let w=ctx.measureText(str).width+16,h=23,x=clamp(p[0]-w/2,3,cw-w-3),y=clamp(p[1]-h/2,3,ch-h-3);ctx.fillStyle='#10191fee';ctx.beginPath();ctx.roundRect?ctx.roundRect(x,y,w,h,6):ctx.rect(x,y,w,h);ctx.fill();ctx.fillStyle=col;ctx.textAlign='center';ctx.fillText(str,x+w/2,y+16)}
 ctx.save();ctx.shadowColor='#0007';ctx.shadowBlur=3;
 if(!scaleMode&&m.axes.length){
 let ps=m.axes.map(a=>a[0]).concat(m.axes.map(a=>a[1])).map(show);
 ctx.beginPath();ctx.moveTo(...ps[0]);for(let i=0;i<8;i++){let a=ps[(i+7)%8],b=ps[i],c=ps[(i+1)%8],d=ps[(i+2)%8];ctx.bezierCurveTo(b[0]+(c[0]-a[0])*.17,b[1]+(c[1]-a[1])*.17,c[0]-(d[0]-b[0])*.17,c[1]-(d[1]-b[1])*.17,...c)}
 ctx.setLineDash([5,5]);ctx.strokeStyle='#fff';ctx.lineWidth=1.6;ctx.stroke();ctx.setLineDash([]);
 for(let i of [0,1,2,3].sort((a,b)=>(a===active)-(b===active))){
 let [a,b]=m.axes[i].map(show),col=colors[i];line(a,b,'#13191d70',3.6);line(a,b,col,i===active?2.8:2);
 [a,b].forEach((p,k)=>{
 if(m.weak.includes(i*2+k)){dot(p,'#b93819',9);ctx.fillStyle='#fff';ctx.font='bold 13px Arial';ctx.textAlign='center';ctx.fillText('!',p[0],p[1]+5)}
 else dot(p,col,i===active?6:5)
 });
 let j=i===2?1:0,p=j?b:a,q=j?a:b,r=dist(p,q)||1;
 label([p[0]+(p[0]-q[0])*26/r,p[1]+(p[1]-q[1])*24/r],'D'+(i+1),col)
 }
 }
 if(m.frame?.points)for(let pt of m.frame.points){
   const [u,v]=show(pt);ctx.lineWidth=2;ctx.strokeStyle=m.frame.valid?'#25d99b':'#ffac54';
   ctx.strokeRect(u-9,v-9,18,18);
 }
 ctx.restore();
 if(drag?.pt){
 let [a,b]=show(drag.pt),r=55,u=a>cw/2?75:cw-75,v=b>ch/2?85:ch-85;
 ctx.save();ctx.beginPath();ctx.arc(u,v,r,0,2*Math.PI);ctx.fillStyle='#222';ctx.fill();ctx.clip();ctx.drawImage(img,u-drag.pt[0]*view.k*3,v-drag.pt[1]*view.k*3,img.width*view.k*3,img.height*view.k*3);
 line([u-25,v],[u+25,v],'#ff5d18',1.5);line([u,v-25],[u,v+25],'#ff5d18',1.5);ctx.restore();
 ctx.beginPath();ctx.arc(u,v,r,0,Math.PI*2);ctx.lineWidth=3;ctx.strokeStyle='white';ctx.stroke()
 }
}
function update(){
 if(!m)return;
 if(!m.welcome)paintResult();drawTools();stonePaint();draftSoon();
 $('undo').disabled=!historyStack.length;draw()
}
function setZoom(k,p=[cw/2,ch/2]){if(!img)return;let old=view.k;view.k=clamp(k,.5*Math.min(cw/img.width,ch/img.height),zoom*16);view.x+=(p[0]-cw/2)*(1/old-1/view.k);view.y+=(p[1]-ch/2)*(1/old-1/view.k);draw()}
on('plus',()=>setZoom(view.k*1.35));on('minus',()=>setZoom(view.k/1.35));on('percent',()=>defaultView());on('fit',()=>defaultView(true));
on('expand',()=>{$('visual').classList.toggle('big');document.body.style.overflow=$('visual').classList.contains('big')?'hidden':''});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('visual').classList.contains('big')&&!$('modal').open)$('expand').click()});
on('hide',()=>{hidden=!hidden;$('hide').style.opacity=hidden?.6:1;draw()});
function local(e){let r=C.getBoundingClientRect();return [e.clientX-r.x,e.clientY-r.y]}
C.onwheel=e=>{e.preventDefault();setZoom(view.k*Math.exp(-.0015*e.deltaY),local(e))};
let touches=new Map(),pinch=0;
C.onpointerdown=e=>{
 if(!img||busy)return;
 C.setPointerCapture(e.pointerId);let p=local(e);touches.set(e.pointerId,p);if(touches.size>1){pinch=dist(...touches.values());drag=null;return}
 let nearest=23,hit;let pts=scaleMode?points:m.axes.flat();if(scaleMode)pts.forEach((pt,i)=>{let d=dist(p,show(pt));if(d<nearest){nearest=d;hit=i}});
 drag={p};
 if(hit!==undefined){
 drag.pt=pts[hit];drag.original=[...drag.pt];draw()
 }else if(scaleMode)drag.add=true
};
C.onpointermove=e=>{
 if(!touches.has(e.pointerId))return;
 let p=local(e);touches.set(e.pointerId,p);if(touches.size>1){let [a,b]=touches.values(),d=dist(a,b);if(pinch)setZoom(view.k*d/pinch,[(a[0]+b[0])/2,(a[1]+b[1])/2]);pinch=d;return}
 if(!drag)return;let dx=p[0]-drag.p[0],dy=p[1]-drag.p[1];
 if(drag.pt){drag.pt[0]=clamp(drag.original[0]+dx/view.k,0,img.width);drag.pt[1]=clamp(drag.original[1]+dy/view.k,0,img.height);if(!scaleMode){m.altered=true}update()}
 else if(!drag.add||Math.hypot(dx,dy)>6){drag.add=false;view.x=clamp(view.x-dx/view.k,0,img.width);view.y=clamp(view.y-dy/view.k,0,img.height);drag.p=p;draw()}
};
C.onpointerup=C.onpointercancel=e=>{touches.delete(e.pointerId);if(drag?.add&&e.type==='pointerup'){if(points.length===2)points=[];points.push(source(local(e)))}drag=null;update()};
function stopScale(){scaleMode=false;points=[];$('scalePanel').hidden=true;$('axis').classList.add('selected');$('scale').classList.remove('selected')}
on('scale',()=>openFrame());
on('axis',()=>{hidden=false;stopScale();defaultView();update()});
// Undo is for the readings. GPS and position are not part of it.
on('undo',()=>{if(historyStack.length){const now=m;m=historyStack.pop();for(const k of ['gps','gpsOff','position','route','lanes','centreLane','left','right'])m[k]=now[k];dirty=true;stopScale();setInputs()}});
on('reset',()=>{snapshot();let {axes,tag,scale,ready,weak,mm,manual,mixed,frame,mode}=cp(original);Object.assign(m,{axes,tag,scale,ready,weak,mm,manual,mixed,frame,mode,altered:false});stopScale();hidden=false;defaultView();update()});
$('volume').oninput=()=>{m.vol=+$('volume').value;dirty=true;m.checked=false;update()};
// The normal test: one photo for the record, then four diameters read with a
// ruler or tape. Nothing printed is needed.
let rulerNext=false;
function rulerTest(){
 if(busy)return toast('Wait for the current scan to finish.');
 if(!routeCanStart())return;
 replace(()=>{rulerNext=true;openPhone()})
}
on('edit',()=>typeDiameters());
// Checking a saved photo result: its own numbers stay out of the boxes, so the
// ruler is read without knowing them.
function typeDiameters(ruler=false,saved=false){
 let {ds}=values(m);
 modal('Four diameters','<p>'+(ruler?'Measure across the sand with a ruler or tape, in millimetres. Measure straight across first, then turn 45° each time.':'Optional fallback for four independently measured diameters in millimetres. All four values are required.')+'</p><div class="form">'+ds.map((d,i)=>'<label>D'+(i+1)+' · '+i*45+'°<input type="number" inputmode="decimal" min="0.01" step="any" id="d'+i+'" placeholder="'+(saved||ruler?'mm':format(d))+'" value="'+(m.manual[i]??'')+'"></label>').join('')+'</div><p id="manualWarn" class="fieldWarn" role="alert"></p><div class="actions"><button class="btn dark" id="setD">Apply readings</button><button class="btn" id="allAuto">'+(ruler?'Not now':'Use photo')+'</button></div>');
 on('setD',()=>{let vals=ds.map((_,i)=>$('d'+i).value===''?null:+$('d'+i).value);if(vals.some(x=>!(x>0&&x<10000)))return toast('Enter all four diameters in millimetres.');
  const doubt=manualDoubt(vals),button=$('setD');
  if(doubt&&button.dataset.sure!==vals.join()){button.dataset.sure=vals.join();button.textContent='Use these readings';$('manualWarn').textContent=doubt;return}
  snapshot();m.manual=vals;closeM();update();if(saved&&recordId)commitRecord(false);else if(!m.sample&&!recordId)saveRecord()});
 on('allAuto',()=>{if(ruler)return closeM();snapshot();m.manual=[null,null,null,null];closeM();update()})
}
function manualDoubt(v){
 const low=Math.min(...v),high=Math.max(...v);
 return low<80?'A patch under 80 mm is very small. Check you entered millimetres.':high>600?'A patch over 600 mm is very large. Check the readings.':high>low*1.25?'These diameters differ by more than 25%. Check for a typing mistake.':''
}
on('formula',()=>showCalculation());
function run(mode='auto',series=null){
 let f= Math.min(1,1440/Math.max(img.width,img.height)),a=document.createElement('canvas');a.width=Math.round(f*img.width);a.height=Math.round(f*img.height);
 if(series){a.width=series.w;a.height=series.h;m.burst=series.audit;m.vol=m.synthetic?50:m.vol;m.name=m.synthetic?'Three-shot simulation':series.audit.mode==='Phone photo'?'Phone photo':'Three-shot capture'}
 let g=a.getContext('2d');if(!series)g.drawImage(img,0,0,a.width,a.height);
 let res=series?series.scan:measurePhoto(g.getImageData(0,0,a.width,a.height).data,a.width,a.height,mode,false,{...m.tool,...photoView(img.width,img.height,usualLens(m.stated)?m.stated:null)});
 const convert=p=>[p[0]*img.width/a.width,p[1]*img.height/a.height];
 m.frame=res.frame;m.altered=false;m.frame.points=res.frame.points.map(convert);
 if(m.frame.valid){
  m.frame.corners=res.frame.corners.map(convert);
  if(m.frame.compact){m.frame.pixelsPerMM*=img.width/a.width;m.frame.origin=convert(m.frame.origin)}
 }
 // The spreader's sizes are measured once and kept under Spreaders.
 if(!m.synthetic)m.spacingChecked=m.frame.spreader?true:m.frame.compact?pairChecked:frameChecked;
 m.tag=null;m.scale=null;
 m.mode=mode;m.weak=res.weak;/* Two obscured endpoints annotated on the bundled example only. */if(m.sample&&!m.synthetic)m.weak=[...new Set([...m.weak,3,5])];m.mixed=res.mixed;m.ready=res.good;m.auto=true;
 m.axes=res.axes.map(pair=>pair.map(convert));if(!res.good&&!m.frame.valid){
 let r=Math.min(img.width,img.height)*.285,center=[img.width/2,img.height/2];m.axes=Array.from({length:4},(_,i)=>[polar(center,r,i*Math.PI/4),polar(center,-r,i*Math.PI/4)]);m.weak=[0,1,2,3,4,5,6,7]}
 if(res.tag&&!m.scale)m.tag=res.tag.map(convert);
 
 m.manual=[null,null,null,null];m.checked=false;hidden=false;stopScale()
}
on('auto',()=>{
 if(m.burst)return m.synthetic?demoMenu():openScanner();
 modal('Rescan patch','<p>Recheck the photograph and replace the current diameter guides. Manual readings will be cleared. Keep both targets or the whole frame in view.</p><label>Lighting profile<select id="mode"><option value="auto">Automatic</option><option value="shade">Sun with shadows</option><option value="flat">Even light / overcast</option></select></label><div class="actions"><button id="run" class="btn dark">Detect edges</button></div>');
 $('mode').value=m.mode;on('run',async()=>{closeM();busy=true;$('loading').hidden=false;await new Promise(r=>setTimeout(r,45));try{snapshot();run($('mode').value);defaultView();update()}finally{busy=false;$('loading').hidden=true}})
});
function showWork(){ $('work').hidden=false;$('log').hidden=true;$('analyse').classList.add('on');$('register').classList.remove('on');window.scrollTo(0,0)}
on('analyse',showWork);
function acceptFile(photo,sourceType,saved,series=null){
 if(busy)return;
 if(!saved&&photo.type&&!/^image\/(png|jpeg|jpg|webp|avif|gif|heic|heif|bmp)$/i.test(photo.type))return toast('Use a JPEG, PNG or iPhone photo.');
 const fieldInput=!saved&&['file','camera'].includes(sourceType);
 if(fieldInput&&!series&&!routeCanStart())return;
 // A failed photo is being taken again: keep what was typed for that patch.
 const again=!!m&&sourceType==='camera'&&!m.sample&&!recordId&&!values(m).depth&&(!pendingPosition||pendingPosition===m.position);
 const byRuler=rulerNext&&sourceType==='camera'&&!series;rulerNext=false;
 const assigned=fieldInput?(series?series.slot:routeProgress?.slot):null;
 if(!saved)stoneSync();
 const seq=++loadSeq;$('locate').disabled=false;
 busy=true;showWork();$('loading').hidden=false;
 let im=new Image(),url=URL.createObjectURL(photo),remade=false;
 im.onload=async()=>{
 try{
 if(seq!==loadSeq)return;
 const bytes=saved?null:await photoRead(photo),gps=saved?null:gpsFromJPEG(bytes.slice(0,1024*1024));
 let last=m;$('work').classList.remove('starting');
 img=im;blob=photo;
 setBackdrop(im);lift=false;$('light').classList.remove('lit');historyStack=[];active=0;hidden=false;stopScale();recordId=saved?.id||null;dirty=sourceType==='draft'||!saved&&sourceType!=='sample';
 if(saved){
 // Looking at an old test must not move the next patch to that test's road.
 if(sourceType==='saved'){pendingPosition='';testerNext??=$('tester').value}
 if(sourceType==='saved'&&!roadMemory)roadMemory=Object.fromEntries(['road','project','lot','chain','direction'].map(k=>[k,$(k).value]));
 openTime=saved.time??saved.openTime??null;m=cp(saved.m);original=cp(saved.original||m);fields.forEach(k=>$(k).value=saved.fields[k]||'');stoneAt=stoneKey()}
 else{
 if(roadMemory?.road.trim()&&!pendingPosition)for(const k in roadMemory)$(k).value=roadMemory[k];
 roadMemory=null;openTime=null;
 m=newState(sourceType==='sample'?'IMG_6973.jpeg':photo.name||'Camera photo',sourceType==='sample');
 m.gps=gps||null;if(sourceType==='file')m.imported=true;
 // The view the photo states for itself, for this look and any rescan.
 if(!series&&sourceType!=='sample'){const lens=photoLens(bytes);if(lens)m.stated=lens}
 m.synthetic=sourceType==='simulation';
 if(m.synthetic){m.sample=true;m.name='Lighting test';m.spacingChecked=true}
 if(last&&!m.sample){
  m.lanes=last.lanes;m.centreLane=last.centreLane;m.right=last.right;m.left=last.left;m.vol=last.vol||50;
  m.position=pendingPosition||(last.sample||again?last.position:'');
 }
 if(!m.sample){m.tool=series?.tool||currentTool();m.vol=m.tool.vol}
 m.spacingChecked=m.synthetic||frameChecked;pendingPosition='';
 
 let old=Object.fromEntries(fields.map(k=>[k,$(k).value]));
 fields.forEach(k=>$(k).value=!m.sample&&['project','road','chain','lot','surface','tester','direction',...(last?.welcome||again?['offset']:[]),...(again?['notes']:[])].includes(k)?old[k]:'');
 $('tester').value=(testerNext??$('tester').value)||pref('tester');testerNext=null;$('lighting').value=m.sample?'Mixed shade':'Unconfirmed';$('date').value=sourceType==='camera'?(series?.audit.capturedAt||now()):'';
 if(assigned)routeAttach(m,assigned);
 if(!m.sample)stoneShow();
 run('auto',series);if(series)m.mixed=series.audit.rows.some(r=>r.mixed);if(m.mixed)$('lighting').value='Mixed shade';if(m.synthetic&&!series)$('lighting').value=['overcast','pairCloud'].includes(demoLight)?'Overcast':['shade','pairShade'].includes(demoLight)?'Mixed shade':'Direct sun';
 original=cp(m);
 }
 resize();setInputs();
 if(sourceType==='camera'&&series){
  if(series.fix&&!m.gps){
   if(values(m).depth)$('locate').disabled=true;
   else if(photoGate(m)!=='spacing')getGPS(series.fix,true)
  }
  await autoResult(series.fix)
 }else if(sourceType==='camera'&&!m.gps&&pref('autoGPS')!=='0')getGPS(null,true);
 if(byRuler||sourceType==='file'&&!m.frame?.valid){hidden=true;draw();typeDiameters(true)}
 }catch(e){toast('Unable to analyse this image. Try a smaller JPEG.');console.error(e)}
 finally{busy=false;$('loading').hidden=true;URL.revokeObjectURL(url)}
 };
 im.onerror=()=>{URL.revokeObjectURL(url);
  // The file may be gone while its bytes are still here.
  if(!remade&&photoBytes.has(photo)){remade=true;photo=photoMade(photoBytes.get(photo),photo.type);im.src=url=URL.createObjectURL(photo);return}
  busy=false;$('loading').hidden=true;toast('Photo unsupported. Try JPEG or PNG.')};im.src=url
}
function replace(fn){if(dirty&&!m.sample)confirmM('Replace unsaved test?','The current changes will be lost.','Replace',()=>{draftClear();fn()});else fn()}
function example(){fetch('field.jpg').then(r=>r.blob()).then(b=>acceptFile(b,'sample')).catch(()=>toast('Example unavailable. Import a photograph.'))}
on('sample',()=>replace(example));on('import',()=>$('file').click());
for(let id of ['file','camera'])$(id).onchange=()=>{phoneOpen=false;outBack=false;cameraNote(false);let f=$(id).files[0];$(id).value='';if(!f)return;
 // The camera button asked about an unsaved test before it opened the camera.
 if(id==='camera'&&!rulerNext)phoneShot(f);else replace(()=>acceptFile(f,id))};
fields.forEach(k=>$(k).oninput=()=>{dirty=true;m.checked=false;stationUpdate();update();placeKeep()});
// The road typed in for tests outside a run comes back if iOS closes the app
// that day. A run keeps its own road.
const placeFields=['road','project','lot','chain','direction'],placeKey='sandpatch.place.v1';
function placeKeep(){
 if(recordId||m.route||!m.welcome&&m.sample||routeActive())return;
 persist(placeKey,JSON.stringify({day:now().slice(0,10),...Object.fromEntries(placeFields.map(k=>[k,$(k).value]))}))
}
function placeRestore(){
 let p;try{p=JSON.parse(pref(placeKey))}catch{}
 if(!p||p.day!==now().slice(0,10)||routeActive())return;
 for(const k of placeFields)if(typeof p[k]==='string'&&!$(k).value)$(k).value=p[k]
}
// Stone size in the existing seal. Each road keeps its own current size: set on
// one patch, it fills every later patch on that road until it is changed.
// The names are the existing surface choices in the seal design workbook, which
// matches them as written, so Excel must carry the same words.
const stoneSizes=['5','7','10','14','16','20'],stonePref='sandpatch.stone.v1';
const stoneOthers=['Granular','Primed','Primer Seal','Bridge deck','MicroSurfacing','New Asphalt (warm)','Profiled asphalt','NOT Profiled asphalt','N/A'];
const stoneSurface=v=>({5:'5 & 7mm',7:'5 & 7mm',10:'10mm',14:'14 & 16 & 20mm',16:'14 & 16 & 20mm',20:'14 & 16 & 20mm','Bridge deck':'Bridge deck '})[v]||(stoneOthers.includes(v)?v:'');
const stoneSize=v=>stoneSizes.includes(v)?v:'';
const stoneText=v=>stoneSize(v)?v+' mm':v;
// The workbook's texture bands are in steps of 0.1 mm with gaps between them.
const texture1=d=>d?(Math.round(+(d*10).toFixed(6))/10).toFixed(1):'';
let stoneAt='',stoneUnnamed={value:'',used:false};
const stoneKeyOf=f=>{const [project,road]=['project','road'].map(k=>String(f[k]??'').trim().replace(/\s+/g,' ').toLowerCase());return road?JSON.stringify([project,road]):''};
const stoneKey=()=>stoneKeyOf({project:$('project').value,road:$('road').value});
// Kept here while the phone is too full to write the setting down.
let stoneHeld=null;
function stoneRoads(){if(stoneHeld)return stoneHeld;try{return JSON.parse(pref(stonePref))||{}}catch{return {}}}
function stoneKeep(key,value,last){
 const all=stoneRoads();all[key]={value,last:last??all[key]?.last??''};const text=JSON.stringify(all);persist(stonePref,text);stoneHeld=pref(stonePref)===text?null:all
}
// A restored backup has the tests but not the setting, so fall back to the newest test.
function stoneDefault(key){
 const kept=stoneRoads()[key];
 return kept?kept.value:records.find(r=>!r.m.sample&&r.fields.stone&&stoneKeyOf(r.fields)===key)?.fields.stone||''
}
function stoneShow(){
 const key=stoneKey();
 if(key&&stoneUnnamed.value){if(!stoneUnnamed.used)stoneKeep(key,stoneUnnamed.value);stoneUnnamed={value:'',used:false}}
 guideNamed();$('stone').value=key?stoneDefault(key):stoneUnnamed.value;stoneAt=key;stonePaint()
}
// Typing another road name brings up that road's size, never the last road's.
function stoneSync(){
 if(!m||recordId||m.route||m.sample&&!m.welcome)return;
 const key=stoneKey(),was=$('stone').value;if(key===stoneAt)return;
 if(was&&key&&stoneAt&&JSON.parse(key)[1]===JSON.parse(stoneAt)[1]&&!stoneDefault(key))stoneKeep(key,was);
 stoneShow();
 if(was&&!$('stone').value&&!m.welcome)toast('Different road. Set its existing stone size.')
}
for(const k of ['road','project'])$(k).addEventListener('change',stoneSync);
function stoneSet(value){
 stoneSync();$('stone').value=value;
 if(!recordId){if(stoneAt)stoneKeep(stoneAt,value);else stoneUnnamed={value,used:false}}
 // The newest test on the road: the next patches take the new size straight away.
 else if(stoneRoads()[stoneKey()]?.last===recordId)stoneKeep(stoneKey(),value,recordId);
 if(!m.welcome){dirty=true;m.checked=false}
 update();stonePaint()
}
// Correcting the newest patch carries on to the next one. Correcting an older
// patch changes that patch only.
function stoneSaved(row,fresh){
 const key=stoneKeyOf(row.fields);
 if(!key){stoneUnnamed.used=true;return}
 if(fresh||stoneRoads()[key]?.last===row.id)stoneKeep(key,row.fields.stone||'',row.id)
}
function stonePaint(){
 const v=$('stone').value;
 $('stoneLine').hidden=!m||m.sample;
 for(const id of ['stoneHome','stoneLine']){
  $(id).classList.toggle('unset',!v);
  $(id).innerHTML='<span>Existing road stone</span><b>'+(v?esc(stoneText(v)):'Not set')+'</b><em>'+(v?'Change':'Set size')+'</em>'
 }
 guidePaint()
}
const stoneButtons=()=>'<div class="stoneGrid">'+stoneSizes.map(s=>'<button type="button" class="btn" data-stone="'+s+'" aria-label="'+s+' millimetres" aria-pressed="'+($('stone').value===s)+'">'+s+'</button>').join('')+'<button type="button" class="btn" id="stoneOther">Other</button></div>';
function stonePick(done=closeM,typing=false){
 stoneSync();
 const v=$('stone').value,odd=v&&!stoneSizes.includes(v),last=recordId&&stoneRoads()[stoneKey()]?.last===recordId;
 modal('Existing road stone','<p>'+(recordId?(last?'Changes this saved test and the patches you do next.':'Changes this saved test only.'):v?'Used from here on, until you change it again. Saved patches keep their size.':'Used for every patch on this road until you change it.')+'</p><p>Size in mm</p>'+stoneButtons()+
 '<div id="stoneType"'+(odd||typing?'':' hidden')+'><p>Other surfaces</p><div class="skipGrid">'+stoneOthers.map(t=>'<button type="button" class="btn" data-stone="'+t+'" aria-pressed="'+(v===t)+'">'+t+'</button>').join('')+'</div></div>'+(v?'<button class="btn full" id="stoneClear">Clear</button>':''));
 $('body').querySelectorAll('[data-stone]').forEach(b=>b.onclick=()=>{stoneSet(b.dataset.stone);done()});
 on('stoneOther',()=>{$('stoneType').hidden=false;$('stoneType').scrollIntoView({block:'nearest'})});
 if(v)on('stoneClear',()=>{stoneSet('');done()})
}
// The camera saves without a save box, so ask for a new road's stone before the
// first photo. Asked once for each road; it can still be set later.
const stoneAsked=new Set();
function stoneFirst(go){
 stoneSync();const key=stoneKey();
 if(recordId||$('stone').value||stoneAsked.has(key))return go();
 const next=()=>{stoneAsked.add(key);closeM();go()};
 stonePick(next);
 $('body').insertAdjacentHTML('beforeend','<button class="textBtn" id="stoneSkip">Not now</button>');on('stoneSkip',next)
}
for(const id of ['stoneHome','stoneLine'])on(id,()=>{
 if(busy)return;
 // On a saved test with nothing else changed, the new size is saved at once.
 const clean=recordId&&!dirty,was=$('stone').value;
 stonePick(()=>{closeM();if(clean&&recordId&&$('stone').value!==was&&values(m).depth)commitRecord(false)})
});
for(const id of ['guideHome','guideLine'])on(id,()=>{if(!busy)guidePick()});
// Every spot of the cross-section, left to right: what is saved, and its short name.
function laneSpots(s){
 const out=[],lane=(name,spots)=>out.push({name,spots:spots.map(p=>[name+' · '+p,p])}),shoulder=name=>out.push({name,side:true,spots:[[name+' shoulder','SH']]});
 if(s.left)shoulder('Left');
 for(let j=0;j<s.lanes;j++)if(s.centreLane&&j===(s.lanes-1)/2)lane('Centre lane',['Left WP','Diff','Right WP']);else lane('Lane '+(j+1),j<s.lanes/2?['Left WP','Diff','Right WP']:['Right WP','Diff','Left WP']);
 if(s.right)shoulder('Right');
 return out
}
function roadView(){
 if(typeof routePaint==='function')routePaint();
 let gps=m.gps;
 $('gps').textContent=m.welcome?(pref('autoGPS')==='0'?'GPS off in preferences':'GPS requested on capture'):gps?gps.lat.toFixed(6)+', '+gps.lon.toFixed(6)+' · '+gps.source+(gps.acc?' · ±'+Math.round(gps.acc)+' m':''):'No GPS attached';
 if(gps){let b=document.createElement('button');b.className='textBtn';b.style.marginLeft='12px';b.textContent='Remove';b.onclick=()=>{m.gps=null;m.gpsOff=true;dirty=true;m.checked=false;roadView();update()};$('gps').append(b)}
 if(m.route)return routeReview();
 const s=laneSpots(m).map(l=>'<div class="lane '+(l.side?'side':'')+'"><small>'+l.name+'</small><div>'+l.spots.map(([val,p])=>'<button data-position="'+val+'" class="'+(m.position===val?'sel':'')+'">'+p+'</button>').join('')+'</div></div>').join('');
 $('profile').innerHTML=s;$('profile').querySelectorAll('button').forEach(b=>b.onclick=()=>{pendingPosition='';m.position=m.position===b.dataset.position?'':b.dataset.position;dirty=true;m.checked=false;roadView();update()});
 stationUpdate();$('roadstatus').textContent=m.position||'Select the test position facing increasing chainage.'
}
on('layout',()=>{modal('Road layout','<p>Lanes are numbered left to right facing increasing chainage. Check inner and outer wheel path labels against traffic direction.</p><label>Lane count<select id="lanes">'+[1,2,3,4,5,6].map(n=>'<option>'+n+'</option>').join('')+'</select></label><p id="midRow"><label><input id="midLane" type="checkbox"> The middle lane is a centre lane, such as a turning lane</label></p><p><label><input id="left" type="checkbox"> Left shoulder</label><label><input id="right" type="checkbox"> Right shoulder</label></p><button id="setRoad" class="btn dark">Apply layout</button>');$('lanes').value=m.lanes;$('left').checked=m.left;$('right').checked=m.right;$('midLane').checked=!!m.centreLane;const odd=()=>+$('lanes').value%2===1&&+$('lanes').value>1;$('lanes').onchange=()=>$('midRow').hidden=!odd();$('lanes').onchange();on('setRoad',()=>{m.lanes=+$('lanes').value;m.centreLane=odd()&&$('midLane').checked;m.left=$('left').checked;m.right=$('right').checked;m.position='';dirty=true;m.checked=false;roadView();update();closeM()})});
// Watch the position while the camera is open, so a good fix is usually ready
// at the shutter. A photo that is still waiting for its fix keeps its own watch
// when the next one is taken. It stops after a while, or once the phone drives
// off, so a fix from the next stop is never attached to it.
const gpsGood=20,gpsLimit=200;
const gpsWaits=new Set(),gpsPatience=25,gpsAway=45000;
let locator=null,locationProblem='';
// While a project is open the phone keeps its position ready, so a photo mostly
// has one at once. Nothing is kept while driving.
let warmId=null,warmFix=null;
const gpsFix=pos=>({lat:pos.coords.latitude,lon:pos.coords.longitude,source:'Device GPS',acc:pos.coords.accuracy,at:new Date(pos.timestamp).toISOString()});
function gpsWarm(){
 const on=!document.hidden&&!!navigator.geolocation&&pref('autoGPS')!=='0'&&!!routeActive();
 if(on===(warmId!==null))return;
 if(!on){navigator.geolocation.clearWatch(warmId);warmId=null;return}
 try{
  warmId=navigator.geolocation.watchPosition(pos=>{
   if(pos.coords.speed>3)warmFix=null;
   else if(pos.coords.accuracy<=gpsLimit)warmFix=gpsFix(pos)
  },()=>{},{enableHighAccuracy:true,maximumAge:0})
 }catch{}
}
// `spot` is the run and stop of the photo. Work at another stop ends the wait.
function startLocator(spot){
 if(!locator?.shot)locator?.finish();locator=null;
 if(spot!==undefined)for(const w of [...gpsWaits])if(w.spot!==spot)w.finish();
 if(!navigator.geolocation)return null;
 const s={spot,best:null,shot:false,done:false,timer:0,watch:null};
 s.promise=new Promise(resolve=>s.resolve=resolve);
 s.finish=()=>{
  if(s.done)return;s.done=true;clearInterval(s.timer);gpsWaits.delete(s);
  if(s.watch!==null)navigator.geolocation.clearWatch(s.watch);
  s.resolve(s.best)
 };
 s.take=()=>{
  s.shot=true;s.from=Date.now();
  if(s.best?.acc<=gpsGood&&!s.warm)s.finish();
  else if(!s.done){
   // The phone's own camera can stop the page. Only time in which a fix could
   // have come counts, up to a limit on the clock.
   let n=0;gpsWaits.add(s);
   s.timer=setInterval(()=>{if(!document.hidden)n++;if(n>=(s.best?8:gpsPatience)||Date.now()-s.from>gpsAway)s.finish()},1000)
  }
  return s.promise
 };
 locationProblem='';
 if(warmFix&&Math.abs(Date.now()-Date.parse(warmFix.at))<15000){s.best=warmFix;s.warm=true}
 try{
  s.watch=navigator.geolocation.watchPosition(pos=>{
   if(s.done)return;
   // The page can sleep through the limit and wake up at the next stop.
   if(s.shot&&Date.now()-s.from>gpsAway){s.finish();return}
   const acc=pos.coords.accuracy;
   if(!(acc<=gpsLimit)){locationProblem='rough';return}
   if(Date.now()-pos.timestamp>20000)return;
   if(s.shot&&pos.coords.speed>3){s.finish();return}
   const fix=gpsFix(pos);
   // The first answer can be a few seconds old. It only counts if no other comes.
   if(Date.now()-pos.timestamp>3000){if(!s.best){s.best=fix;s.warm=true}return}
   // While aiming, prefer a recent fix. After the shot, only a better one.
   if(!s.best||acc<=s.best.acc||(!s.shot||s.warm)&&acc<=gpsGood){s.best=fix;s.warm=false}
   locationProblem='';
   if(s.shot&&!s.warm&&s.best.acc<=gpsGood)s.finish()
  },e=>{if(e.code===1){locationProblem='denied';s.finish()}},{enableHighAccuracy:true,timeout:20000,maximumAge:0})
 }catch{s.finish()}
 locator=s;return s
}
function requestFix(){return startLocator()?.take()||Promise.resolve(null)}
function locationHelp(){
 return locationProblem==='denied'?'Location is blocked. In iPhone Settings open Privacy & Security, Location Services, Safari Websites, then choose While Using.':
  locationProblem==='rough'?'Only a rough location is available. Turn on Precise Location in iPhone Settings.':'No GPS fix. Stand in the open and try again.'
}
// `auto` is the fix asked for by a new photo. It belongs to that test, even when
// the test has been saved or the next one started before the fix arrives.
async function getGPS(fix,auto=false){
 if(!navigator.geolocation)return toast('Location is unavailable in this browser.');
 const seq=loadSeq;$('locate').disabled=true;
 if(!fix)toast('Finding device position…');
 const result=await (fix||requestFix());
 while(auto&&busy)await new Promise(r=>setTimeout(r,60));
 if(auto&&savedCaptures.has(seq))return lateGPS(seq,result);
 if(seq!==loadSeq)return;
 $('locate').disabled=false;
 if(!result)return toast(locationHelp());
 m.gps=result;dirty=true;m.checked=false;roadView();update();
 toast(recordId?'GPS attached. Tap Update test to keep it.':!values(m).depth?'GPS found.':m.position?'GPS will be saved with this test.':'GPS found. Now select the road position.')
}
on('locate',()=>{if(m.sample)return toast('Example photo has no GPS. Use a field photo.');confirmM('Attach current GPS?','Only use your current position if you are at this patch. This replaces any photo GPS.','Use current GPS',getGPS)});
on('user',()=>{modal('Field preferences','<label>Tester name<input id="operator" placeholder="Your name"></label><p><label><input id="geo" type="checkbox"> Request GPS on new camera captures</label></p><p><label><input id="autoShot" type="checkbox"> Take the photos by itself when lined up over the spreader</label></p><p>Use Import photo for historical images. Missing GPS stays blank. Records are stored in this browser.</p><button class="btn dark" id="pref">Save preferences</button>');$('operator').value=pref('tester');$('geo').checked=pref('autoGPS')!=='0';$('autoShot').checked=pref('autoShot')!=='0';on('pref',()=>{if($('operator').value!==pref('tester'))testerSet($('operator').value);persist('tester',$('operator').value);persist('autoGPS',$('geo').checked?'1':'0');persist('autoShot',$('autoShot').checked?'1':'0');if(!m.sample&&!$('tester').value)$('tester').value=pref('tester');if(m.welcome)roadView();initials();closeM()})});
function initials(){$('user').textContent=pref('tester').trim().split(/\s+/).map(x=>x.charAt(0)).slice(0,2).join('').toUpperCase()||'?'}
on('guide',()=>openFrame());
on('storage',()=>modal('On this device','<p>This private app processes photos in your browser. Saved tests and original photos remain in this browser on this device. Clearing site data can remove them.</p><p>Use the test register to export CSV readings and print individual reports. Keep your original photos separately.</p>'));
// iOS can drop an open database, most often after the app has been in the
// background. Safari then refuses to open it again from the same page, but does
// so from a new frame inside it. Every use goes through storeTx, which checks
// the connection first and makes a new one if it is lost.
const within=(work,ms)=>{let timer;return Promise.race([work,new Promise((_,bad)=>{timer=setTimeout(()=>bad(Object.assign(Error('Storage did not answer'),{name:'TimeoutError'})),ms)})]).finally(()=>clearTimeout(timer))};
let dbHome=window,dbLost=false;
function dbFrame(){const f=document.createElement('iframe');f.hidden=true;f.title='Storage';document.body.append(f);return f.contentWindow}
function dbOpen(){return new Promise((ok,bad)=>{let req=dbHome.indexedDB.open('sandpatch-trial-v1',2);
 req.onupgradeneeded=()=>{for(const [name,options] of [['tests',{keyPath:'id'}],['drafts',{}]])if(!req.result.objectStoreNames.contains(name))req.result.createObjectStore(name,options)};
 req.onsuccess=()=>{const live=req.result,drop=()=>{if(db===live){db=null;dbLost=true}};live.onclose=drop;live.onversionchange=()=>{live.close();drop()};ok(live)};req.onerror=()=>bad(req.error)})}
async function storeTx(store,mode){
 for(let n=0;;n++){
  let live=db;
  try{
   if(!live){if(n>1)dbHome=dbFrame();live=await within(dbOpen(),6000);db=live}
   await within(new Promise((ok,bad)=>{const tx=live.transaction('tests');tx.objectStore('tests').count('');tx.oncomplete=ok;tx.onabort=tx.onerror=()=>bad(tx.error)}),8000);
   // Photos read before the loss can no longer be opened: read the list again.
   if(dbLost){dbLost=false;setTimeout(()=>refreshBook().catch(()=>{}),0)}
   return live.transaction(store,mode)
  }catch(e){
   if(live&&db===live){db=null;dbLost=true;try{live.close()}catch{}}
   if(n>2)throw e
  }
 }
}
// Everything in one go would pass through Safari's storage process at once, and
// thousands of tests can bring that down. So they are read some at a time.
const storeMany=100;
function storeAll(tab){
 return new Promise((ok,bad)=>{
  const out=[],more=from=>{const q=tab.getAll(from,storeMany);q.onerror=()=>bad(q.error);q.onsuccess=()=>{const list=q.result;for(const r of list)out.push(rowSound(photoOpen(r)));list.length<storeMany?ok(out):more(IDBKeyRange.lowerBound(list.at(-1).id,true))}};more(null)
 })
}
async function storeData(action,arg,again=true){
 const tx=await storeTx('tests',action==='getAll'||action==='get'?'readonly':'readwrite');
 try{
 if(action==='getAll')return await within(new Promise((ok,bad)=>{tx.onabort=tx.onerror=()=>bad(tx.error);storeAll(tx.objectStore('tests')).then(ok,bad)}),60000);
 const out=await within(new Promise((ok,bad)=>{let tab=tx.objectStore('tests'),r=tab[action](action==='add'||action==='put'?photoThin(arg):arg);
 tx.oncomplete=()=>ok(r.result);tx.onabort=tx.onerror=()=>bad(r.error||tx.error)}),20000);
 return action==='get'?rowSound(photoOpen(out)):out
 }catch(e){
  if(!again||!['UnknownError','InvalidStateError','AbortError','TimeoutError'].includes(e?.name))throw e;
  db=null;return storeData(action,arg,false)
 }
}
// The test being worked on is kept as a draft in case iOS closes the app.
let draftTimer=0,draftChain=Promise.resolve();
function draftWrite(value){
 const write=async v=>{
  const tx=await storeTx('drafts','readwrite');
  await new Promise((ok,bad)=>{const tab=tx.objectStore('drafts');v?tab.put(v,'current'):tab.delete('current');tx.oncomplete=ok;tx.onabort=tx.onerror=()=>bad(tx.error)})
 };
 // Always as bytes: Safari cannot open a photo file again once it has been moved
 // from one place in the storage to another, and a draft is moved at every start.
 draftChain=draftChain.catch(()=>{}).then(async()=>write(value?await photoPack(value,true):null));
 return draftChain
}
function draftSave(){
 clearTimeout(draftTimer);draftTimer=0;
 if(!m||m.sample||!blob||!dirty)return;
 // A failed three-shot capture is retaken, not recovered.
 if(!recordId&&m.burst&&!values(m).depth&&photoGate(m)!=='spacing')return;
 draftWrite({id:recordId,openTime,blob,original,m:cp(m),fields:Object.fromEntries(fields.map(k=>[k,$(k).value])),at:Date.now()}).catch(()=>{})
}
function draftSoon(){if(dirty&&m&&!m.sample&&blob&&!draftTimer)draftTimer=setTimeout(draftSave,350)}
function draftClear(){clearTimeout(draftTimer);draftTimer=0;draftWrite(null).catch(()=>{})}
// Every unsaved test found at the start gets its own place, so the next photo can
// never write over it. They stay until they are opened or discarded, oldest first.
const draftKept='kept';let keptDraft=null,keptDrafts=[];
async function draftList(){
 const tx=await storeTx('drafts','readonly');
 return new Promise((ok,bad)=>{
  // Only the unsaved tests. The photos kept beside them can be tens of megabytes.
  const tab=tx.objectStore('drafts'),keys=tab.getAllKeys(),found=[];
  keys.onsuccess=()=>{for(const key of keys.result)if(key==='current'||String(key).startsWith(draftKept)){const q=tab.get(key);q.onsuccess=()=>found.push({key,draft:q.result})}};
  tx.oncomplete=()=>ok(found.filter(x=>photoSize(x.draft)));
  tx.onabort=tx.onerror=()=>bad(tx.error)
 })
}
// Moves a draft to another place, unless it has been written again meanwhile.
async function draftMove(from,to,draft){
 const packed=await photoPack(photoOpen(draft),true),tx=await storeTx('drafts','readwrite');
 return new Promise((ok,bad)=>{
  const tab=tx.objectStore('drafts'),now=tab.get(from);
  now.onsuccess=()=>{if(now.result&&now.result.at===draft.at){tab.put(packed,to);tab.delete(from)}};
  tx.oncomplete=()=>ok(packed);tx.onabort=tx.onerror=()=>bad(tx.error)
 })
}
async function draftHold(){
 const found=await draftList(),current=found.find(x=>x.key==='current');
 if(current){
  const taken=new Set(found.map(x=>x.key));let key=draftKept;
  for(let n=2;taken.has(key);n++)key=draftKept+'-'+n;
  current.draft=await draftMove('current',key,current.draft);current.key=key
 }
 return found.sort((a,b)=>(a.draft.at||0)-(b.draft.at||0))
}
// A test that came back by itself from the safety net is not offered again.
const draftsBack=new Set();
async function draftSettle(){
 for(const x of [...keptDrafts]){
  const stamp=x.draft.id?0:x.draft.m?.burst?.arrived;
  if(!draftsBack.has(x.draft.at)&&!(stamp&&records.some(r=>!keptRows.has(r.id)&&values(r.m).depth&&r.m.burst?.arrived===stamp)))continue;
  const tx=await storeTx('drafts','readwrite');
  await new Promise((ok,bad)=>{tx.objectStore('drafts').delete(x.key);tx.oncomplete=ok;tx.onabort=tx.onerror=()=>bad(tx.error)});
  draftShow(keptDrafts.filter(y=>y!==x))
 }
}
function draftShow(list){keptDrafts=list;keptDraft=list[0]?.draft||null;fieldStatus()}
// Opened: it becomes the test being worked on. Discarded: it is removed.
async function draftRelease(open){
 await draftChain.catch(()=>{});
 const [first,...rest]=keptDrafts;if(!first)return;
 const left=(await draftList()).find(x=>x.key==='current');
 if(left){
  const taken=new Set(keptDrafts.map(x=>x.key));let key=draftKept;
  for(let n=2;taken.has(key);n++)key=draftKept+'-'+n;
  rest.push({key,draft:await draftMove('current',key,left.draft)})
 }
 if(open)await draftMove(first.key,'current',first.draft);
 else{
  const tx=await storeTx('drafts','readwrite');
  await new Promise((ok,bad)=>{tx.objectStore('drafts').delete(first.key);tx.oncomplete=ok;tx.onabort=tx.onerror=()=>bad(tx.error)})
 }
 draftShow(rest)
}
async function draftRecover(){
 try{draftShow(await draftHeld);await draftSettle()}catch{return}
 draftOffer()
}
function draftOffer(){
 const d=photoOpen(keptDraft);
 if(!d?.blob?.size||!m?.welcome||busy||captureSession)return;
 modal('Unsaved test found','<p>SandPatch closed before this test was saved'+(d.at?' ('+esc(new Date(d.at).toLocaleString('en-AU',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}))+')':'')+'.</p><p><b>'+esc([d.fields.road,d.m.position].filter(Boolean).join(' · ')||'No position recorded')+'</b></p><div class="actions"><button class="btn primary" id="draftOpen">Open it</button><button class="btn" id="draftDrop">Discard</button></div>');
 on('draftOpen',async()=>{closeM();try{await draftRelease(true)}catch{return toast('Could not open it. Close the app, open it again and retry.')}const kept=routeDraft(d);acceptFile(kept.blob,'draft',kept)});
 on('draftDrop',()=>confirmM('Discard this test?','Its photo and readings will be removed. This cannot be undone.','Discard',()=>draftRelease(false).catch(()=>toast('Could not discard it.'))))
}
on('save',()=>saveRecord());on('save2',()=>saveRecord());
function filtered(){let q=$('query').value.toLowerCase();return records.filter(r=>passFilter(r)&&[r.id,r.m.position,r.m.tool?.name,r.m.tool?.mark,...Object.values(r.fields)].join(' ').toLowerCase().includes(q))}
function status(r){return r.m.sample?'Example':!values(r.m).depth?'Retake':manualComplete(r.m)?'Manual':sandEstimate(r.m)?'Estimate':r.m.frame?.spreader?'Spreader · not proven':r.m.checked?'Field checked':'Photo · experimental'}
let logShown=60,logTimer;
function renderLog(){
 objectURLs.forEach(s=>URL.revokeObjectURL(s));objectURLs=[];
 paintDeleted();let rows=filtered();const all=rows;showStats(rows);$('count').textContent=rows.length+' test'+(rows.length===1?'':'s');$('csv').disabled=!rows.some(r=>!r.m.sample&&values(r.m).depth);
 rows=rows.slice(0,logShown);
 // Three-shot tests hold a small preview. Loading every full photo can crash the phone.
 const card=(r,i)=>{let url=r.m.burst?.rows?.[r.m.burst.pick]?.preview||'';if(!url){url=URL.createObjectURL(r.blob);objectURLs.push(url)}
 return '<article class="summary"><img alt="Patch" loading="lazy" decoding="async" src="'+esc(url)+'"><div><b>'+esc(r.fields.road||(r.m.sample?'Example photo':r.id))+'</b><p>'+esc([r.fields.lot,r.m.route?(r.m.route.chain===''?'Stop '+(r.m.route.station+1):'Planned CH'):r.fields.direction,r.m.tool?.name,r.m.tool?.mark?'No. '+r.m.tool.mark:'',chainFor(r)?'CH '+chainFor(r):'',r.m.route?placeShown(r.m.route):r.m.position,r.fields.stone?'Existing '+stoneText(r.fields.stone):'',(r.fields.date||'').replace('T',' ')].filter(Boolean).join(' · '))+'</p><span class="pill">'+status(r)+'</span></div><strong>'+(depthText(r.m)||'— mm')+'</strong><button class="btn" data-act="open" data-n="'+i+'">Open</button><button class="btn" data-act="print" data-n="'+i+'">Report</button><button class="delete" data-act="del" data-n="'+i+'">Delete</button></article>'};
 // One test that cannot be drawn must not empty the list.
 $('rows').innerHTML=rows.map((r,i)=>{try{return card(r,i)}catch(e){console.error('List',r.id,e);return '<article class="summary"><div><b>'+esc(r.fields?.road||r.id)+'</b><p>'+esc(String(r.fields?.date||'').replace('T',' ')+' · Part of this test is damaged')+'</p></div><button class="btn" data-act="open" data-n="'+i+'">Open</button><button class="delete" data-act="del" data-n="'+i+'">Delete</button></article>'}}).join('')||'<p class="empty">'+(records.length?'No matching tests.':'Saved field tests will appear here.')+'</p>';
 if(all.length>rows.length){const more=document.createElement('button');more.className='btn full';more.textContent='Show more ('+(all.length-rows.length)+')';more.onclick=()=>{logShown+=60;renderLog()};$('rows').append(more)}
 $('rows').querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>{let i=+b.dataset.n,r=rows[i];if(b.dataset.act==='open')replace(()=>acceptFile(r.blob?.size?r.blob:smallCopy(r).blob,'saved',r));else if(b.dataset.act==='print'){const url=URL.createObjectURL(r.blob);objectURLs.push(url);report(r,url)}else deleteTest(r)})
}
// The deleted test stays in memory, photo and all, until the next one is deleted
// or the app is closed. That is long enough to notice the wrong one went.
let lastDeleted=null;
function deleteTest(r){
 const depth=values(r.m).depth;
 confirmM('Delete this test?',testName(r)+(depth?', '+depthText(r.m):'')+', '+String(r.fields.date||'').replace('T',' ')+'. Its readings and photo are removed from this phone.','Delete',async()=>{
  try{
   if(keptRows.has(r.id))return toast('This photo is still being stored. Try again in a moment.');
   const bytes=await photoRead(r.blob);
   // The chainages after this stop are counted from it.
   if(r.m.route){const store=cp(routeStore),p=store.plans.find(x=>x.id===r.m.route.id);if(p&&kmKeep(p,[r],false))routeWrite(store)}
   await storeData('delete',r.id);if(typeof cloudDeleted==='function')cloudDeleted(r.id);oddAsked.delete(r.id);oddTwins.delete(r.id);
   lastDeleted=bytes?{...r,blob:photoMade(bytes,r.blob.type)}:null;
   if(recordId===r.id){draftClear();homeScreen()}
   await refreshBook();openLog()
  }catch{toast('Could not delete test.')}
 })
}
async function undoDelete(){
 const r=lastDeleted;if(!r||busy)return;
 try{
  if(await storeData('get',r.id))return toast('That spot has a new test by now. Delete the new one first to bring this one back.');
  const s=r.m.route,plan=s&&routeStore.plans.find(p=>p.id===s.id);
  // A moved test keeps its first name, so look at the spot itself as well.
  if(s&&values(r.m).depth&&records.some(x=>x.id!==r.id&&!x.m.sample&&x.m.route?.id===s.id&&x.m.route.key===s.key&&values(x.m).depth))return toast('That spot has a new test by now. Delete the new one first to bring this one back.');
  // Finish day and the backup reminder only look at tests newer than the last file.
  if(r.time<=Math.max(dayAt(),+pref(backupKey)||0))r.time=Date.now();
  await storeRow('add',r);lastDeleted=null;await refreshBook();if(plan?.fixed)await routeFollow(plan);openLog();toast('Test is back.')
 }catch(e){console.error(e);toast('Could not bring the test back. Try again.')}
}
function paintDeleted(){
 $('undoBar').hidden=!lastDeleted;
 if(lastDeleted){$('undoText').textContent='Deleted: '+testName(lastDeleted);on('undoDelete',undoDelete)}
}
async function openLog(){
 $('work').hidden=true;$('log').hidden=false;$('register').classList.add('on');$('analyse').classList.remove('on');$('query').value='';window.scrollTo(0,0);
 try{records=(await allRows(true)).sort((a,b)=>b.time-a.time);syncExcel();logShown=60;renderLog()}catch{$('rows').textContent='Browser storage unavailable. Check privacy and storage settings.'}
}
on('register',openLog);$('query').oninput=()=>{clearTimeout(logTimer);logTimer=setTimeout(()=>{logShown=60;renderLog()},180)};
function dataRow(r){
 let {m,fields:{stone='',...f}}=r,v=values(m);
 return {id:r.id,status:status(r),capture_mode:m.burst?.mode||'Single photo',burst_status:m.burst?compareBurst(m.burst.rows,m.vol).reason:'',max_axis_range_mm:m.burst&&v.depth&&!v.hand?format(Math.max(...(compareBurst(m.burst.rows,m.vol).spread||[])),3):'',depth_range_mm:m.burst&&v.depth&&!v.hand?format(compareBurst(m.burst.rows,m.vol).depthRange,3):'',...f,...(m.route&&typeof laneWay==='function'?{direction:laneWay(m.route),lane_name:m.route.direction,direction_check:laneSure(m.route)?'':'Not sure'}:{}),stop_no:m.route?.chain===''?m.route.station+1:'',...(m.route?.chain===''&&typeof chainShown==='function'?{chain:chainShown(m.route)}:{}),chain_source:m.route?(m.route.chain===''?typeof chainSource==='function'?chainSource(m.route):'Numbered stop':'Run plan'):'',position:m.position,existing_stone_mm:stoneSize(stone),existing_surface:stoneSurface(stone),texture_1dp_mm:v.depth?texture1(listReading(r).texture):'',lat:m.gps?.lat,lon:m.gps?.lon,gps_source:m.gps?.source,accuracy_m:m.gps?.acc,gps_time:m.gps?.at,volume_mL:m.vol,...toolColumns(m.tool),...Object.fromEntries(v.ds.map((v,i)=>['D'+(i+1)+'_mm',format(v,3)])),mean_mm:format(v.mean,3),spreader_mean_mm:spreaderMean(m)?format(spreaderMean(m),3):'',spreader_uncorrected_mm:spreaderPlain(m)?format(spreaderPlain(m),3):'',spreader_correction:spreaderPlain(m)&&photoTrim.spreader!==1?'x '+photoTrim.spreader:'',MTD_mm:format(v.depth,3),manual_axes:m.manual.map((x,i)=>x?'D'+(i+1):'').filter(Boolean).join(' '),scale:v.hand?'Manual':m.frame?.valid?(m.frame.spreader?'Spreader in the patch':m.frame.compact?'Two 64 mm targets':'340 mm frame'):'Unverified',frame_error_mm:format(m.frame?.residual,2),source:v.hand?'Manual':v.depth?m.frame?.spreader?'Spreader photo (not proven)':'Photo (experimental)':'Withheld',reason:v.hand?'':v.gate,lighting_mode:m.mode,photo:m.name}
}
on('csv',()=>{
 const rows=filtered().filter(r=>!r.m.sample&&values(r.m).depth),checks=checkColumn(rows),arr=rows.map(r=>({...dataRow(r),please_check:checks.get(r.id)||''}));if(!arr.length)return;
 const cell=x=>{let s=String(x??'');if(/^[\s]*[=+@-]/.test(s)&&!Number.isFinite(Number(s)))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 // A test outside a run has fewer columns than one in it: each value goes by its name.
 const heads=[...new Set(arr.flatMap(Object.keys))];
 let csv=[heads,...arr.map(r=>heads.map(k=>r[k]))].map(row=>row.map(cell).join(',')).join('\r\n');
 offerFile(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}),'.csv','CSV ready',arr.length+' readings.')
});
async function report(r,url){
 let d=dataRow(r),f=r.fields;
 $('print').innerHTML='<h1>SandPatch Field · '+esc(d.status)+'</h1><h2>'+esc(f.road||d.id)+' · '+(sandEstimate(r.m)?'about ':'')+d.MTD_mm+' mm</h2>'+(sandWords(r.m)?'<p><b>'+sandWords(r.m)+'</b></p>':'')+'<p>'+esc([d.id,f.date,f.project,f.lot,f.tester].filter(Boolean).join(' · '))+'</p><p>'+(d.stop_no?'Stop '+d.stop_no+(d.chain?' · CH '+d.chain+' m':''):'Chainage (m) '+esc(d.chain||'—'))+' · '+esc(d.position||'Position unknown')+(d.chain_source==='Run plan'?' · Planned chainage':'')+' · Offset (m) '+esc(f.offset||'—')+' · '+esc(f.direction)+'</p><p>'+esc([d.lat,d.lon,d.gps_source,d.accuracy_m?'±'+d.accuracy_m+' m':'',f.stone?'Existing '+stoneText(f.stone):'',f.surface,f.lighting].filter(Boolean).join(' · '))+'</p><img id="proof" src="'+url+'"><p>D1–D4 (mm) '+[d.D1_mm,d.D2_mm,d.D3_mm,d.D4_mm].join(' / ')+' · Mean '+d.mean_mm+' mm</p><p>'+esc(d.capture_mode)+' · '+esc(d.burst_status||'No burst check')+'</p><p>Volume '+d.volume_mL+' mL · Scale '+esc(d.scale)+' · Manual axes '+esc(d.manual_axes||'None')+'</p><p>'+esc(toolText(r.m.tool))+'<br>'+esc(dimsText(r.m.tool))+'</p><p>'+esc(f.notes)+'</p><p>Experimental measurement. Verify independently before formal QA use.</p>';
 await $('proof').decode();window.print()
}
document.addEventListener('visibilitychange',()=>gpsWarm());
