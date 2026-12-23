'use strict';
// Coordinates are in mm on the physical frame. The four midpoint targets are
// withheld from the transform and used only to check its predictions.
const frameMM=[[0,0],[340,0],[340,340],[0,340]];
const edgeMM=[[170,0],[340,170],[170,340],[0,170]];
function inspectFrame(data,w,h){
 const gray=new Float32Array(w*h);
 for(let i=0;i<gray.length;i++)gray[i]=(data[i*4]+2*data[i*4+1]+data[i*4+2])/4;
 const targets=marker(gray,w,h);
 const failures={valid:false,count:targets.length,points:targets.map(t=>t.point)};
 if(targets.some(t=>t.pocket))return pairGeometry(targets.map(t=>({...t,sides:squareSides(gray,w,h,t)})),failures);
 if(targets.length!==8)return {...failures,issue:'count'};
 const middle=targets.reduce((a,t)=>[a[0]+t.point[0]/8,a[1]+t.point[1]/8],[0,0]);
 targets.sort((a,b)=>Math.atan2(a.point[1]-middle[1],a.point[0]-middle[0])-Math.atan2(b.point[1]-middle[1],b.point[0]-middle[0]));
 // Try the two possible alternating corner sets, then rotate the nearest
 // upper-left corner to the start to keep the four axes consistent.
 for(let shift=0;shift<2;shift++){
  const at=i=>targets[(i+shift)%8].point;
  const ix=[0,2,4,6].sort((i,j)=>at(i)[0]+at(i)[1]-at(j)[0]-at(j)[1])[0];
  const corners=frameMM.map((p,i)=>at(ix+2*i));
  const map=mapping(corners,frameMM);
  if(!map)continue;
  const errors=edgeMM.map((p,i)=>dist(map(at(ix+2*i+1)),p));
  const residual=Math.max(...errors);
  if(!Number.isFinite(residual)||residual>1.5) continue;
  const widths=targets.flatMap(t=>t.corners.map((p,j)=>dist(map(p),map(t.corners[(j+1)%4]))));
  const lengths=corners.map((p,j)=>dist(p,corners[(j+1)%4]));
  if(Math.min(...lengths)<510||Math.min(...lengths)/Math.max(...lengths)<.75)return {...failures,issue:'angle'};
  if(widths.some(n=>!Number.isFinite(n)||Math.abs(n-32)>2.3))return {...failures,issue:'size'};
  return {...failures,valid:true,corners,residual};
 }
 return {...failures,issue:'geometry'}
}
// Measure a black square between its half-way brightness points. The flood fill
// uses one fixed threshold, so blur, exposure or shade would change its size.
// Returns side lengths in the order corner 0-1, 1-2, 2-3, 3-0.
function squareSides(gray,w,h,target){
 const c=target.corners,at=(x,y)=>{
  const i=Math.floor(x),j=Math.floor(y);if(i<0||j<0||i>=w-1||j>=h-1)return NaN;
  const u=x-i,v=y-j,k=j*w+i;
  return (gray[k]*(1-u)+gray[k+1]*u)*(1-v)+(gray[k+w]*(1-u)+gray[k+w+1]*u)*v
 };
 const edges=c.map((p,i)=>{
  const q=c[(i+1)%4],size=dist(p,q),ux=(q[0]-p[0])/size,uy=(q[1]-p[1])/size,reach=size*.095,shifts=[];
  let nx=uy,ny=-ux;if((target.point[0]-p[0])*nx+(target.point[1]-p[1])*ny>0){nx=-nx;ny=-ny}
  for(let f=.15;f<=.851;f+=.05){
   const x=p[0]+(q[0]-p[0])*f,y=p[1]+(q[1]-p[1])*f,line=[];
   for(let t=-reach;t<=reach;t+=.5)line.push(at(x+nx*t,y+ny*t));
   if(line.some(v=>v!==v))continue;
   const black=Math.min(...line.slice(0,line.length>>1)),white=Math.max(...line.slice(line.length>>1));
   if(white-black<35)continue;
   const mid=(white+black)/2;
   let k=line.length-1;while(k>0&&line[k]<mid)k--;while(k>0&&line[k]>=mid)k--;
   if(k>0)shifts.push(-reach+.5*(k+(mid-line[k])/(line[k+1]-line[k])))
  }
  return shifts.length<8?null:med(shifts)
 });
 if(edges.some(v=>v===null))return null;
 // Moving the two neighbouring edges outwards lengthens this side.
 return c.map((p,i)=>dist(p,c[(i+1)%4])+edges[(i+3)%4]+edges[(i+1)%4])
}
// Trace the average sand edge on the flattened image (2 pixels per mm).
// A real edge wanders between the stones. For each 2 degree direction this
// finds the radius that best divides mostly sand from mostly stone, like
// judging the average edge by eye. Sand and stone brightness are read near
// that direction, so uneven light is followed instead of measured.
function traceSand(rect,N){
 const RAYS=180,MAX=N/2-4,wrap=j=>(j+RAYS)%RAYS,gray=new Float32Array(N*N);
 for(let i=0;i<gray.length;i++)gray[i]=rect[4*i+3]===255?(rect[4*i]+2*rect[4*i+1]+rect[4*i+2])/4:NaN;
 let center=[N/2,N/2],guess=null,result=null;
 const core=[],far=[];
 for(let y=0;y<N;y+=2)for(let x=0;x<N;x+=2){
  const d=Math.hypot(x-N/2,y-N/2),v=gray[y*N+x];
  if(v===v)if(d<50)core.push(v);else if(d>MAX*.97)far.push(v)
 }
 if(core.length<200||far.length<200)return null;
 const sand0=med(core),stone0=med(far);
 for(let pass=0;pass<6;pass++){
  const raw=[];
  for(let j=0;j<RAYS;j++){
   const line=new Float32Array(MAX*3).fill(NaN);
   for(let q=0;q<3;q++){
    const t=(j+(q-1)/3)*2*Math.PI/RAYS,ux=Math.cos(t),uy=Math.sin(t);
    for(let r=0;r<MAX;r++){
     const x=Math.round(center[0]+ux*r),y=Math.round(center[1]+uy*r);
     if(x<0||y<0||x>=N||y>=N)break;
     line[3*r+q]=gray[y*N+x]
    }
   }
   raw.push(line)
  }
  const sand=[],stone=[],cover=[];
  for(let j=0;j<RAYS;j++){
   const a=[],b=[];
   for(let k=-7;k<=7;k++){
    const line=raw[wrap(j+k)],e=guess?guess[wrap(j+k)]:0;
    const [a0,a1,b0,b1]=guess?[e*.62,e*.88,e*1.12,Math.min(MAX,e*1.4)]:[14,70,MAX*.94,MAX];
    for(let r=Math.round(a0);r<a1;r+=3)if(line[3*r+1]===line[3*r+1])a.push(line[3*r+1]);
    for(let r=Math.round(b0);r<b1;r+=3)if(line[3*r+1]===line[3*r+1])b.push(line[3*r+1])
   }
   sand.push(a.length>20?med(a):sand0);stone.push(b.length>20?med(b):stone0)
  }
  for(let j=0;j<RAYS;j++){
   const f=new Float32Array(MAX).fill(NaN),span=Math.max(12,sand[j]-stone[j]);
   for(let r=0;r<MAX;r++){
    let sum=0,n=0;
    for(let q=0;q<3;q++){const v=raw[j][3*r+q];if(v===v){sum+=clamp((v-stone[j])/span,0,1);n++}}
    if(n)f[r]=sum/n
   }
   cover.push(f)
  }
  const radius=[],split=[];
  for(let j=0;j<RAYS;j++){
   const p=new Float32Array(MAX).fill(NaN);let top=MAX;
   for(let r=0;r<MAX;r++){
    let sum=0,n=0;
    for(let k=-3;k<=3;k++){const v=cover[wrap(j+k)][r];if(v===v){sum+=v;n++}}
    if(n>3)p[r]=sum/n;else if(r>40){top=r;break}
   }
   let level=.5;
   if(guess){
    const e=guess[j],mean=(from,to)=>{let sum=0,n=0;for(let r=Math.round(from);r<to;r++)if(p[r]===p[r]){sum+=p[r];n++}return n>3?sum/n:NaN};
    const inner=mean(.6*e,.88*e),outer=mean(1.12*e,Math.min(top,1.4*e));
    split.push(inner-outer>0?inner-outer:0);
    if(inner===inner&&outer===outer)level=(inner+outer)/2
   }
   let sum=0,best=-Infinity,edge=0;
   const from=guess?Math.round(guess[j]*.6):40,to=guess?Math.min(top,Math.round(guess[j]*1.45)):top;
   for(let r=from;r<to;r++){if(p[r]===p[r])sum+=p[r]-level;if(sum>best){best=sum;edge=r+.5}}
   radius.push(edge)
  }
  result={center,radius,split,sand,stone};
  if(pass===5)break;
  let area=0,X=0,Y=0;
  const points=radius.map((r,j)=>polar(center,r,j*2*Math.PI/RAYS));
  points.forEach(([x,y],j)=>{const [u,v]=points[wrap(j+1)],k=x*v-u*y;area+=k;X+=(x+u)*k;Y+=(y+v)*k});
  guess=radius.map((_,j)=>med([-2,-1,0,1,2].map(k=>radius[wrap(j+k)])));
  if(area>0){center=[X/(3*area),Y/(3*area)];if(dist(center,[N/2,N/2])>90)center=[N/2,N/2]}
 }
 return result
}
// Limits set on simulated seals, then checked on patches they were not set on.
const edgeLimits={split:.45,contrast:.3,grain:.05,rough:.065,bump:.2,weakRays:14};
// Average change between points 2 mm apart in a band around the traced edge.
// Stone is grainy and sand is smooth, even when the sand is in shade.
function edgeGrain(rect,N,t,from,to){
 const n=t.radius.length,at=(j,r)=>{
  const a=j*2*Math.PI/n,x=Math.round(t.center[0]+r*Math.cos(a)),y=Math.round(t.center[1]+r*Math.sin(a)),i=4*(y*N+x);
  return x<0||y<0||x>=N||y>=N||rect[i+3]!==255?NaN:(rect[i]+2*rect[i+1]+rect[i+2])/4
 };
 const sums=t.radius.map((e,j)=>{
  let sum=0,count=0;
  for(let r=e*from;r<e*to;r+=2){const a=at(j,r),b=at(j,r+4);if(a===a&&b===b){sum+=Math.abs(a-b)/(a+b+16);count++}}
  return [sum,count]
 });
 return sums.map((_,j)=>{let sum=0,count=0;for(let k=-7;k<=7;k++){const [a,b]=sums[(j+k+n)%n];sum+=a;count+=b}return count?sum/count:0})
}
function measureSand(rect,N){
 const t=traceSand(rect,N),none={center:[N/2,N/2],base:N*.3,good:false,mixed:false,coverage:0,spread:1,cut:false,weak:[0,1,2,3,4,5,6,7],
  axes:[0,1,2,3].map(j=>[0,1].map(k=>polar([N/2,N/2],N*.3,j*Math.PI/4+k*Math.PI)))};
 if(!t)return none;
 const n=t.radius.length,angle=j=>j*2*Math.PI/n;
 // Compare the outline with a smooth, slightly oval shape.
 const wave=[0,1,2].map(k=>[Math.cos,Math.sin].map(f=>t.radius.reduce((s,r,j)=>s+r*f(k*angle(j)),0)*(k?2:1)/n));
 const base=wave[0][0],off=t.radius.map((r,j)=>(r-wave.reduce((s,[a,b],k)=>s+a*Math.cos(k*angle(j))+b*Math.sin(k*angle(j)),0))/base);
 const rough=Math.sqrt(off.reduce((s,v)=>s+v*v,0)/n);
 const inner=edgeGrain(rect,N,t,.7,.9),outer=edgeGrain(rect,N,t,1.04,1.18);
 // Smooth ground just outside the line is shaded sand, not the edge of the patch.
 const shaded=t.radius.map((_,j)=>outer[j]<Math.max(edgeLimits.grain,1.6*inner[j]));
 const poor=t.radius.map((_,j)=>shaded[j]||t.split[j]<edgeLimits.split||(t.sand[j]-t.stone[j])/(t.sand[j]+10)<edgeLimits.contrast||Math.abs(off[j])>edgeLimits.bump);
 const weak=[],axes=[0,1,2,3].map(j=>[0,1].map(k=>{
  // Each end is the average edge over 12 degrees either side.
  let sum=0,bad=0;const mid=Math.round(j*n/8+k*n/2);
  for(let i=-6;i<=6;i++){const q=(mid+i+n)%n;sum+=t.radius[q];bad+=poor[q]}
  if(bad>3)weak.push(2*j+k);
  return polar(t.center,sum/13,j*Math.PI/4+k*Math.PI)
 }));
 const levels=t.sand.slice().sort((a,b)=>a-b),bad=poor.filter(Boolean).length;
 const cut=t.radius.some((r,j)=>{const p=polar(t.center,r,angle(j));return Math.min(...p,N-p[0],N-p[1])<8});
 return {center:t.center,base,axes,weak,cut,coverage:1-bad/n,spread:rough,edges:[],
  mixed:levels[Math.floor(n*.1)]<levels[Math.floor(n*.9)]*.72,
  good:rough<=edgeLimits.rough&&bad<=edgeLimits.weakRays&&!cut}
}
function measurePhoto(data,w,h,mode,quickReject=false){
 const frame=inspectFrame(data,w,h);
 if(!frame.valid&&quickReject)return {frame,good:false,weak:[0,1,2,3,4,5,6,7],mixed:false,axes:[]};
 if(!frame.valid)return {...detect(data,w,h,null,mode),frame};
 const N=600,rect=new Uint8ClampedArray(N*N*4);
 const toPhoto=frame.compact?null:mapping(frameMM,frame.corners);
 const fromPixel=p=>frame.compact?p.map((v,j)=>frame.origin[j]+(v-N/2)*frame.pixelsPerMM/2):toPhoto([20+p[0]/2,20+p[1]/2]);
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const [u,v]=fromPixel([x,y]),i=y*N+x,k=Math.round(v)*w+Math.round(u);
  if(u<0||v<0||u>=w-1||v>=h-1||frame.compact&&frame.points.some(pt=>(u-pt[0])**2+(v-pt[1])**2<(56*frame.pixelsPerMM)**2))continue;
  for(let j=0;j<3;j++)rect[4*i+j]=data[4*k+j];
  rect[4*i+3]=255
 }
 const result=measureSand(rect,N);
 if(result.base<75||result.base>277)result.good=false;
 result.axes.flat().forEach((p,i)=>{
  if(Math.min(...p,N-p[0],N-p[1])<18&&!result.weak.includes(i))result.weak.push(i)
 });
 // A calibration mask can never supply evidence for an edge. Require
 // a clear 10 mm inspection zone beyond the analysed sand contour.
 if(frame.compact){
  result.axes.flat().forEach((point,i)=>{
   if(frame.points.some(t=>dist(t,fromPixel(point))/frame.pixelsPerMM<66)&&!result.weak.includes(i))result.weak.push(i)
  });
  const o=fromPixel(result.center);
  if(dist(o,frame.origin)/frame.pixelsPerMM>20||frame.points.some(pt=>dist(pt,o)/frame.pixelsPerMM<result.base/2+63))result.good=false;
 }
 // Independent consistency check for a roughly elliptical footprint.
 // Opposite sums of squared inverse diameters must approximately agree.
 const inverse=result.axes.map(pair=>1/dist(...pair)**2);
 const a=inverse[0]+inverse[2],b=inverse[1]+inverse[3];
 if(!Number.isFinite(a+b)||2*Math.abs(a-b)/(a+b)>.09)result.good=false;
 result.axes=result.axes.map(axis=>axis.map(fromPixel));
 return {...result,frame}
}
function manualComplete(state){
 return state.manual.length===4&&state.manual.every(v=>Number.isFinite(v)&&v>0&&v<10000)
}
function photoGate(s){
 if(s.sample&&!s.synthetic)return 'example';
 if(s.burst){
  const verdict=compareBurst(s.burst.rows,s.vol);
  if(!verdict.ok)return verdict.reason;
 }
 if(!s.frame?.valid)return s.frame?.issue||'count';
 if(!s.ready)return 'shape';
 if(s.weak.length||s.altered)return 'edge';
 if(!s.spacingChecked)return 'spacing';
 return 'screened'
}
function values(s){
 const hand=manualComplete(s),gate=photoGate(s),T=toMM(s);
 const photo=s.axes.map((pair,i)=>{
  if(!s.frame?.valid||!s.spacingChecked||s.altered||!T||!s.ready||s.weak.some(q=>q>>1===i))return null;
  return dist(T(pair[0]),T(pair[1]))
 });
 const ds=hand?s.manual:s.burst?(gate==='screened'?compareBurst(s.burst.rows,s.vol).diameters:[null,null,null,null]):photo;
 const mean=(hand||gate==='screened')&&ds.length===4&&ds.every(v=>v>0&&Number.isFinite(v))?ds.reduce((a,b)=>a+b,0)/4:null;
 const depth=mean&&s.vol>0&&s.vol<=1000?4000*s.vol/(Math.PI*mean*mean):null;
 return {ds,mean,depth,gate,hand,photo}
}
// A generated engineering fixture with known dimensions. It never enters the register.
function fixture(kind='sun'){
 const w=880,h=880,data=new Uint8ClampedArray(w*h*4);
 let seed=194;const rnd=()=>{seed=seed*16807%2147483647;return seed/2147483647};
 const marks=frameMM.concat(edgeMM);
 for(let i=0;i<w*h;i++){
  let x=((i%w)-440)/2,y=((i/w|0)-440)/2;
  let sand=Math.hypot(x/95,y/90)<1;
  let light=(kind==='overcast'||kind==='pairCloud')?.68:(kind==='shade'||kind==='pairShade')&&x+y*.25<10?.40:1;
  let v=(sand?224+rnd()*16:26+rnd()*104)*light;
  if((kind==='blocked'||kind==='pairBlocked')&&x>55&&x<130&&Math.abs(y)<18)v=114;
  if(kind.startsWith('pair')){
   let cx=x<0?-164:164;
   let r=Math.max(Math.abs(x-cx),Math.abs(y));
   if(kind==='pairWrong'&&x>0)r*=1.05;
   if(r<40)v=r>=32||r<3.2||r>=9.6&&r<22.4?246:8
  }else if(Math.max(Math.abs(x),Math.abs(y))>150&&Math.max(Math.abs(x),Math.abs(y))<=195){
   v=246;
   for(let j=0;j<marks.length;j++){
    const p=marks[j];
    const r=Math.max(Math.abs(x-p[0]+170-(kind==='bent'&&j===4?6:0)),Math.abs(y-p[1]+170));
    if(r<16&&!(kind==='missing'&&j===7))v=r<4.8||r>=11.2?8:246;
   }
  }
  data[4*i]=data[4*i+1]=data[4*i+2]=v;data[4*i+3]=255
 }
 return {data,w,h}
}

// Two separate verified 64 mm targets. Reject perspective instead of
// extrapolating a projective transformation from a small local reference.
function pairGeometry(targets,failures){
 const fail=issue=>({...failures,compact:true,issue});
 if(targets.length!==2||!targets.every(t=>t.pocket))return fail('pair');
 if(targets.some(t=>!t.sides))return fail('blur');
 const sides=targets.map(t=>t.sides);
 const means=sides.map(row=>row.reduce((a,b)=>a+b)/4);
 const pixelsPerMM=(means[0]+means[1])/128;
 if(pixelsPerMM<1.95)return fail('angle');
 const discrepancy=Math.abs(means[0]-means[1])/pixelsPerMM;
 if(discrepancy>.64)return fail('unequal');
 for(let i=0;i<2;i++){
  const c=targets[i].corners;
  const diag=[dist(c[0],c[2]),dist(c[1],c[3])];
  if(Math.abs(diag[0]/diag[1]-1)>.018||sides[i].some(n=>Math.abs(n/means[i]-1)>.016))return fail('angle')
 }
 const [a,b]=targets.map(t=>t.point);
 let spacing=dist(a,b)/pixelsPerMM;
 if(spacing<215||spacing>490)return fail('placement');
 const origin=a.map((x,i)=>(x+b[i])/2);
 return {...failures,valid:true,compact:true,origin,pixelsPerMM,residual:discrepancy,corners:targets.flatMap(t=>t.corners)}
}
