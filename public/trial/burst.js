'use strict';
// Engineering guardrails for this prototype. These are repeatability checks,
// not a statement of absolute accuracy or published acceptance limits.
const MAX_AXIS_RANGE_MM = 3, MAX_DEPTH_RANGE_MM = 0.05, MAX_DEPTH_RANGE = 0.03;

function burstSample(scan) {
 const T = scan.frame.valid ? toMM(scan) : null;
 const ds = T && scan.good && !scan.weak.length ?
  scan.axes.map(([a,b]) => dist(T(a),T(b))) : null;
 const ok = ds?.length === 4 && ds.every(d => Number.isFinite(d) && d>0);
 return { ds:ok?ds:null, compact:!!scan.frame.compact, mixed:scan.mixed,
  reason:!scan.frame.valid?scan.frame.issue:!scan.good?(scan.cut?'cut':scan.glare?'bright':'shape'):!ok?'edge':'ok',
  weak:scan.weak, ...(scan.over?.length?{over:scan.over}:{}), residual:scan.frame.residual, ...(scan.burnt?{burnt:scan.burnt}:{}),
  // What the camera saw, kept with the test to explain a reading later.
  ...(scan.road!==undefined?{road:scan.road}:{}), ...(scan.frame.tube?{tube:scan.frame.tube,view:+scan.frame.view.toFixed(1),height:Math.round(scan.frame.distance),fit:+scan.frame.rms.toFixed(3)}:{}), ...(scan.frame.sandy?{sandy:scan.frame.sandy}:{}), ...(scan.frame.lens?{lens:scan.frame.lens}:{}),
  ...(ok&&scan.ring?{ring:scan.ring}:{}) };
}
// How far two outlines are apart in size and shape, as a share of the size,
// whichever way round the phone was held.
function ringGap(a,b){
 const n=a.length,mean=(a.reduce((x,y)=>x+y,0)+b.reduce((x,y)=>x+y,0))/(2*n);let best=Infinity;
 for(let k=0;k<2*n;k++){
  let sum=0;
  for(let j=0;j<n;j++){const q=(j+(k>>1))%n,v=k%2?(b[q]+b[(q+1)%n])/2:b[q];sum+=(a[j]-v)**2}
  best=Math.min(best,Math.sqrt(sum/n)/mean)
 }
 return best
}
// How wide this phone's camera sees, 1 for a 26 mm lens, from its own saved
// tests. Photos and live video are kept apart, because they can differ. Every
// test counts once, so one wrong early reading changes nothing. Sand on the rim
// looks like a wider view (a lower figure), so a value above the middle is taken.
// Null until four tests agree well enough.
function learntLens(tests,still){
 const seen=[];
 for(const t of tests){
  const own=(t.rows||[]).filter(r=>r&&r.lens>0&&!!r.still===still&&r.ds).map(r=>r.lens);
  if(own.length)seen.push(med(own));if(seen.length===15)break
 }
 if(seen.length<4)return null;
 seen.sort((a,b)=>a-b);
 const at=q=>seen[Math.round(q*(seen.length-1))],value=at(.6);
 if(at(.8)-at(.4)>.1)return null;
 return Math.abs(value-1)<.04?1:clamp(value,.88,1.4)
}
// The view a photo states for itself: its focal length as on 35 mm film, over
// 26. Null when it is not there. Works for JPEG and for HEIC, where the same
// block of data sits somewhere inside the file.
const usualLens=lens=>lens>=.88&&lens<=1.2;
function photoLens(buf){
 const v=new DataView(buf),bytes=new Uint8Array(buf);
 for(let p=bytes.indexOf(0x45);p>=0&&p+14<bytes.length;p=bytes.indexOf(0x45,p+1)){
  if(v.getUint32(p)!==0x45786966||v.getUint16(p+4)!==0)continue;
  try{
   const off=p+6,order=v.getUint16(off);if(order!==0x4949&&order!==0x4d4d)continue;
   const le=order===0x4949,u=i=>v.getUint16(off+i,le),d=i=>v.getUint32(off+i,le);
   const find=(pos,key)=>{for(let i=0;i<Math.min(u(pos),512);i++){const x=pos+2+12*i;if(u(x)===key)return x+8}throw Error()};
   const lens=u(find(d(find(d(4),0x8769)),0xa405))/26;
   if(lens>0)return lens
  }catch{}
 }
 return null
}
function compareBurst(rows,volume) {
 const fail=reason=>({ok:false,reason});
 const sound=r=>r.ds&&r.ds.length===4&&r.ds.every(d=>Number.isFinite(d)&&d>0);
 if(rows.length!==3)return fail('incomplete');
 // A series taken with spare frames (`of` 5) needs two frames that pass and
 // agree; without spares all three must pass.
 const spare=rows.every(r=>r.of>=5);
 if(spare)rows=rows.filter(sound);
 if(rows.length<(spare?2:3)||!rows.every(sound))return fail('incomplete');
 if(rows.some(r=>r.compact!==rows[0].compact))return fail('kit');
 if(!(volume>0&&volume<=1000))return fail('volume');
 const columns=[0,1,2,3].map(i=>rows.map(r=>r.ds[i]));
 const range=a=>Math.max(...a)-Math.min(...a);
 const spread=columns.map(range);
 const depths=rows.map(r=>4000*volume/(Math.PI*(r.ds.reduce((a,b)=>a+b)/4)**2)),depthRange=range(depths);
 const diameters=columns.map(med);
 const ok=Math.max(...spread)<=MAX_AXIS_RANGE_MM && depthRange<=Math.max(MAX_DEPTH_RANGE_MM,MAX_DEPTH_RANGE*med(depths));
 return {ok,reason:ok?'ok':'disagree',spread,depthRange,diameters:ok?diameters:null};
}
// Recover contrast locally without turning clipped areas into invented edges.
// All geometry and edge checks are applied again on the corrected image.
function shadowCorrection(data,w,h){
 const n=w*h,lum=new Float32Array(n);
 for(let i=0;i<n;i++)lum[i]=(data[4*i]+2*data[4*i+1]+data[4*i+2])/4;
 const light=blur(lum,w,h,Math.max(4,Math.round(Math.min(w,h)*.045)));
 const out=new Uint8ClampedArray(data.length);
 for(let i=0;i<n;i++){
  const value=lum[i];
  const gain=clamp(Math.sqrt(155/Math.max(20,light[i])),.86,1.85);
  const adjusted=gain>1?value+(gain-1)*value*(1-value/255):value*gain;
  const k=adjusted/Math.max(1,value);
  // Plain white stays plain white, so the second look knows it was burnt out.
  const plain=Math.max(data[4*i],data[4*i+1],data[4*i+2])>=253;
  for(let j=0;j<3;j++)out[4*i+j]=plain?data[4*i+j]:data[4*i+j]*k;
  out[4*i+3]=255
 }
 return out;
}
function analyseBurstFrame(data,w,h,tool=null){
 let scan=measurePhoto(data,w,h,'auto',true,tool);
 let sample=burstSample(scan);
 // Never override a geometry or edge rejection using enhancement. The
 // extra pass must support the original edge when the lighting is mixed.
 if(sample.ds&&scan.mixed){
  const alt=burstSample(measurePhoto(shadowCorrection(data,w,h),w,h,'shade',true,tool));
  sample.lightingCheck=true;
  if(!alt.ds||alt.compact!==sample.compact||alt.ds.some((v,i)=>Math.abs(v-sample.ds[i])>MAX_AXIS_RANGE_MM)){
   sample.ds=null;sample.reason='shadow';
  }
 }
 delete scan.edges;
 return {scan,sample};
}
function exposurePlan(caps,settings){
 const e=caps?.exposureCompensation,base=settings?.exposureCompensation;
 if(!e||![base,e.min,e.max].every(Number.isFinite))return null;
 const step=e.step>0?e.step:.1;
 const jump=Math.max(1,Math.round(.55/step))*step;
 const low=base-jump,high=base+jump;
 if(low<e.min-1e-4||high>e.max+1e-4||jump<.2||jump>1)return null;
 return [base,low,high];
}
