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
function traceSand(rect,N,inner=0,band=null,white=255,shade=null,wide=40){
 // On a very small patch little sand shows between the spreader and the edge.
 const ripe=e=>wide>40?Math.max(e*.88,Math.min(inner+16,e-5)):e*.88;
 const RAYS=180,MAX=N/2-4,wrap=j=>(j+RAYS)%RAYS,gray=new Float32Array(N*N);
 // A pixel that is half sand and half stone is half as bright in light, but
 // well over half-way in the stored values, which pushes the edge outwards.
 // So the edge is found in linear light. `edgeLimits.linear=false` gives the
 // earlier behaviour.
 const linear=edgeLimits.linear,light=v=>linear?255*(v/255)**2.2:v,stored=v=>linear?255*(Math.max(0,v)/255)**(1/2.2):v;
 for(let i=0;i<gray.length;i++)gray[i]=rect[4*i+3]===255?light((rect[4*i]+2*rect[4*i+1]+rect[4*i+2])/4):NaN;
 // Burnt-out sand was brighter than full white. Counted as `white`, a pixel
 // half on sand is again half as bright as the sand beside it.
 // The lens blurs the edge, so a pixel just over half on sand burns out too.
 // It is lifted only as far as the pixels around it are burnt out as well.
 if(white>255){
  const full=Uint8Array.from(gray,v=>v>240?1:v===v?0:2),R=edgeLimits.burnt;
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
   const i=y*N+x;
   // Shade that evenShade has matched to full white is stretched to `white`.
   if(full[i]!==1||shade&&shade[i]>.5)continue;
   let on=0,all=0;
   for(let v=Math.max(0,y-R);v<=Math.min(N-1,y+R);v++)for(let u=Math.max(0,x-R);u<=Math.min(N-1,x+R);u++){const t=full[v*N+u];if(t<2){all++;on+=t}}
   gray[i]=255+(white-255)*Math.max(0,2*on/all-1)
  }
 }
 let center=[N/2,N/2],guess=null,result=null;
 const core=[],far=[];
 for(let y=0;y<N;y+=2)for(let x=0;x<N;x+=2){
  const d=hypot(x-N/2,y-N/2),v=gray[y*N+x];
  if(v===v)if(d<Math.max(50,inner+24))core.push(v);else if(d>MAX*.97)far.push(v)
 }
 if(far.length<200&&inner){far.length=0;for(let y=0;y<N;y+=2)for(let x=0;x<N;x+=2){const v=gray[y*N+x];if(v===v&&hypot(x-N/2,y-N/2)>MAX*.8)far.push(v)}}
 if(core.length<200||far.length<200)return null;
 if(white>255&&shade){
  const road=Math.min(120,med(far)),more=(white-255)/(255-road);
  for(let i=0;i<gray.length;i++)if(shade[i]>.5&&gray[i]>road)gray[i]+=(gray[i]-road)*more;
  core.length=0;for(let y=0;y<N;y+=2)for(let x=0;x<N;x+=2){const v=gray[y*N+x];if(v===v&&hypot(x-N/2,y-N/2)<Math.max(50,inner+24))core.push(v)}
 }
 const sand0=med(core),stone0=med(far);
 for(let pass=0;pass<6;pass++){
  const raw=[],ends=[];
  for(let j=0;j<RAYS;j++){
   const line=new Float32Array(MAX*3).fill(NaN);ends.push(MAX);
   for(let q=0;q<3;q++){
    const t=(j+(q-1)/3)*2*Math.PI/RAYS,ux=Math.cos(t),uy=Math.sin(t);
    for(let r=0;r<MAX;r++){
     const x=Math.round(center[0]+ux*r),y=Math.round(center[1]+uy*r);
     if(x<0||y<0||x>=N||y>=N||q===1&&!rect[4*(y*N+x)+3]){if(q===1)ends[j]=r;break}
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
    const [a0,a1,b0,b1]=guess?[e*.62,ripe(e),e*1.12,Math.min(MAX,e*1.4)]:[14,70,MAX*.94,MAX];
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
    if(n>3)p[r]=sum/n;else if(inner?r>=ends[j]:r>40){top=r;break}
   }
   let level=.5;
   if(guess){
    const e=guess[j],mean=(from,to)=>{let sum=0,n=0;for(let r=Math.round(from);r<to;r++)if(p[r]===p[r]){sum+=p[r];n++}return n>3?sum/n:NaN};
    const inner=mean(.6*e,ripe(e)),end=Math.min(top,1.4*e);
    // Where the photo ends soon after the sand, what road there is will do.
    const outer=mean(Math.min(1.12*e,Math.max(e+6,end-12)),end);
    split.push(inner-outer>0?inner-outer:0);
    if(inner===inner&&outer===outer)level=(inner+outer)/2
   }
   let sum=0,best=-Infinity,edge=0;
   const from=Math.max(inner,guess?Math.round(guess[j]*.6):40),to=guess?Math.min(top,Math.round(guess[j]*1.45)):top;
   for(let r=from;r<to;r++){if(p[r]===p[r])sum+=p[r]-level;if(sum>best){best=sum;edge=r+.5}}
   radius.push(edge)
  }
  // The tube's shadow hides the edge where it crosses it. Those directions
  // are bridged from their neighbours and never used for a diameter.
  const skip=radius.map(()=>false);
  if(band!==null){
   const usual=med(radius.filter(r=>r>0))||1,half=Math.asin(Math.min(1,wide/Math.max(wide,usual)))+(wide>40?.12:0);
   for(let j=0;j<RAYS;j++)skip[j]=Math.abs((j*2*Math.PI/RAYS-band+5*Math.PI)%(2*Math.PI)-Math.PI)<half;
   for(let j=0;j<RAYS;j++)if(skip[j]){
    let a=1,b=1;while(skip[wrap(j-a)]&&a<RAYS)a++;while(skip[wrap(j+b)]&&b<RAYS)b++;
    radius[j]=(radius[wrap(j-a)]*b+radius[wrap(j+b)]*a)/(a+b)
   }
  }
  result={center,radius,split,sand:sand.map(stored),stone:stone.map(stored),skip};
  if(pass===5)break;
  let area=0,X=0,Y=0;
  const points=radius.map((r,j)=>polar(center,r,j*2*Math.PI/RAYS));
  points.forEach(([x,y],j)=>{const [u,v]=points[wrap(j+1)],k=x*v-u*y;area+=k;X+=(x+u)*k;Y+=(y+v)*k});
  guess=radius.map((_,j)=>med([-2,-1,0,1,2].map(k=>radius[wrap(j+k)])));
  // With the spreader cut out of the middle, every ray must start under it.
  if(area>0&&!inner){center=[X/(3*area),Y/(3*area)];if(dist(center,[N/2,N/2])>90)center=[N/2,N/2]}
 }
 return inner?aboutMiddle(result):result
}
// The same outline, described again from its own middle. The spreader is
// rarely at the exact middle of the patch, and a line through an off-centre
// point of a circle is shorter than its diameter.
function aboutMiddle(t){
 const n=t.radius.length,step=2*Math.PI/n,radius=t.radius.slice(),split=t.split.slice();
 for(let j=0;j<n;j++)if(!(radius[j]>0)){
  let a=1,b=1;while(a<n&&!(t.radius[(j-a+n)%n]>0))a++;while(b<n&&!(t.radius[(j+b)%n]>0))b++;
  if(a>=n)return t;
  radius[j]=(t.radius[(j-a+n)%n]*b+t.radius[(j+b)%n]*a)/(a+b);split[j]=0
 }
 const points=radius.map((r,j)=>polar(t.center,r,j*step));
 let area=0,X=0,Y=0;
 points.forEach(([x,y],j)=>{const [u,v]=points[(j+1)%n],k=x*v-u*y;area+=k;X+=(x+u)*k;Y+=(y+v)*k});
 if(!(area>0))return t;
 const center=[X/(3*area),Y/(3*area)],out={center,radius:[],split:[],sand:[],stone:[],skip:[]};
 for(let k=0;k<n;k++){
  const dx=Math.cos(k*step),dy=Math.sin(k*step);let far=0,from=k;
  for(let j=0;j<n;j++){
   const [x,y]=points[j],[u,v]=points[(j+1)%n],ex=u-x,ey=v-y,det=ex*dy-ey*dx;
   if(Math.abs(det)<1e-9)continue;
   const s=((center[0]-x)*dy-(center[1]-y)*dx)/det,r=((center[0]-x)*ey-(center[1]-y)*ex)/det;
   if(s>=0&&s<=1&&r>far){far=r;from=s<.5?j:(j+1)%n}
  }
  out.radius.push(far);out.skip.push(t.skip[from]);out.split.push(split[from]);out.sand.push(t.sand[from]);out.stone.push(t.stone[from])
 }
 return out
}
// Limits set on simulated seals, then checked on patches they were not set on.
const edgeLimits={linear:true,burnt:1,split:.45,contrast:.3,pale:.25,unseen:.3,grain:.045,rougher:1.35,rough:.065,bump:.2,dent:.1,alike:.55,weakRays:14,gap:24,past:1.015,eighth:9,fewer:27,even:.03,damp:.22,damper:.06};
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
// Directions where something lies over the sand edge, such as a dark boot. It
// looks like road, so the edge is traced around it and the patch reads small.
// It leaves a broad dent in an otherwise smooth oval. A ragged patch has such
// dents of its own (13% of the radius on a real one), so a dent only counts
// when the ground in it does not look like the road beside the rest of the
// sand: a boot, a hand or cloth is much darker or lighter, or far smoother.
// The oval is fitted again without the rays that stray from it, so the dent
// cannot pull it in.
function coveredRays(t,rect,N,dim=null){
 const n=t.radius.length,terms=j=>{const a=j*2*Math.PI/n;return [1,Math.cos(a),Math.sin(a),Math.cos(2*a),Math.sin(2*a)]};
 const even=t.radius.map((_,j)=>med([-4,-3,-2,-1,0,1,2,3,4].map(k=>t.radius[(j+k+n)%n])));
 let use=t.skip.map(v=>!v),off=null,oval=null;
 for(let round=0;round<6;round++){
  const M=Array.from({length:5},()=>Array(6).fill(0));let used=0;
  for(let j=0;j<n;j++){if(!use[j])continue;used++;const row=terms(j);for(let a=0;a<5;a++){for(let b=0;b<5;b++)M[a][b]+=row[a]*row[b];M[a][5]+=row[a]*even[j]}}
  const fit=used>=n/2?solve(M):null;if(!fit||!(fit[0]>0))break;
  oval=even.map((_,j)=>terms(j).reduce((sum,x,a)=>sum+x*fit[a],0));
  off=even.map((v,j)=>v/oval[j]-1);
  use=off.map((v,j)=>!t.skip[j]&&Math.abs(v)<.06)
 }
 const covered=t.radius.map(()=>false);
 if(!off)return covered;
 const deep=off.map((v,j)=>!t.skip[j]&&v<-edgeLimits.dent);
 if(!deep.some(Boolean))return covered;
 // Brightness (in linear light) and grain of the ground outside the edge.
 const ground=(rays,to)=>{
  const levels=[];let grain=0,pairs=0,shade=0;
  const at=(j,r)=>{
   const a=j*2*Math.PI/n,x=Math.round(t.center[0]+r*Math.cos(a)),y=Math.round(t.center[1]+r*Math.sin(a)),i=y*N+x;
   if(x<0||y<0||x>=N||y>=N||rect[4*i+3]!==255)return null;
   return [[0,1,1,2].reduce((sum,c)=>sum+255*(rect[4*i+c]/255)**2.2/4,0),dim?dim[i]:0]
  };
  for(const j of rays)for(let r=even[j]*1.03;r<to(j);r+=2){
   const a=at(j,r),b=at(j,r+4);if(!a)continue;
   levels.push(a[0]);shade+=a[1];
   if(b){grain+=Math.abs(a[0]-b[0])/(a[0]+b[0]+8);pairs++}
  }
  return levels.length<40||!pairs?null:{level:med(levels),grain:grain/pairs,shade:shade/levels.length}
 };
 const road=[];
 for(let s=0;s<n;s+=6){
  const rays=Array.from({length:18},(_,k)=>(s+k)%n);
  if(rays.some(j=>t.skip[j]||off[j]<-.06))continue;
  const seen=ground(rays,j=>even[j]*1.03+20);if(seen)road.push(seen)
 }
 for(let s=0;s<n;s++){
  if(!deep[s]||covered[s])continue;
  let a=s,b=s;while(off[(a-1+n)%n]<-.06&&s-a<n/2)a--;while(off[(b+1)%n]<-.06&&b-s<n/2)b++;
  const rays=[];for(let k=a;k<=b;k++)rays.push((k+n)%n);
  const here=ground(rays,j=>Math.max(oval[j],even[j]*1.03+8)),dark=here&&here.shade>.1;
  // Road in hard shadow has lost most of its grain: judge it by its like, and
  // never let a very deep dent pass there.
  const like=here?road.filter(r=>r.shade>.1===dark):[];
  const bare=like.length>1&&!(dark&&rays.some(j=>off[j]<-2*edgeLimits.dent))&&
   here.level>edgeLimits.alike*med(like.map(r=>r.level))&&here.level<med(like.map(r=>r.level))/edgeLimits.alike&&here.grain>.7*med(like.map(r=>r.grain));
  if(!bare)for(const j of rays)covered[j]=true
 }
 return covered
}
// A patch that just touches the side of the photo. Where the sand runs up to
// the side, the edge is taken from the smooth oval through the rest of the
// outline, but only for a short stretch and only where that oval ends close to
// the side: a patch that runs well out of view stays cut.
// Those directions are marked in `t.skip`, like the ones under the tube's shadow.
function bridgeSide(t,rect,N){
 const n=t.radius.length,angle=j=>j*2*Math.PI/n;
 const end=t.radius.map((r,j)=>{
  const ux=Math.cos(angle(j)),uy=Math.sin(angle(j));
  for(let d=Math.round(r*.7);d<r+30;d++){
   const x=Math.round(t.center[0]+d*ux),y=Math.round(t.center[1]+d*uy);
   if(x<0||y<0||x>=N||y>=N||!rect[4*(y*N+x)+3])return d
  }
  return Infinity
 });
 const near=t.radius.map((r,j)=>end[j]-r<8);if(!near.some(Boolean))return false;
 const out=near.map((_,j)=>[-2,-1,0,1,2].some(k=>near[(j+k+n)%n])),lost=out.map((v,j)=>v||t.skip[j]);
 if(lost.filter(Boolean).length>n*edgeLimits.unseen)return false;
 const terms=j=>[1,Math.cos(angle(j)),Math.sin(angle(j)),Math.cos(2*angle(j)),Math.sin(2*angle(j))],M=Array.from({length:5},()=>Array(6).fill(0));
 for(let j=0;j<n;j++){if(lost[j])continue;const row=terms(j);for(let a=0;a<5;a++){for(let b=0;b<5;b++)M[a][b]+=row[a]*row[b];M[a][5]+=row[a]*t.radius[j]}}
 const fit=solve(M);if(!fit)return false;
 const oval=t.radius.map((_,j)=>terms(j).reduce((sum,v,a)=>sum+v*fit[a],0));
 if(near.some((v,j)=>v&&(oval[j]-end[j]>.05*oval[j]||end[j]-oval[j]>.11*oval[j])))return false;
 // Sand that is in view counts, also where it bulges out past the oval.
 out.forEach((v,j)=>{if(v){t.radius[j]=near[j]?Math.max(oval[j],Math.min(t.radius[j],end[j])):oval[j];t.skip[j]=true}});
 return true
}
// A small gap of sunlit ground between two shadows, such as the phone's and the
// hand's. Dust thrown past the sand shines there and pushes the edge out (13 mm
// on a real photo), while the shade beside it hides the same dust. So across
// the gap the edge may not lie much further out than in the shade on both sides.
function litGap(t,dimmed){
 let held=false;const n=t.radius.length,lit=dimmed.map(d=>d[0]<.45),side=(j,d)=>{
  const r=[];for(let k=0;k<6;k++){const q=(j+d*k+2*n)%n;if(!lit[q]&&!t.skip[q])r.push(t.radius[q])}
  return r.length>3?med(r):0
 };
 for(let s=0;s<n;s++){
  if(!lit[s]||lit[(s+n-1)%n])continue;
  let len=1;while(len<n&&lit[(s+len)%n])len++;
  if(len>edgeLimits.gap)continue;
  const a=side(s-1,-1),b=side(s+len,1);if(!a||!b)continue;
  for(let k=0;k<len;k++){
   const q=(s+k)%n,most=(a+(b-a)*(k+1)/(len+1))*edgeLimits.past;
   if(!t.skip[q]&&t.radius[q]>most){t.radius[q]=most;held=true}
  }
 }
 return held
}
// Sand that drew up water from a damp road is dark at its rim, and the edge is
// then found where the dry sand ends, up to 12 mm too far in. That rim is still
// smooth, unlike road: so the first few mm outside the edge are held against the
// road further out, in every direction that is in the light.
function dampRim(t,rect,N,dimmed){
 const n=t.radius.length,at=(j,r)=>{
  const a=j*2*Math.PI/n,x=Math.round(t.center[0]+r*Math.cos(a)),y=Math.round(t.center[1]+r*Math.sin(a)),i=4*(y*N+x);
  return x<0||y<0||x>=N||y>=N||rect[i+3]!==255?NaN:(rect[i]+2*rect[i+1]+rect[i+2])/4
 };
 const grain=(from,to)=>{
  const sums=t.radius.map((e,j)=>{let sum=0,count=0;for(let r=e+from;r<e+to;r+=2){const a=at(j,r),b=at(j,r+4);if(a===a&&b===b){sum+=Math.abs(a-b)/(a+b+16);count++}}return [sum,count]});
  return sums.map((_,j)=>{let sum=0,count=0;for(let k=-7;k<=7;k++){const [a,b]=sums[(j+k+n)%n];sum+=a;count+=b}return count?sum/count:NaN})
 };
 const near=grain(5,15),far=grain(32,64),seen=near.map((v,j)=>t.skip[j]||dimmed[j][0]>=.3?NaN:v/far[j]),lit=t.skip.filter((v,j)=>!v&&dimmed[j][0]<.3).length;
 const below=limit=>seen.filter(v=>v<limit).length;
 return lit>=n/6&&below(.6)>=edgeLimits.damp*lit&&below(.5)>=edgeLimits.damper*lit
}
function measureSand(rect,N,hole=0,band=null,dim=null,white=255,evened=false,wide=40,free=false){
 const t=traceSand(rect,N,hole,band,white,evened?dim:null,wide),none={center:[N/2,N/2],base:N*.3,good:false,mixed:false,coverage:0,spread:1,cut:false,weak:[0,1,2,3,4,5,6,7],
  axes:[0,1,2,3].map(j=>[0,1].map(k=>polar([N/2,N/2],N*.3,j*Math.PI/4+k*Math.PI)))};
 if(!t)return none;
 const n=t.radius.length,angle=j=>j*2*Math.PI/n;
 const tube=t.skip.slice(),side=hole?bridgeSide(t,rect,N):false;
 // How much of the ground around the edge was in hard shadow, and whether the
 // shadow's own edge crosses the sand edge there.
 const shadeAlong=()=>t.radius.map((e,j)=>{
  if(!dim)return [0,0];
  let sum=0,count=0,part=0;
  for(let r=e*.85;r<e*1.2;r+=2){const x=Math.round(t.center[0]+r*Math.cos(angle(j))),y=Math.round(t.center[1]+r*Math.sin(angle(j)));if(x>=0&&y>=0&&x<N&&y<N){const v=dim[y*N+x];sum+=v;count++;if(v>.05&&v<.95)part++}}
  return count?[sum/count,part/count]:[0,0]
 });
 let dimmed=shadeAlong(),plain=null;
 if(hole&&dim&&!free&&litGap(t,dimmed)){
  dimmed=shadeAlong();
  // Holding the edge in never turns a refusal into a reading.
  plain=measureSand(rect,N,hole,band,dim,white,evened,wide,true)
 }
 // Compare the outline with a smooth, slightly oval shape.
 const wave=[0,1,2].map(k=>[Math.cos,Math.sin].map(f=>t.radius.reduce((s,r,j)=>s+r*f(k*angle(j)),0)*(k?2:1)/n));
 const base=wave[0][0],off=t.radius.map((r,j)=>(r-wave.reduce((s,[a,b],k)=>s+a*Math.cos(k*angle(j))+b*Math.sin(k*angle(j)),0))/base);
 const rough=Math.sqrt(off.reduce((s,v)=>s+v*v,0)/n);
 const inner=edgeGrain(rect,N,t,.7,.9),outer=edgeGrain(rect,N,t,1.04,1.18);
 // Smooth ground just outside the line is shaded sand, not the edge of the patch.
 // Road that was in hard shadow has lost its grain in the photo, so the test
 // cannot be made there; the contrast tests still apply.
 // Nor where the shadow's own edge crosses: half-lit road is smoothed too.
 const shaded=t.radius.map((_,j)=>dimmed[j][0]<.3&&dimmed[j][1]<.1&&outer[j]<Math.max(edgeLimits.grain,edgeLimits.rougher*inner[j]));
 const poor=t.radius.map((_,j)=>!t.skip[j]&&(shaded[j]||t.split[j]<edgeLimits.split||(t.sand[j]-t.stone[j])/(t.sand[j]+10)<(hole?edgeLimits.pale:edgeLimits.contrast)||Math.abs(off[j])>edgeLimits.bump));
 const covered=coveredRays(t,rect,N,dim);
 // Turn the four diameters so the tube's shadow falls half-way between two.
 let turn=0,span=6;
 if(tube.some(Boolean)){
  const x=tube.reduce((s,v,j)=>s+(v?Math.cos(angle(j)):0),0),y=tube.reduce((s,v,j)=>s+(v?Math.sin(angle(j)):0),0);
  span=3;turn=((Math.atan2(y,x)/(2*Math.PI)*n+n/16)%(n/8)+n/8)%(n/8)
 }
 // On a small patch that shadow is too wide to fall between two diameters.
 // The edge under it is then taken from the smooth oval through the rest of
 // the outline, when no more than a quarter of the way round is hidden.
 let oval=null;const under=t.skip.filter(Boolean).length;
 if(under&&under<=n*(side?edgeLimits.unseen:.25)){
  const terms=j=>[1,Math.cos(angle(j)),Math.sin(angle(j)),Math.cos(2*angle(j)),Math.sin(2*angle(j))],M=Array.from({length:5},()=>Array(6).fill(0));let used=0;
  for(let j=0;j<n;j++){if(t.skip[j]||poor[j])continue;used++;const row=terms(j);for(let a=0;a<5;a++){for(let b=0;b<5;b++)M[a][b]+=row[a]*row[b];M[a][5]+=row[a]*t.radius[j]}}
  const fit=used>=n/2?solve(M):null;
  if(fit)oval=j=>terms(j).reduce((sum,v,a)=>sum+v*fit[a],0)
 }
 const weak=[],over=[],axes=[0,1,2,3].map(j=>[0,1].map(k=>{
  // Each end is the average edge over its eighth of the way round, so the four
  // diameters together take in the whole outline and their mean is the same
  // however the phone was turned. At least half of each eighth must be clear to see.
  let sum=0,all=0,bad=0,under=false;const mid=Math.round(turn+j*n/8+k*n/2),wide=hole?n/16:span+.5;
  for(let i=-Math.ceil(wide);i<=wide+1;i++){
   const q=(mid+i+n)%n,part=clamp(wide+.5-Math.abs(i),0,1);
   sum+=part*(t.skip[q]&&oval&&!(side&&!tube[q])?oval(q):t.radius[q]);all+=part;
   if(hole?part:Math.abs(i)<=span){bad+=(hole?part:1)*(poor[q]||t.skip[q]&&!oval);under||=covered[q]}
  }
  if(under||bad>(hole?edgeLimits.eighth:span/2))weak.push(2*j+k);
  if(under)over.push(2*j+k);
  return polar(t.center,sum/all,angle(mid))
 }));
 if(plain)for(const q of plain.weak)if(!weak.includes(q))weak.push(q);
 const levels=t.sand.slice().sort((a,b)=>a-b),bad=poor.filter(Boolean).length;
 // The sand must end inside the photo: not at the side of the view, and not
 // where the photo itself stops.
 const cut=t.radius.some((r,j)=>{
  if(side&&t.skip[j]&&!tube[j])return false;
  const p=polar(t.center,r,angle(j)),q=polar(t.center,r+4,angle(j)).map(Math.round);
  return Math.min(...p,N-p[0],N-p[1])<8||q[0]>=0&&q[1]>=0&&q[0]<N&&q[1]<N&&rect[4*(q[1]*N+q[0])+3]===0
 });
 const damp=!!hole&&dampRim(t,rect,N,dimmed);
 // The outline in 60 directions, mm from its middle, to know a patch again.
 const ring=hole?Array.from({length:60},(_,j)=>+((t.radius[3*j]+t.radius[3*j+1]+t.radius[3*j+2])/6).toFixed(1)):null;
 return {center:t.center,base,ring,axes,weak,over,cut,damp,coverage:1-bad/n,spread:rough,edges:[],outline:t,
  mixed:levels[Math.floor(n*.1)]<levels[Math.floor(n*.9)]*.72,
  good:rough<=edgeLimits.rough&&bad<=(wide>40&&rough<=edgeLimits.even?edgeLimits.fewer:edgeLimits.weakRays)&&!cut&&!damp&&(!plain||plain.good)}
}
// Second look at a patch in hard shadow. The first evening-out is set from
// the whole photo. Now that the sand is roughly traced, the shaded sand and
// shaded road are brought to the level of the sunlit sand and sunlit road of
// this patch itself, which holds however the camera darkened the shade.
function evenShade(rect,before,dim,N,t,inner){
 const n=t.radius.length,S=[[],[]],R=[[],[]];
 for(let y=1;y<N;y+=2)for(let x=1;x<N;x+=2){
  const i=y*N+x;if(rect[4*i+3]!==255)continue;
  const d=dim[i],side=d>.95?1:d<.05?0:-1;if(side<0)continue;
  const dx=x-t.center[0],dy=y-t.center[1],r=hypot(dx,dy),e=t.radius[Math.round(((Math.atan2(dy,dx)/(2*Math.PI)+1)%1)*n)%n];
  if(!(e>0))continue;
  if(r>inner+10&&r<e*.93)S[side].push(before[i]);else if(r>e*1.08&&r<e*1.45)R[side].push(before[i])
 }
 if([S[0],S[1],R[0],R[1]].some(a=>a.length<120))return false;
 // Sand by its upper part, so that stones showing through it do not count.
 const upper=a=>{a.sort((p,q)=>p-q);return a[Math.floor(a.length*.7)]},s0=upper(S[0]),s1=upper(S[1]),r0=med(R[0]),r1=med(R[1]);
 if(!(s1>r1*1.5+1&&s0>r0*1.5&&s0>s1))return false;
 const gain=(s0-r0)/(s1-r1),lift=r0-gain*r1;
 if(!(gain>1&&gain<40))return false;
 for(let i=0;i<N*N;i++){
  if(rect[4*i+3]!==255||dim[i]<.02)continue;
  const v=before[i],u=255*Math.pow(clamp(v+dim[i]*(gain*v+lift-v),0,255)/255,1/2.2);
  rect[4*i]=rect[4*i+1]=rect[4*i+2]=u
 }
 return true
}
// White sand may burn out completely, as long as the road beside it has not.
// Once more than this share of the road is plain white too, the edge reads wide.
// The real photos made 3 times brighter have up to 10%, made 4 times 13 to 18%
// and then need the correction below. A paler road (26 December) gets there sooner.
const photoLimits={burnt:.18};
// How bright sand really was, from how much of it the camera burnt out to
// white (255 is full white). Sand is never one even shade, so the share that is
// burnt out grows with the exposure. Set on the real photos made 1 to 4 times
// brighter: six photos of two patches gave nearly the same share each time.
const burntLevels=[[.5,255],[.73,278],[.85,333],[.905,407],[.947,555],[.985,740]];
function sandLevel(share){
 let last=burntLevels[0];if(share<=last[0])return 255;
 for(const next of burntLevels){if(share<=next[0])return last[1]+(next[1]-last[1])*(share-last[0])/(next[0]-last[0]||1);last=next}
 return last[1]
}
const patchViews=[[1.7,345,640],[.62,95,150]];
function measurePhoto(data,w,h,mode,quickReject=false,tool=null){
 // A photo from the phone's own camera nearly always shows the spreader, so it is
 // looked for first and the printed targets only without it.
 let found=tool?.still?spreaderFrame(data,w,h,tool):null;
 const taken=data;let frame=found&&(found.valid||tool.given)?found:inspectFrame(data,w,h),hidden=null,shadeAt=null;
 // No printed targets in view: use the spreader standing on the patch.
 if(frame===found||!frame.valid&&!frame.count){
  frame=found||spreaderFrame(data,w,h,tool);hidden=frame.hidden;delete frame.hidden;
  // Hard shadow across the patch has been evened out; read the sand in that copy.
  if(frame.relit)data=frame.relit;shadeAt=frame.shadeAt;delete frame.relit;delete frame.shadeAt
 }
 if(!frame.valid&&quickReject)return {frame,good:false,weak:[0,1,2,3,4,5,6,7],mixed:false,axes:[]};
 if(!frame.valid)return {...detect(data,w,h,null,mode),frame};
 // The sand is laid out flat, `u` half millimetres to a pixel. The spreader view is
 // wider, because no printed frame limits the patch.
 const read=u=>{
 const N=hidden?800:600,rect=new Uint8ClampedArray(N*N*4);
 // Sand the camera has burnt out to plain white carries no edge to read.
 const burnt=hidden?new Uint8Array(N*N):null;
 const dim=shadeAt?new Float32Array(N*N):null,before=shadeAt?new Float32Array(N*N):null,light=v=>255*(v/255)**2.2;
 const band=hidden&&frame.shadow!=null?frame.shadow:null,bandX=Math.cos(band),bandY=Math.sin(band),bandHalf=((tool?.tube>0?tool.tube:spreaderDefaults.tube)+6)/u;
 const toPhoto=frame.compact?null:mapping(frameMM,frame.corners);
 const fromPixel=p=>frame.compact?p.map((v,j)=>frame.origin[j]+(v-N/2)*frame.pixelsPerMM/2):toPhoto([170+(p[0]-N/2)*u/2,170+(p[1]-N/2)*u/2]);
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const [px,py]=fromPixel([x,y]),i=y*N+x,k=Math.round(py)*w+Math.round(px);
  if(px<0||py<0||px>=w-1||py>=h-1)continue;
  // Part of the photo, but not sand to be read: the spreader and the tube's shadow.
  if(hidden&&hypot(x-N/2,y-N/2)<170/u&&hidden(px,py)||band!==null&&(x-N/2)*bandX+(y-N/2)*bandY>0&&Math.abs((y-N/2)*bandX-(x-N/2)*bandY)<bandHalf){rect[4*i+3]=128;continue}
  if(frame.compact&&frame.points.some(pt=>(px-pt[0])**2+(py-pt[1])**2<(56*frame.pixelsPerMM)**2))continue;
  for(let j=0;j<3;j++)rect[4*i+j]=data[4*k+j];
  if(burnt&&Math.max(taken[4*k],taken[4*k+1],taken[4*k+2])>=253)burnt[i]=1;
  if(dim){dim[i]=shadeAt(px,py);before[i]=(light(taken[4*k])+2*light(taken[4*k+1])+light(taken[4*k+2]))/4}
  rect[4*i+3]=255
 }
 const inner=hidden?Math.round((tool?.pad>0?tool.pad:spreaderDefaults.pad)/u)+8:0;
 // Share of a ring around the middle of the patch, between two distances from
 // it, that is burnt out to plain white. Shade is left out.
 const plainWhite=([ox,oy],from,to)=>{
  let all=0,plain=0;
  for(let a=0;a<360;a+=2)for(let r=from;r<to;r+=4){
   const x=Math.round(ox+r*Math.cos(a*Math.PI/180)),y=Math.round(oy+r*Math.sin(a*Math.PI/180)),i=y*N+x;
   if(x<0||y<0||x>=N||y>=N||rect[4*i+3]!==255||dim&&dim[i]>.05)continue;
   all++;plain+=burnt[i]
  }
  return all>200?plain/all:0
 },whiteRoad=t=>plainWhite(t.center,1.12*t.base,1.4*t.base);
 const wideBand=u===1?40:Math.max(40,bandHalf);
 let first=measureSand(rect,N,inner,band,dim,255,false,wideBand),white=255,share=0;
 if(burnt&&first.base>0){
  // Share of the sunlit sand that is plain white. The half-way point between
  // road and sand then lies higher than the photo shows, and an edge set
  // without that reads up to 3% wide.
  share=plainWhite(first.center,inner+16,.9*first.base);white=sandLevel(share);
  if(white>255)first=measureSand(rect,N,inner,band,dim,white,false,wideBand)
 }
 const result=dim&&first.outline&&evenShade(rect,before,dim,N,first.outline,inner)?measureSand(rect,N,inner,band,dim,white,true,wideBand):first;
 delete result.outline;delete first.outline;
 result.burnt=+share.toFixed(3);
 if(white>255){
  const road=whiteRoad(result);
  if(road>photoLimits.burnt){result.good=false;result.glare=true}
  // Thin sand at the rim burns out as white as the thick sand and then counts in
  // full. Real photos of four patches made 2 to 4 times brighter read 0 to 2%
  // wide, more as more of the road is white, so the middle of that is taken off.
  const wide=1-clamp(.09*(road-.03),0,.013);result.road=+road.toFixed(3);
  if(wide<1){
   const [x,y]=result.center,near=v=>+(v*wide).toFixed(1);
   result.axes=result.axes.map(pair=>pair.map(p=>[x+(p[0]-x)*wide,y+(p[1]-y)*wide]));
   result.base*=wide;if(result.ring)result.ring=result.ring.map(near)
  }
 }
 if(result.base<75||result.base>N/2-23)result.good=false;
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
 // The spreader must stand well inside the sand, near the middle of the patch.
 if(hidden&&(dist(result.center,[N/2,N/2])>60/Math.min(1,u)||result.axes.flat().some(p=>dist(p,[N/2,N/2])<inner+16)))result.good=false;
 // Independent consistency check for a roughly elliptical footprint.
 // Opposite sums of squared inverse diameters must approximately agree.
 const inverse=result.axes.map(pair=>1/dist(...pair)**2);
 const a=inverse[0]+inverse[2],b=inverse[1]+inverse[3];
 // Diameters taken over the whole way round are smoother, so they have to agree
 // more closely than four narrow ones.
 if(!Number.isFinite(a+b)||2*Math.abs(a-b)/(a+b)>(hidden?.08:.09))result.good=false;
 result.axes=result.axes.map(axis=>axis.map(fromPixel));
 result.across=Math.round(result.base*u);if(result.ring)result.ring=result.ring.map(v=>+(v*u).toFixed(1));
 return {...result,frame}
 };
 const usual=read(1);if(!hidden||usual.good&&!usual.weak.length)return usual;
 // A patch too wide or too small for that view is laid out once more at another
 // size, and counts only when it then really is that wide or that small.
 for(const [u,least,most] of patchViews){const other=read(u);if(other.good&&!other.weak.length&&other.across>=least&&other.across<=most)return other;
  // Sand hardly wider than the spreader on it leaves no edge to trust.
  if(u<1&&other.across<109&&usual.across<115&&other.spread<.06&&!usual.cut)usual.small=true}
 return usual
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
 if(!s.ready)return s.cut?'cut':'shape';
 if(s.weak.length||s.altered)return 'edge';
 if(!s.spacingChecked)return 'spacing';
 return 'screened'
}
// Not geometry. On the two real patches checked against a steel ruler
// (December 2026) the spreader read about 2% wide, for a reason not yet found,
// so its diameters are multiplied by this when they are shown or exported.
// What a photo measured is stored untouched, so this can be changed or set
// back to 1 and every saved test follows.
const photoTrim={spreader:.985};
const spreaderTrim=frame=>frame?.spreader?photoTrim.spreader:1;
function values(s){
 const hand=manualComplete(s),gate=photoGate(s),T=toMM(s);
 const photo=s.axes.map((pair,i)=>{
  if(!s.frame?.valid||!s.spacingChecked||s.altered||!T||!s.ready||s.weak.some(q=>q>>1===i))return null;
  return dist(T(pair[0]),T(pair[1]))
 });
 // Spreader photos carry the ruler-based correction; `plain` is the mean without it.
 const trim=hand?1:spreaderTrim(s.frame);
 const ds=hand?s.manual:(s.burst?(gate==='screened'?compareBurst(s.burst.rows,s.vol).diameters:[null,null,null,null]):photo).map(v=>v&&v*trim);
 const mean=(hand||gate==='screened')&&ds.length===4&&ds.every(v=>v>0&&Number.isFinite(v))?ds.reduce((a,b)=>a+b,0)/4:null;
 const depth=mean&&s.vol>0&&s.vol<=1000?4000*s.vol/(Math.PI*mean*mean):null;
 return {ds,mean,depth,gate,hand,photo,trim,plain:mean&&mean/trim}
}
// What the spreader photo read, even after ruler readings replace it as the result.
function spreaderMean(s){
 return s.frame?.spreader?values({...s,manual:[null,null,null,null]}).mean:null
}
// The same reading before the ruler-based correction.
function spreaderPlain(s){
 return s.frame?.spreader?values({...s,manual:[null,null,null,null]}).plain:null
}
// A generated engineering fixture with known dimensions. It never enters the register.
function fixture(kind='sun'){
 const w=880,h=880,data=new Uint8ClampedArray(w*h*4);
 let seed=194;const rnd=()=>{seed=seed*16807%2147483647;return seed/2147483647};
 const marks=frameMM.concat(edgeMM);
 for(let i=0;i<w*h;i++){
  let x=((i%w)-440)/2,y=((i/w|0)-440)/2;
  let sand=hypot(x/95,y/90)<1;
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
