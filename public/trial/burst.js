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
  ...(scan.road!==undefined?{road:scan.road}:{}), ...(scan.frame.tube?{tube:scan.frame.tube,view:+scan.frame.view.toFixed(1),height:Math.round(scan.frame.distance),fit:+scan.frame.rms.toFixed(3)}:{}), ...(scan.frame.sandy?{sandy:scan.frame.sandy}:{}),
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
