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
  // A few directions that end far inside all those around them stopped at a stone or
  // a shadow on the sand. They look again from where the others ended.
  const wider=guess.map((_,j)=>med(Array.from({length:25},(_,k)=>radius[wrap(j+k-12)])));
  guess=guess.map((e,j)=>e<.65*wider[j]?wider[j]:e);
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
const edgeLimits={cloth:{straight:.3,straightest:.2,strewn:.4,dent:.075,dark:.09,deepest:.215,deep:.105,straightDeep:.41,unlike:1.6,ragged:[7,-4],torn:[8,2.5],hides:{full:.024,bare:.02,deep:.125,bulge:.13,wide:.045,deepest:.18,sure:-1.5}},linear:true,burnt:1,split:.45,contrast:.3,pale:.25,unseen:.3,grain:.045,rougher:1.35,rough:.065,bump:.2,dent:.1,alike:.55,weakRays:14,gap:24,past:1.015,eighth:9,fewer:27,even:.03,softRays:45,softEven:.034,uneven:.12,sky:.45,blue:.6,dull:.22,dullest:.06,lift:1.5,drop:.55,strip:24,strips:[.3,2.2,8],smooth:.4,plainer:.5,bulge:.12};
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
// Whether something lies over the edge, by how smooth it is over 18 degrees or
// more. 1: the ground just outside the edge is far smoother than the road beside
// the rest of the sand, as cloth or a bag is, or sand in thin shade taken for
// road. 2: the sand bulges out there and shows no stones, as white paper does.
// Each direction is held against others in the same light. On real photos the
// road keeps at least .6 of the usual grain, beside cloth .1 to .3 is left, and
// where the sand bulges by more than a tenth it has its stones.
function smoothBeside(t,sun,N,dim){
 const n=t.radius.length,base=med(t.radius),at=(j,r)=>{
  const a=j*2*Math.PI/n,x=Math.round(t.center[0]+r*Math.cos(a)),y=Math.round(t.center[1]+r*Math.sin(a));
  return x<0||y<0||x>=N||y>=N?-1:y*N+x
 };
 // The smallest share of the usual grain that nine directions in a row have,
 // `from` to 24 further than the edge, where they satisfy `also`.
 const least=(from,also)=>{
  const rays=t.radius.map((e,j)=>{
   let grain=0,dark=0,count=0;
   if(!t.skip[j])for(let r=e+from;r<e+from+24;r+=2){const p=at(j,r),q=at(j,r+4),a=sun.gray[p],b=sun.gray[q];if(a>=0&&b>=0){grain+=Math.abs(a-b)/(a+b+1);dark+=dim?dim[p]:0;count++}}
   return count<6?null:[grain/count,dark>count/2?1:0]
  });
  const usual=list=>{const v=list.filter(Boolean).map(x=>x[0]);return v.length>12?med(v):0},all=usual(rays),own=[0,1].map(k=>usual(rays.filter(x=>x?.[1]===k))||all);
  let best=9;if(!all)return best;
  for(let j=0;j<n;j++){
   const near=[];for(let k=0;k<9;k++){const x=rays[(j+k)%n];if(x)near.push(x[0]/own[x[1]])}
   if(near.length>7&&also(j))best=Math.min(best,med(near))
  }
  return best
 };
 const out=j=>{let sum=0;for(let k=0;k<9;k++)sum+=t.radius[(j+k)%n];return sum/9/base-1};
 return least(-31,j=>out(j)>edgeLimits.bulge)<edgeLimits.plainer?2:least(5,()=>true)<edgeLimits.smooth?1:0
}
// How far the 40 degrees of outline around each direction stray from a straight
// line, in percent of the radius. Sand pushed out by hand stays round or ragged,
// .35 or more on the site photos. Along cloth, paper or a board it is often under .3.
function straightness(t){
 const n=t.radius.length,L=Math.round(n/9),x=t.radius.map((r,j)=>r*Math.cos(j*2*Math.PI/n)),y=t.radius.map((r,j)=>r*Math.sin(j*2*Math.PI/n)),size=med(t.radius.filter((_,j)=>!t.skip[j]));
 return t.radius.map((_,j)=>{
  let c=0,a=0,b=0,xx=0,yy=0,xy=0;for(;c<L;c++){const i=(j-(L>>1)+c+n)%n;if(t.skip[i])return Infinity;a+=x[i];b+=y[i];xx+=x[i]*x[i];yy+=y[i]*y[i];xy+=x[i]*y[i]}
  xx=xx/L-(a/L)**2;yy=yy/L-(b/L)**2;xy=xy/L-a*b/L/L;
  return 100*Math.sqrt(Math.max(0,(xx+yy)/2-hypot((xx-yy)/2,xy)))/size
 })
}
// How clean the edge is cut anywhere, in the network's picture `cover`. Sand runs out
// between the stones: ray by ray its edge strays 1.7 mm or so from a smooth curve,
// whatever the shape of the patch. A cloth, a boot or a hand over the edge cuts it
// off clean, however it is bent, within .35 mm. For stretches of 15 and of 21 rays:
// how much better the first fits than the second, where it does so best.
// A stretch with the side of the photo in it counts when .6 of it is in view.
// Also where the tube's shadow crosses the edge (`t.skip`): cloth can lie there too.
function cleanCut(t,cover,rect,N){
 const n=t.radius.length;
 const edge=t.radius.map((e,j)=>{
  const c=Math.cos(j*2*Math.PI/n),d=Math.sin(j*2*Math.PI/n),v=[];
  for(let r=e-44;r<e+44;r++){
   const x=Math.round(t.center[0]+r*c),y=Math.round(t.center[1]+r*d),i=4*(y*N+x),out=x<0||y<0||x>=N||y>=N||rect[i+3]!==255;
   if(out&&Math.abs(r-e)<12)return null;
   v.push(out?r<e?245:75:cover[i+1])
  }
  let best=-1,at=e;
  for(let k=12;k<76;k++){let step=-6*Math.abs(k-44);for(let i=1;i<=10;i++)step+=v[k-i]-v[k+i-1];if(step>best){best=step;at=e-44+k}}
  return at/2
 });
 t.rim={edge,clean:[]};
 return [15,21].map((wide,w)=>{
  const h=wide>>1,each=t.rim.clean[w]=Array(n).fill(-99);let most=-99;
  for(let j=0;j<n;j++){
   const y=Array.from({length:wide},(_,k)=>edge[(j+k-h+n)%n]);const seen=y.map(v=>v===null?0:1);if(seen.reduce((a,b)=>a+b)<.6*wide)continue;
   let weight=seen,off=y;
   for(let round=0;round<4;round++){
    const M=Array.from({length:3},()=>Array(4).fill(0));
    y.forEach((v,k)=>{const x=(k-h)/h,row=[1,x,x*x];for(let a=0;a<3;a++){for(let b=0;b<3;b++)M[a][b]+=weight[k]*row[a]*row[b];M[a][3]+=weight[k]*row[a]*v}});
    const fit=solve(M);if(!fit)break;
    off=y.map((v,k)=>{const x=(k-h)/h;return v-fit[0]-fit[1]*x-fit[2]*x*x});weight=off.map((r,k)=>seen[k]/Math.max(1,Math.abs(r)/.4))
   }
   const like=(r,s)=>Math.exp(-r*r/2/s/s)/s;
   each[j]=off.reduce((sum,r,k)=>sum+seen[k]*Math.log((.96*like(r,.35)+.006)/(.9*like(r,1.7)+.015)),0);most=Math.max(most,each[j])
  }
  return most
 })
}
// True when cloth, paper or a board lies over the edge, even in the colour of the
// road, by the network's outline `t`. It leaves a dent. A ragged patch has dents
// too, up to a fifth of the radius on the site photos, but the ground in those is the same
// road: just as coarse, and no warmer in colour. (Bluer is only shade.)
// Where the sand ends ragged all the way round nothing lies over it, and a patch of
// any shape counts (`t.free`), as an estimate where the ground in a dent is still
// unlike the road (`t.doubt`). Less surely so, only its depth no longer tells a dent.
function clothOver(t,rect,N,dim,cover){
 const L=edgeLimits.cloth,flat=straightness(t),least=Math.min(...flat),clean=cleanCut(t,cover,rect,N),under=limit=>clean.every((v,k)=>v<limit[k]);
 if(least<L.straightest)return true;
 const torn=under(L.torn),free=under(L.ragged)&&t.sure,lies=clothShows(t,rect,N,dim,flat,least,torn);
 t.ragged=torn;t.free=free||!lies&&torn;t.doubt=free&&lies;t.strange=!!t.strange||t.free&&lies;
 return lies&&!free
}
// The older signs: a side or a dent that is straight, or ground in it unlike the road.
function clothShows(t,rect,N,dim,flat,least,torn){
 const L=edgeLimits.cloth;
 const n=t.radius.length,even=evenRays(t,3),{off,oval}=ovalThrough(t,even,.035,.08,.45*n,8);if(!off)return least<L.straight;
 // How much wider the patch is if something does lie in its dents.
 const size=even.reduce((a,b)=>a+b);t.full=oval.reduce((sum,v,j)=>sum+Math.max(v,even[j]),0)/size-1;
 // A cover over a third of the edge pulls that oval in with it. The sides it leaves
 // free still reach as far as the patch did.
 t.most=Math.max(t.full,[...even].sort((a,b)=>a-b)[Math.floor(.7*n)]*n/size-1);
 // And how much smaller without what bulges out, as white paper does.
 t.bare=1-oval.reduce((sum,v,j)=>sum+Math.min(v,even[j]),0)/size;
 const out=off.map((v,j)=>t.skip[j]?0:v);
 const at=(j,r)=>{
  const a=j*2*Math.PI/n,x=Math.round(t.center[0]+r*Math.cos(a)),y=Math.round(t.center[1]+r*Math.sin(a)),i=y*N+x;
  if(x<0||y<0||x>=N||y>=N||rect[4*i+3]!==255)return null;
  const [red,green,blue]=[0,1,2].map(c=>rect[4*i+c]);
  return [((red/255)**2.2+2*(green/255)**2.2+(blue/255)**2.2)/4,(red-blue)/(red+blue+20),dim?dim[i]:0]
 };
 // Light, colour, share of shade, and the change in light over 4 and over 7 mm.
 const ground=rays=>{
  const light=[],colour=[],grain=[0,0],pairs=[0,0];let shade=0;
  for(const [j,from,to] of rays)for(let r=from;r<to;r+=2){
   const a=at(j,r);if(!a)continue;
   light.push(a[0]);colour.push(a[1]);shade+=a[2];
   [8,14].forEach((d,k)=>{const b=r+d<to?at(j,r+d):null;if(b){grain[k]+=Math.abs(a[0]-b[0])/(a[0]+b[0]+.03);pairs[k]++}})
  }
  return colour.length<60||!pairs[0]||!pairs[1]?null:{light:med(light),colour:med(colour),dark:shade/colour.length>.3,grain:grain.map((v,k)=>v/pairs[k])}
 };
 const odd=(a,b)=>{
  const rays=Array.from({length:b-a+1},(_,k)=>(a+k)%n),deep=Math.min(...rays.map(j=>out[j])),straight=Math.min(...rays.map(j=>flat[j]));
  if(deep>-L.dent)return false;
  if(!torn&&deep<-L.deepest||deep<-L.deep&&straight<L.straightDeep)return true;
  const inside=rays.map(j=>[j,even[j]+8,Math.max(oval[j],even[j]+24)]),beside=[];
  for(let k=b+4;k<a+n-4;k++){const j=k%n;if(!t.skip[j]&&out[j]>-.03)beside.push([j,even[j]+8,even[j]+40])}
  const here=ground(inside);if(!here)return true;
  const around=[];for(let q=0;q+15<=beside.length;q+=10){const part=ground(beside.slice(q,q+15));if(part)around.push(part)}
  if(around.length<3)return true;
  const coarser=road=>[0,1].reduce((sum,k)=>sum+here.grain[k]/med(road.map(r=>r.grain[k]))/2,0),alike=around.filter(r=>r.dark===here.dark);
  // Three times as bright as the road once the shade is evened out: dark blue
  // cloth taken for shade.
  if(here.light>3*med((alike.length<3?around:alike).map(r=>r.light)))return true;
  // Hardly any road in the same light: the colour says nothing then, but shade
  // only makes the change in light look bigger, never smaller.
  if(alike.length<3)return deep<-L.dark&&coarser(around)<.9;
  const coarse=coarser(alike),warmer=here.colour-med(alike.map(r=>r.colour)),darker=Math.log2(med(alike.map(r=>r.light))/here.light);
  // Cloth is never coarser than the road. The edge of tree shade is, and warmer.
  // A side of the dent that is nearly straight counts along, a natural one hardly
  // ever strays less than .6. So does ground much darker than the road.
  // Ground much lighter than the rest, and as coarse, is road in a patch of sun:
  // that is warmer by itself.
  const sunny=darker<-.8&&coarse>.9;
  return coarse<1.05&&Math.max(0,.9-straight)/.4+(sunny?0:Math.max(0,warmer)/.02)+Math.max(0,1-coarse)/.2+.7*Math.max(0,darker-.4)>L.unlike
 };
 // A side this straight is cloth, unless loose sand lies on the road along it: then
 // the ground there is lighter than the road elsewhere, as coarse and no warmer.
 if(least<L.straight){
  const from=flat.indexOf(least),part=(a,b)=>ground(Array.from({length:b-a+1},(_,k)=>(from+a+k+n)%n).filter(j=>!t.skip[j]).map(j=>[j,t.radius[j]+8,t.radius[j]+32]));
  const here=part(-10,10),road=[];for(let k=15;k+14<n-15;k+=10){const ground=part(k,k+14);if(ground&&here&&ground.dark===here.dark)road.push(ground)}
  if(road.length<3)return true;
  const coarse=[0,1].reduce((sum,k)=>sum+here.grain[k]/med(road.map(r=>r.grain[k]))/2,0);
  if(coarse<.9||here.colour-med(road.map(r=>r.colour))>.015||Math.log2(here.light/med(road.map(r=>r.light)))<L.strewn)return true
 }
 // A mat, a towel or a hand can have a ragged side and the road's own tone. What a
 // dent could hide, or a bulge add, is never left out of the size in silence.
 const most=L.hides;t.strange=t.full>most.full||t.bare>most.bare||Math.min(...out)<-most.deep||Math.max(...out)>most.bulge;
 // A dent of middling size does not count where the trained check finds nothing lying
 // in it: then it is the patch's own.
 if(t.strange&&t.full<most.wide&&t.bare<=most.bare&&Math.max(...out)<=most.bulge){
  let own=true;
  for(let a=0;a<n&&own;a++){
   if(out[a]>=-.02||out[(a-1+n)%n]<-.02)continue;
   let b=a;while(out[(b+1)%n]<-.02&&b-a<n/2)b++;
   const deep=-Math.min(...Array.from({length:b-a+1},(_,k)=>out[(a+k)%n]));if(deep<.06)continue;
   const signs=deep<most.deepest?dentSigns(t,rect,N,at,{even,oval,out},a,b,deep):null;
   own=!!signs&&lying(signs)<most.sure
  }
  if(own)t.strange=false
 }
 // Every dent by itself: the deepest can be the patch's own.
 for(let a=0;a<n;a++){
  if(out[a]>=-.025||out[(a-1+n)%n]<-.025)continue;
  let b=a;while(out[(b+1)%n]<-.025&&b-a<n/2)b++;
  if(odd(a,b))return true
 }
 return false
}
// What tells a dent of the patch from one where something lies over the edge: the
// ground in it against the road beside the patch in the same light (change in light
// over 1 to 12 mm, colour, brightness), also measured against how much that road
// varies by itself, and how sharp and how ragged the sand ends there.
function dentSigns(t,rect,N,at,{even,oval,out},a,b,deep){
 const n=t.radius.length,steps=[2,4,8,14,24],rays=Array.from({length:b-a+1},(_,k)=>(a+k)%n),ring=[];
 for(let k=b+4;k<a+n-4;k++){const j=k%n;if(!t.skip[j]&&out[j]>-.02)ring.push(j)}
 const inside=rays.map(j=>[j,even[j]+6,Math.max(oval[j],even[j]+24)]);let dark=0,count=0;
 for(const [j,from,to] of inside)for(let r=from;r<to;r+=4){const v=at(j,r);if(v){dark+=v[2]>.3;count++}}
 const lit=dark>count/2;
 const look=(rays,any)=>{
  const same=v=>v&&(any||v[2]>.3===lit),change=steps.map(()=>[0,0]),light=[],colour=[];
  for(const [j,from,to] of rays)for(let r=from;r<to;r+=2){
   const v=at(j,r);if(!same(v))continue;light.push(Math.log2(v[0]+.01));colour.push(v[1]);
   steps.forEach((d,k)=>{const w=r+d<to?at(j,r+d):null;if(same(w)){change[k][0]+=Math.abs(v[0]-w[0])/(v[0]+w[0]+.03);change[k][1]++}})
  }
  if(light.length<60)return null;
  light.sort((a,b)=>a-b);colour.sort((a,b)=>a-b);
  const part=(v,f)=>v[Math.floor(f*(v.length-1))],g=change.map(([v,c])=>c>20?Math.log(v/c+.001):NaN),mid=part(light,.5);
  return [g[0],g[1]-g[0],g[2]-g[1],g[3]-g[2],g[4]-g[3],10*part(colour,.5),mid,part(light,.95)-mid,mid-part(light,.05),Math.log(part(colour,.9)-part(colour,.1)+.01)]
 };
 const near=look(inside)||look(inside,true),beside=ring.map(j=>[j,even[j]+6,even[j]+38]),by=look(beside)||look(beside,true);
 const band=(rays,past)=>look(rays.map(j=>[j,Math.max(even[j],past?oval[j]:0)+6,Math.max(oval[j],even[j])+56]));
 const here=band(rays),behind=band(rays,true)||here,wide=clamp(rays.length,12,30),road=[];
 for(let q=0;q+wide<=ring.length;q+=wide>>1){const v=band(ring.slice(q,q+wide));if(v)road.push(v)}
 if(!near||!by||!here||road.length<2)return null;
 const usual=[.08,.05,.05,.05,.07,.12,.2,.12,.12,.15],num=(v,low,high)=>Number.isFinite(v)?clamp(v,low,high):0;
 const middle=usual.map((_,k)=>{const v=road.map(r=>r[k]).filter(Number.isFinite);return v.length?med(v):NaN});
 const spread=usual.map((u,k)=>{const v=road.map(r=>r[k]).filter(Number.isFinite),mean=v.reduce((a,b)=>a+b,0)/v.length;return Math.sqrt(v.reduce((a,b)=>a+(b-mean)**2,0)/v.length+u*u)});
 const apart=here.map((v,k)=>v-middle[k]),far=apart.map((v,k)=>num(v/spread[k],-6,6));
 // How sharp the edge is: its steepest mm against the whole step from sand to road.
 const grey=(j,r)=>{
  const a=j*2*Math.PI/n,X=t.center[0]+r*Math.cos(a),Y=t.center[1]+r*Math.sin(a),x=Math.floor(X),y=Math.floor(Y),i=4*(y*N+x);if(x<1||y<1||x>N-3||y>N-3)return NaN;
  const f=X-x,g=Y-y,v=k=>(rect[i+k]+2*rect[i+k+1]+rect[i+k+2])/4;return (v(0)*(1-f)+v(4)*f)*(1-g)+(v(4*N)*(1-f)+v(4*N+4)*f)*g
 };
 const {edge,clean}=t.rim,sum=v=>v.reduce((a,b)=>a+b,0);
 const sharp=edge.map((e,j)=>{
  if(e===null)return null;const v=Array.from({length:33},(_,k)=>grey(j,2*e+k-16)),all=(sum(v.slice(0,8))-sum(v.slice(-8)))/8;if(!(all>15))return null;
  let best=0;for(let k=8;k<25;k++)best=Math.max(best,v[k-1]-v[k+1]);return best/all
 });
 const known=v=>{v=v.filter(x=>x!==null);return v.length>3?med(v):null},ragged=v=>known(v.slice(1,-1).map((x,k)=>x===null||v[k]===null||v[k+2]===null?null:Math.abs(x-(v[k]+v[k+2])/2)));
 const ratio=(a,b)=>a===null||b===null?0:clamp(Math.log((a+1e-4)/(b+1e-4)),-2.5,2.5),jag=ragged(rays.map(j=>edge[j])),all=ragged(edge);
 const most=k=>Math.max(...rays.map(j=>clean[k][j]));
 return [...apart.map(v=>num(v,-2,2)),...far.map(Math.abs),...behind.map((v,k)=>num(v-middle[k],-2,2)),
  ratio(known(rays.map(j=>sharp[j])),known(sharp.filter((_,j)=>out[j]>-.02))),ratio(jag===null?null:jag+.1,all===null?null:all+.1),clamp(most(0),-25,12)/10,clamp(most(1),-35,12)/10,5*deep,
  ...near.slice(0,7).map((v,k)=>num(v-by[k],-3,3)),Math.sqrt(sum(far.map(v=>v*v))/far.length)]
}
// Trained on real patches with drawn mats, towels, gravel, dirt and hands over the
// edge, and the same patches with dents of their own. Over 0 something may lie there.
const lyingWeights=[[-.2334,-1.941,-.1967,2.274,.4431,-.05131,-.5323,.1633,-.1635,-.6817,.07455,.3908,-.09832,-.1555,-.04737,-.08857,-.3303,.1829,.07952,.1487,-.03681,-2.728,1.538,2.269,1.993,-.9185,.2522,-.431,.6991,-.3215,1.482,-.1461,-.5657,-.1186,1.292,-.2679,-1.895,-2.432,-1.19,.01674,2.206,-1.219,.2529],[.3212,2.453,.6011,-.02862,4.945,-.02803,-.2692,-.2872,-.02222,.1738,.01556,.05636,.01756,-.01324,.004044,.02134,-.02316,.03095,-.01275,.01678,-.01157,3.138,-.3856,4.431,-4.949,.005821,.03655,-.08641,.1368,.15,3.195,1.583,-.07555,-.01859,.1636,1.085,5.129,1.735,4.936,3.579,.4036,.1952,.04783],-4.7275];
const lying=v=>v.reduce((sum,x,k)=>sum+lyingWeights[0][k]*x+lyingWeights[1][k]*x*x,lyingWeights[2]);
const evenRays=(t,k)=>{const n=t.radius.length;return t.radius.map((_,j)=>med(Array.from({length:2*k+1},(_,i)=>t.radius[(j+i-k+n)%n])))};
// The smooth oval through an outline, and how far each direction lies off it as
// a share of the radius. It is fitted again without the directions more than
// `under` inside or `past` outside, so a dent cannot pull it in.
function ovalThrough(t,even,under,past,least,rounds){
 const n=t.radius.length,terms=j=>{const a=j*2*Math.PI/n;return [1,Math.cos(a),Math.sin(a),Math.cos(2*a),Math.sin(2*a)]};
 let use=t.skip.map(v=>!v),off=null,oval=null;
 for(let round=0;round<rounds;round++){
  const M=Array.from({length:5},()=>Array(6).fill(0));let used=0;
  for(let j=0;j<n;j++){if(!use[j])continue;used++;const row=terms(j);for(let a=0;a<5;a++){for(let b=0;b<5;b++)M[a][b]+=row[a]*row[b];M[a][5]+=row[a]*even[j]}}
  const fit=used>=least?solve(M):null;if(!fit||!(fit[0]>0))break;
  oval=even.map((_,j)=>terms(j).reduce((sum,x,a)=>sum+x*fit[a],0));
  off=even.map((v,j)=>v/oval[j]-1);
  use=off.map((v,j)=>!t.skip[j]&&v>-under&&v<past)
 }
 return {off,oval}
}
// Directions where something lies over the sand edge, such as a dark boot. It
// looks like road, so the edge is traced around it and the patch reads small.
// It leaves a broad dent in an otherwise smooth oval. A ragged patch has such
// dents of its own (13% of the radius on a real one), so a dent only counts
// when the ground in it does not look like the road beside the rest of the
// sand: a boot, a hand or cloth is much darker or lighter, or far smoother.
function coveredRays(t,rect,N,dim=null){
 const n=t.radius.length,even=evenRays(t,4),{off,oval}=ovalThrough(t,even,.06,.06,n/2,6);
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
 if(near.some((v,j)=>v&&(oval[j]-end[j]>.05*oval[j]||end[j]-oval[j]>.125*oval[j])))return false;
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
// The light on a stretch of ground, by its colour: shade is lit by the blue sky.
// Summed over the stretch, so that pixels crushed to black do not count.
function groundTint(sun,N,center,angle,from,to){
 let red=0,blue=0,light=0,n=0;
 for(let r=from;r<to;r++){
  const x=Math.round(center[0]+r*Math.cos(angle)),y=Math.round(center[1]+r*Math.sin(angle)),i=y*N+x;
  if(x<0||y<0||x>=N||y>=N||!(sun.gray[i]>=0))continue;
  red+=sun.red[i];blue+=sun.blue[i];light+=sun.gray[i];n++
 }
 return [red,blue,light,n]
}
const tintOf=([red,blue])=>Math.log((blue+1)/(red+1));
// Whether the ground just past `e` gives way to much darker ground further out
// that is not in blue shade either.
function secondDrop(sun,N,center,angle,e,dim){
 const level=(from,to)=>{
  let sum=0,n=0;
  for(let k=-3;k<=3;k++)for(let r=from;r<to;r++){
   const a=angle+k*Math.PI/90,x=Math.round(center[0]+r*Math.cos(a)),y=Math.round(center[1]+r*Math.sin(a)),i=y*N+x;
   if(x<0||y<0||x>=N||y>=N||!(sun.gray[i]>=0)||dim&&dim[i]>.3)continue;
   sum+=sun.gray[i];n++
  }
  return n<7*(to-from)*.6?NaN:sum/n
 };
 const near=level(e*1.02,e*1.06);
 for(let k=1.08;k<1.45;k+=.04)if(level(e*k,e*(k+.06))<near*edgeLimits.drop)return true;
 return false
}
// Brightness of the sand and of the road where the sun reaches them, or null
// when the photo doesn't show both. Without `dim` nothing is in blue shade.
function sunLevels(t,sun,N,dim,hole){
 const n=t.radius.length,S=[],R=[];
 for(let y=1;y<N;y+=3)for(let x=1;x<N;x+=3){
  const i=y*N+x,v=sun.gray[i];if(!(v>=0)||dim&&dim[i]>=.05)continue;
  const dx=x-t.center[0],dy=y-t.center[1],r=hypot(dx,dy),e=t.radius[Math.round(((Math.atan2(dy,dx)/(2*Math.PI)+1)%1)*n)%n];
  if(r>hole+10&&r<e*.9)S.push(v);else if(r>e*1.12&&r<e*1.45)R.push(v)
 }
 if(S.length<200||R.length<200)return null;
 S.sort((p,q)=>p-q);const sand=S[Math.floor(S.length*.6)],road=med(R);
 return sand>2*road?{sand,road}:null
}
// Where a shadow ends close to the sand, the ground beside it is easily taken for
// shaded and brightened, and the edge then moves out into the road. The photo as
// it was taken settles that: where the sand is in the sun right up to a drop to
// road level, and what follows is not lit by the sky alone, the drop is the edge.
function sunEdge(t,sun,N,dim,hole){
 const n=t.radius.length,at=j=>j*2*Math.PI/n;
 const lit=sunLevels(t,sun,N,dim,hole);if(!lit)return 0;
 const {sand,road}=lit;
 const inside=t.radius.map((e,j)=>groundTint(sun,N,t.center,at(j),Math.max(hole+6,e*.6),e*.9));
 // Colour of the sunlit sand: the least blue half of the directions.
 const own=inside.map((v,j)=>tintOf(v)).sort((p,q)=>p-q)[Math.floor(n*.25)];
 const reach=[],rays=[];
 for(let j=0;j<n;j++){
  const line=[];for(let r=0;r<t.radius[j]+30;r++){const x=Math.round(t.center[0]+r*Math.cos(at(j))),y=Math.round(t.center[1]+r*Math.sin(at(j)));line.push(x<0||y<0||x>=N||y>=N?NaN:sun.gray[y*N+x])}
  rays.push(line)
 }
 for(let j=0;j<n;j++){
  let sum=0,best=0,edge=0;
  for(let r=hole+4;r<t.radius[j]+6;r++){let v=0,k=0;for(let d=-3;d<=3;d++){const q=rays[(j+d+n)%n][r];if(q>=0){v+=clamp((q-road)/(sand-road),0,1);k++}}if(k)sum+=v/k-.5;if(sum>best){best=sum;edge=r+.5}}
  reach.push(edge)
 }
 // Where the two edges are apart and the colour does not settle it, the smooth
 // oval through the clear directions picks the place between them.
 const open=[],clear=t.radius.map((e,j)=>{
  const x=reach[j];if(t.skip[j]||!(x>hole+16))return false;if(e-x<2)return true;
  let red=0,blue=0,light=0,count=0;const from=x+2+.6*(e-x);
  for(let d=-3;d<=3;d++){const g=groundTint(sun,N,t.center,at(j+d),from,Math.max(e,from+6));red+=g[0];blue+=g[1];light+=g[2];count+=g[3]}
  // Only sand can be brighter in the shade than the road is in the sun.
  if(count>9&&light>count*road*edgeLimits.lift)return true;
  const tint=count<10?9:tintOf([red,blue])-own;
  if(tint>edgeLimits.blue&&count>9||e-x>edgeLimits.strip&&tint>edgeLimits.sky)return true;
  open.push([j,x,tint]);return false
 });
 if(!open.length)return 0;
 const terms=j=>[1,Math.cos(at(j)),Math.sin(at(j)),Math.cos(2*at(j)),Math.sin(2*at(j))],M=Array.from({length:5},()=>Array(6).fill(0));let used=0;
 for(let j=0;j<n;j++){if(!clear[j])continue;used++;const row=terms(j);for(let a=0;a<5;a++){for(let b=0;b<5;b++)M[a][b]+=row[a]*row[b];M[a][5]+=row[a]*t.radius[j]}}
 const fit=used>=n*.25?solve(M):null;if(!fit)return 0;
 let moved=0;const next=t.radius.slice();
 for(const [j,x] of open){next[j]=clamp(terms(j).reduce((sum,v,a)=>sum+v*fit[a],0),x,t.radius[j]);if(next[j]<t.radius[j])moved++}
 if(moved)t.radius=next;
 return moved
}
// A shadow can end a few mm inside the sand edge and run along it. The rim of
// sand beyond it is then about as dark as sunlit road, so the edge is traced
// along the shadow. But shaded sand is far brighter than the road next to it in
// the same shade, so the edge goes out to that second drop. Returns how many
// directions moved.
function shadeStrip(t,sun,N,dim){
 const n=t.radius.length,next=t.radius.slice(),found=t.radius.map(()=>0),sure=t.radius.map(()=>false);
 const level=(j,from,to)=>{
  let sum=0,dark=0,count=0;
  for(let k=-2;k<=2;k++)for(let r=from;r<to;r++){
   const a=(j+k)*2*Math.PI/n,x=Math.round(t.center[0]+r*Math.cos(a)),y=Math.round(t.center[1]+r*Math.sin(a)),i=y*N+x;
   if(x<0||y<0||x>=N||y>=N||!(sun.gray[i]>=0))continue;
   sum+=sun.gray[i];dark+=dim[i];count++
  }
  return count<5*(to-from)*.6?null:[sum/count,dark/count]
 };
 for(let j=0;j<n;j++){
  if(t.skip[j])continue;
  const e=t.radius[j],inside=level(j,e-14,e-6),near=level(j,e+3,e+9),far=level(j,e+34,e+60);
  if(!inside||!near||!far||far[1]<edgeLimits.strips[0]||near[1]<far[1]-.15||near[0]<edgeLimits.strips[1]*(far[0]+1))continue;
  const half=(near[0]+far[0])/2;let r=e+6;
  for(;r<e+34;r++){const v=level(j,r,r+4);if(!v||v[0]<half)break}
  if(r<e+34){found[j]=r+2-e;sure[j]=inside[1]<=.2}
 }
 // It starts where the sand is in the sun right up to the shadow, for a good
 // stretch, and goes on as far as the second drop shows. Elsewhere such a drop
 // is only the thin dust around the sand.
 let moved=0;const move=j=>{if(found[j]&&next[j]===t.radius[j]){next[j]+=found[j];moved++;return true}return false};
 for(let a=0;a<n;a++){
  if(!sure[a]||sure[(a-1+n)%n])continue;
  let b=a;while(sure[(b+1)%n]&&b-a<n)b++;
  if(b-a+1<edgeLimits.strips[2])continue;
  for(let j=a;j<=b;j++)move(j%n);
  // Up to three directions in between may be hidden by a stone.
  for(let j=b+1,miss=0;miss<4&&j<a+n;j++)miss=move(j%n)?0:miss+1;
  for(let j=a-1+n,miss=0;miss<4&&j>b;j--)miss=move(j%n)?0:miss+1
 }
 t.radius=next;return moved
}
// Thin shade along the rim, too weak to show by its colour, makes the edge come
// where the sunlit sand ends, up to 12 mm too far in. That rim is still smooth,
// unlike road: so the first few mm outside the edge are held against the road
// further out, in every direction that is in the light.
function shadedRim(t,rect,N,dimmed){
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
 return lit>=n/6&&below(.6)>=edgeLimits.dull*lit&&below(.5)>=edgeLimits.dullest*lit
}
function measureSand(rect,N,hole=0,band=null,dim=null,white=255,evened=false,wide=40,free=false,sun=null){
 const t=traceSand(rect,N,hole,band,white,evened?dim:null,wide),none={center:[N/2,N/2],base:N*.3,good:false,mixed:false,coverage:0,spread:1,cut:false,weak:[0,1,2,3,4,5,6,7],
  axes:[0,1,2,3].map(j=>[0,1].map(k=>polar([N/2,N/2],N*.3,j*Math.PI/4+k*Math.PI)))};
 if(!t)return none;
 const n=t.radius.length,angle=j=>j*2*Math.PI/n;
 if(sun&&dim)sunEdge(t,sun,N,dim,hole);
 const strip=sun&&dim?shadeStrip(t,sun,N,dim):0;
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
  plain=measureSand(rect,N,hole,band,dim,white,evened,wide,true,sun)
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
 // By its colour that ground must also be in the shade, where the photo shows it.
 const lit=sun&&shaded.some(Boolean)?sunLevels(t,sun,N,dim,hole):null;
 if(sun)for(let j=0;j<n;j++)if(shaded[j]){
  let red=[0,0],blue=[0,0],light=0,count=0;const e=t.radius[j];
  for(let k=-3;k<=3;k++){const a=groundTint(sun,N,t.center,angle(j+k),e*.75,e*.95),b=groundTint(sun,N,t.center,angle(j+k),e*1.04,e*1.18);red[0]+=a[0];blue[0]+=a[1];red[1]+=b[0];blue[1]+=b[1];const c=groundTint(sun,N,t.center,angle(j+k),e*1.02,e*1.08);light+=c[2];count+=c[3]}
  // Grey or green shade does not show by its colour. But shaded sand is still
  // brighter than sunlit road, or it ends in a second drop further out.
  if(!lit||light>count*lit.road*edgeLimits.lift||secondDrop(sun,N,t.center,angle(j),e,dim))continue;
  if(tintOf([red[1],blue[1]])-tintOf([red[0],blue[0]])<edgeLimits.sky*.75)shaded[j]=false
 }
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
 // The outline in 60 directions, mm from its middle, to know a patch again.
 const ring=hole?Array.from({length:60},(_,j)=>+((t.radius[3*j]+t.radius[3*j+1]+t.radius[3*j+2])/6).toFixed(1)):null;
 return {center:t.center,base,ring,axes,weak,over,cut,uneven:!cut&&!over.length&&rough<=edgeLimits.uneven&&poor.filter((v,j)=>v&&Math.abs(off[j])<=edgeLimits.bump).length<3,coverage:1-bad/n,spread:rough,edges:[],outline:Object.assign(t,{sure:!cut&&poor.filter((v,j)=>v&&Math.abs(off[j])<=edgeLimits.bump).length<9}),...(strip?{strip}:{}),
  soft:!cut&&!over.length&&weak.length<3&&rough<=edgeLimits.softEven&&bad<=edgeLimits.softRays,
  mixed:levels[Math.floor(n*.1)]<levels[Math.floor(n*.9)]*.72,
  good:rough<=edgeLimits.rough&&bad<=(wide>40&&rough<=edgeLimits.even?edgeLimits.fewer:edgeLimits.weakRays)&&!cut&&!(hole&&shadedRim(t,rect,N,dimmed))&&(!plain||plain.good)}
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
// Sizes from the network run this much wide of the usual reading on the site photos.
const learntTrim=.9935;
// The ground laid flat as the camera took it, with sand painted by how much of
// each spot the network says is sand. Null without enough ground to read.
function learnt(rect,N,at,taken,tool,inner,u){
 const flat=new Uint8ClampedArray(rect.length);
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const i=4*(y*N+x),k=at([x,y]),far=hypot(x-N/2,y-N/2);
  if(k<0)continue;
  if(far<inner-6||far<170/u&&tool([x,y])){flat[i+3]=128;continue}
  for(let j=0;j<3;j++)flat[i+j]=taken[k+j];flat[i+3]=255
 }
 const look=sandLook(flat,N);if(!look)return null;
 const {cover}=look;
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const i=4*(y*N+x);flat[i]=flat[i+1]=flat[i+2]=Math.round(255*(.04+.9*cover[(y>>1)*(N/2)+(x>>1)])**(1/2.2))
 }
 return {...look,flat}
}
// Sand blown over the road beside the patch hides where the patch ends, and both
// readings then go too far. The second network sees no stones standing out of a
// film and finds the seam under it. `t` is the edge as the first one drew it;
// the edge without the film comes back, or null where there is none.
// On a road unlike those it learnt from it also misses sand well inside the
// patch, and then it does not count (`sure`).
const filmLimits={thick:.12,over:.012,thin:.06,some:.004,wide:7,sure:.95,full:.28,sound:.4,beside:8,least:.01,little:.005,apart:-.004,deep:.18,dark:.43,seen:.01,firm:.2,edge:1.4,veil:19,bare:17,hint:2.3,seam:1.21,solid:1.33,ringed:.13,long:3.3,streaks:1.07,feathery:.05,thickest:4.5,round:.03,much:.02,clear:.3,swept:[.04,.025],open:[.055,.02],single:[.06,.02],heavy:[.07,.02],worst:[.085,.03],sandy:3,middle:[.05,.025],unsure:[.065,.05],doubt:[.05,.045],margin:[.02,.03],hazy:[.06,.05],spotted:[.1,.05],specks:17.5,mottled:.2,half:.0205};
function underFilm(t,{inside,film,cover},N,rect=null){
 const W=N/4,n=t.radius.length,at=(a,x,y)=>{
  x=clamp(x/4-.375,0,W-1.01);y=clamp(y/4-.375,0,W-1.01);const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,k=j*W+i;
  return (a[k]*(1-u)+a[k+1]*u)*(1-v)+(a[k+W]*(1-u)+a[k+W+1]*u)*v
 };
 let known=0,count=0;
 const edge=t.radius.map((e,j)=>{
  const c=Math.cos(j*2*Math.PI/n),s=Math.sin(j*2*Math.PI/n);let sum=0,low=0,best=e*.6;
  for(let r=Math.max(e*.5,96);r<e*.85;r+=6){const p=at(inside,t.center[0]+r*c,t.center[1]+r*s);if(p){known+=p;count++}}
  for(let r=e*.6;r<e*1.1;r++){sum+=.5-clamp((at(inside,t.center[0]+r*c,t.center[1]+r*s)-.63)/.24,0,1);if(sum<low){low=sum;best=r+1}}
  let f=0;for(let r=2;r<22;r+=2)f+=at(film,t.center[0]+(best+r)*c,t.center[1]+(best+r)*s)/10;
  return [best,f]
 });
 const around=(j,f)=>{let s=0;for(let k=-filmLimits.wide;k<=filmLimits.wide;k++)s+=f((j+k+n)%n);return s/(2*filmLimits.wide+1)};
 const level=edge.map((_,j)=>[around(j,k=>edge[k][1]),around(j,k=>1-edge[k][0]/t.radius[k])]);
 const found=level.map(([f,o])=>f>filmLimits.thick&&o>filmLimits.over);
 // (The seam is where it is three quarters sure of the patch: halfway lies in the film.)
 // From there it goes on for as long as any of it is seen.
 for(const step of [1,n-1])for(let i=0,j=0;i<2*n;i++,j=(j+step)%n)if(found[j]&&!found[(j+step)%n]){const [f,o]=level[(j+step)%n];if(f>filmLimits.thin&&o>filmLimits.some)found[(j+step)%n]=true}
 // Shade falling over the edge looks to it like such a film, but it cuts deep
 // into the patch, or is far darker than the sand further in.
 if(rect){
  const seen=new Uint8Array(n),light=(j,a,b)=>{
   let s=0,c=0;const u=Math.cos(j*2*Math.PI/n),v=Math.sin(j*2*Math.PI/n);
   for(let r=a;r<b;r++){const x=Math.round(t.center[0]+r*u),y=Math.round(t.center[1]+r*v),i=4*(y*N+x);if(x>=0&&y>=0&&x<N&&y<N&&rect[i+3]===255){s+=(rect[i]/255)**2.2+2*(rect[i+1]/255)**2.2+(rect[i+2]/255)**2.2;c++}}
   return c&&s/c
  };
  for(let j=0;j<n;j++)if(found[j]&&!seen[j]){
   let a=j;while(a>j-n&&found[(a-1+2*n)%n])a--;
   const run=[];for(let k=a;k<a+n&&found[(k+n)%n];k++){run.push((k+n)%n);seen[(k+n)%n]=1}
   let deep=0,dark=0,all=0;
   for(const k of run){const [e]=edge[k],w=t.radius[k]-e;if(w<4)continue;deep=Math.max(deep,w/t.radius[k]);const f=light(k,e+1,t.radius[k]-1),q=light(k,e*.8,e-3);if(f&&q){dark+=w*Math.log(q/f);all+=w}}
   if(deep>filmLimits.deep&&run.length<n/3||dark>filmLimits.dark*all)for(const k of run)found[k]=false
  }
 }
 // Where a patch ends ragged its sand is as full between the stones as further
 // in. A film hardly ever hides the road that well.
 const full=(a,b,j)=>{
  let count=0,all=0;const c=Math.cos(j*2*Math.PI/n),s=Math.sin(j*2*Math.PI/n);
  for(let r=a;r<b;r++){const x=Math.round((t.center[0]+r*c)/2),y=Math.round((t.center[1]+r*s)/2);if(x>=0&&y>=0&&x<N/2&&y<N/2){all++;if(cover[y*N/2+x]>.93)count++}}
  return [count,all]
 };
 const deep=edge.map(([e],j)=>full(Math.max(98,e*.7),e*.93,j)),rim=edge.map(([e],j)=>found[j]&&t.radius[j]-e>3?full(e+1,t.radius[j]-1,j):[0,0]);
 const sum=(a,k)=>a.reduce((s,v)=>s+v[k],0),usual=sum(deep,0)/Math.max(1,sum(deep,1));
 const thin=found.map((v,j)=>{let c=0,all=0;for(let k=-filmLimits.beside;k<=filmLimits.beside;k++){const q=rim[(j+k+n)%n];c+=q[0];all+=q[1]}return v&&(level[j][0]>filmLimits.sound||c<=filmLimits.full*usual*all)});
 // What is seen all along the edge, and how much of it stays where it is.
 const strong=level.map(l=>l[0]).sort((a,b)=>a-b)[Math.floor(.9*n)],knows=known>=count*filmLimits.sure;
 const left=edge.reduce((s,[e],j)=>s+(found[j]&&!(knows&&thin[j])?Math.max(0,1-e/t.radius[j]):0),0)/n;
 return {edge:edge.map(e=>e[0]),found:knows?thin:thin.map(()=>false),strong,left}
}
// Loose sand past the edge shows without any network too: just outside the edge
// the ground is brighter and more speckled than the road further out. Both are
// taken against the step from sand to road at the same place, so shade and
// exposure drop out. About 1 to 1.7 on clean patches, more with sand around them.
function sandFringe(rect,t,N){
 const n=t.radius.length,light=[],speck=[],median=a=>{const v=[...a].sort((x,y)=>x-y),h=v.length>>1;return v.length%2?v[h]:(v[h-1]+v[h])/2};
 for(let j=0;j<n;j+=2){
  const turns=[-3,-2,-1,0,1,2,3].map(k=>j*2*Math.PI/n+2*k/t.radius[j]).map(a=>[Math.cos(a),Math.sin(a)]);
  const read=(from,to)=>{
   const rows=[];
   for(let d=from;d<=to;d+=2){
    const v=[];
    for(const [c,s] of turns)for(const r of [t.radius[j]+d,t.radius[j]+d+1]){
     const x=Math.round(t.center[0]+r*c),y=Math.round(t.center[1]+r*s),i=4*(y*N+x);
     if(x>=0&&y>=0&&x<N&&y<N&&rect[i+3]===255)v.push(((rect[i]/255)**2.2+2*(rect[i+1]/255)**2.2+(rect[i+2]/255)**2.2)/4)
    }
    if(v.length>6)rows.push([v.reduce((a,b)=>a+b)/v.length,v.slice(2).reduce((s,g,k)=>s+Math.abs(g-v[k]),0)/(v.length-2)])
   }
   return rows
  };
  const sand=median(read(-32,-18).map(r=>r[0])),road=median(read(24,60).map(r=>r[0])),near=read(4,14);
  if(!near.length||!(sand>road*1.3))continue;
  const mean=k=>near.reduce((s,r)=>s+r[k],0)/near.length;
  light.push((mean(0)-road)/(sand-road));speck.push(mean(1)/(sand-road))
 }
 return light.length<20?null:+(median(speck)/.25+median(light)/.11).toFixed(2)
}
// Loose sand past the edge, thin or as dense as the patch, set against the same
// photo: the last 6 mm inside the edge are more speckled than the patch further in,
// with more holes, and end more sharply, and the first 3 mm outside are lighter than
// the road further out. Against its own patch and road, because rough or pale road
// is speckled and light by itself. `ring` puts it in one number, set on photos of
// four patches, each time on three and tried on the fourth. Where a dense ring meets
// the patch there is a seam, much more speckled than what lies further in: `seam`,
// 1.3 at most without a ring.
function sandRim(rect,t,N){
 const n=t.radius.length,level=(a,q)=>{a=a.filter(v=>v!==null).sort((x,y)=>x-y);return a.length?a[Math.floor(q*(a.length-1))]:null};
 const lines=t.radius.map((edge,j)=>{
  const line=[],c=Math.cos(j*2*Math.PI/n),e=Math.sin(j*2*Math.PI/n);
  for(let d=-60;d<44;d++){
   const x=Math.round(t.center[0]+(edge+d)*c),y=Math.round(t.center[1]+(edge+d)*e),i=4*(y*N+x);
   line.push(x>=0&&y>=0&&x<N&&y<N&&rect[i+3]===255?((rect[i]/255)**2.2+2*(rect[i+1]/255)**2.2+(rect[i+2]/255)**2.2)/4:null)
  }
  return line
 });
 const sand=lines.map(l=>level(l.slice(0,44),.75)),road=lines.map(l=>level(l.slice(84),.5));
 const near=(a,j,k)=>level(Array.from({length:2*k+1},(_,i)=>a[(j+i-k+n)%n]),.5);
 // Bands of 3 mm from 30 mm inside the edge to 3 mm outside: how light, how
 // speckled, and how much of them is hole or stone.
 const bands=Array.from({length:11},()=>({all:0,light:0,holes:0,steps:0,speck:0}));
 lines.forEach((l,j)=>{
  const s=near(sand,j,3),g=near(road,j,4);if(s===null||g===null||!(s>1.3*g))return;
  bands.forEach((b,k)=>{for(let d=6*k;d<6*k+6;d++){
   if(l[d]===null)continue;
   const v=(l[d]-g)/(s-g);b.all++;b.light+=v;if(v<.45)b.holes++;
   if(d%6<5&&l[d+1]!==null){b.steps++;b.speck+=Math.abs(l[d+1]-l[d])/(s-g)}
  }})
 });
 if(bands.some(b=>b.all<100||b.steps<100))return null;
 const mean=(from,to,f)=>bands.slice(from,to).reduce((a,b)=>a+f(b),0)/(to-from),light=b=>b.light/b.all,speck=b=>b.speck/b.steps,inner=mean(0,4,speck);
 const grain=100*bands[8].holes/bands[8].all*mean(8,10,speck),seam=Math.max(...bands.slice(4,7).map(speck))/inner;
 return {ring:+(1.84*grain+9.3*(light(bands[9])-light(bands[10]))+9.11*seam+21.98*light(bands[10])-7.75*light(bands[8])/mean(0,6,light)).toFixed(2),seam:+seam.toFixed(2)}
}
// How much more the ground changes across the directions than along them, within 2 mm
// of the edge: 1 or less on blown sand and along an even edge, more on feathers.
function sandStreaks(rect,t,N){
 const n=t.radius.length,at=(x,y)=>{
  x=Math.round(x);y=Math.round(y);const i=4*(y*N+x);
  return x<0||y<0||x>=N||y>=N||rect[i+3]!==255?NaN:((rect[i]/255)**2.2+2*(rect[i+1]/255)**2.2+(rect[i+2]/255)**2.2)/4
 };
 let along=0,across=0;
 for(let j=0;j<n;j+=.5){
  const k=Math.floor(j);if(t.skip[k])continue;
  const c=Math.cos(j*2*Math.PI/n),s=Math.sin(j*2*Math.PI/n);
  for(let d=-4;d<4;d+=2){
   const x=t.center[0]+(t.radius[k]+d)*c,y=t.center[1]+(t.radius[k]+d)*s,v=at(x,y),out=at(x+3*c,y+3*s),side=at(x-3*s,y+3*c);
   if(v===v&&out===out&&side===side){along+=(v-out)**2;across+=(v-side)**2}
  }
 }
 return along?+Math.sqrt(across/along).toFixed(3):0
}
// Lays bare road over such a film in each of `views`, taken from beside it at the
// same distance from the edge, mirrored. Says how much smaller that makes the patch
// (`share`), how much of a film is seen along its edge and how much of it was left.
function sweepFilm(views,t,look,N,least=filmLimits.least,bare=underFilm(t,look,N,views[1])){
 const signs={strong:+bare.strong.toFixed(3),left:+bare.left.toFixed(4)};
 const n=t.radius.length,{edge,found}=bare,share=found.reduce((s,v,j)=>s+(v?1-edge[j]/t.radius[j]:0),0)/n;
 if(share<least)return {share:0,...signs};
 const TAU=2*Math.PI,source=found.map((v,j)=>{
  if(!v)return null;let a=1,b=1;while(a<n&&found[(j+a)%n])a++;while(b<n&&found[(j-b+n)%n])b++;
  for(const turn of a<b?[2*a-1,1-2*b]:[1-2*b,2*a-1])if(a<n&&!found[(j+turn%n+n)%n])return turn;
  return null
 });
 const old=views.map(v=>v.slice());
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const i=4*(y*N+x),dx=x-t.center[0],dy=y-t.center[1],a=Math.atan2(dy,dx),j=Math.round((a/TAU+1)%1*n)%n,r=hypot(dx,dy);
  if(!found[j]||r<=edge[j]||r>t.radius[j]*1.5)continue;
  // With film all the way round the road further out has to do.
  const turn=source[j],q=turn===null?j:(j+turn%n+n)%n,far=turn===null?t.radius[j]*1.15+r-edge[j]:t.radius[q]+r-edge[j],b=a+(q-j)*TAU/n;
  const u=Math.round(t.center[0]+far*Math.cos(b)),v=Math.round(t.center[1]+far*Math.sin(b)),k=4*(v*N+u);
  if(u<0||v<0||u>=N||v>=N)continue;
  views.forEach((to,o)=>{if(to[i+3]===255&&old[o][k+3]===255)for(let c=0;c<3;c++)to[i+c]=old[o][k+c]})
 }
 return {share:+share.toFixed(4),...signs}
}
// How far the two readings of one photo may lie apart to count together, and
// how far before neither is trusted.
const shadeGap=.02,shadeMost=.06;
// The size half-way between two readings of the same photo. The two may take
// their diameters in different directions, so the first is brought to that size
// and keeps its own directions.
function between(p,q){
 const k=(1+q.base/p.base)/2;
 return {...p,base:p.base*k,across:Math.round(p.base*k),
  axes:p.axes.map(([a,b])=>{const m=[(a[0]+b[0])/2,(a[1]+b[1])/2];return [a,b].map(e=>e.map((v,j)=>m[j]+(v-m[j])*k))}),
  ...(p.ring?{ring:p.ring.map(v=>+(v*k).toFixed(1))}:{})}
}
// How much the ground at the edge looks like loose sand, in one number.
// `sandHint` goes by the ground beside the edge alone, and rough road has it too.
// `sandSigns` goes by `sandRim` and the film seen outside; `bare` stands in where
// there is no rim to go by.
const sandHint=signs=>signs?(signs.fringe??0)+3*signs.strong+60*Math.max(0,-(signs.drift??0)):0;
const sandSigns=signs=>signs?(signs.ring??filmLimits.bare)+15.87*(signs.strong??0):0;
// Sand blown over the road can hide part of the edge. The signs: film was taken
// off, the edge shows those in `sandSigns`, or the ground beside it is very sandy.
// The size is then an estimate, and this is how much smaller and larger the patch
// may be. Film that was left on only makes it read wide, most of all in the
// thickest sand or where the usual reading found no patch. Set on photos of four
// patches, each read by networks that had never seen that patch. A size itself is
// never shifted: a ragged patch can show the same signs without any film. Null for
// a plain reading.
function sandRange(film,signs,alone){
 const {seen,veil,thickest,swept,open,single,heavy,worst}=filmLimits,sandy=signs?.fringe??0;
 if(film<=seen&&sandSigns(signs)<=veil&&sandy<=filmLimits.sandy)return null;
 if(signs?.seam>filmLimits.seam||sandy>thickest)return worst;
 if(sandy>filmLimits.sandy)return heavy;
 return alone&&film<=seen?single:film>seen?swept:open
}
// The range of a whole test, from every look at the photo that was read. More
// than a little film that was taken off always counts. Signs alone change a little from look to look, also
// on a clean road, so they have to hold for the looks together.
function sandRanges(rows){
 const read=rows.filter(r=>r.ds&&r.shade),told=read.filter(r=>r.shade.estimate);if(!told.length)return null;
 const signs=read.map(r=>sandSigns(r.shade.signs)),off=told.some(r=>r.shade.kept||r.shade.soft||r.shade.doubt||r.shade.hazy||r.shade.film>filmLimits.half||!r.shade.signs||r.shade.signs.fringe>filmLimits.sandy);
 if(!off&&(Math.max(...signs)+Math.min(...signs))/2<=filmLimits.veil)return null;
 return [0,1].map(i=>Math.max(...told.map(r=>r.shade.estimate[i])))
}
function shadeChoice(usual,other,shade){
 const fine=r=>r.good&&!r.weak.length;
 // A film counts only where loose sand shows. On a fresh, clean patch the network
 // takes thin sand between stones at the edge for film, and with that off six
 // patches held against a ruler read up to 2% small.
 const loose=sandSigns(other.signs)>filmLimits.veil||other.signs?.fringe>filmLimits.sandy;
 if(other.film>filmLimits.seen&&other.before&&!loose){const whole=shadeChoice(usual,other.before,shade);if(fine(whole))return whole}
 // Behind a ring that thick the patch can be anything up to 13% smaller.
 // Once film was taken off, the ring went with it.
 // The edge of a shadow beside the sand looks much the same, so in shade the size is
 // an estimate that reaches down past such a ring.
 const ringed=other.signs?.seam>filmLimits.solid&&!(other.film>filmLimits.seen)&&!(other.signs.streaks>filmLimits.streaks);
 if(ringed&&shade){
  const seen=shadeChoice(usual,{...other,signs:{...other.signs,seam:filmLimits.solid}},shade);
  return fine(seen)?{...seen,shade:{...seen.shade,signs:other.signs,doubt:true,estimate:[filmLimits.ringed,.05].map((v,i)=>Math.max(v,seen.shade.estimate?.[i]||0))}}:seen
 }
 if(ringed)return {...usual,good:false,shade:{noticed:shade,learnt:'ring',signs:other.signs}};
 const picked=pickReading(usual,other,shade);let estimate=picked.good&&sandRange(other.film||0,other.signs,typeof picked.shade.usual==='string');
 const covered=r=>r.strange?[r.bare,r.full].map((v,i)=>Math.max(filmLimits.doubt[i],+((v||0)+filmLimits.margin[i]).toFixed(3))):[0,0],widest=(a,b)=>a.map((v,i)=>Math.max(v,b[i]));
 if(picked.good&&(other.doubt||other.strange)){picked.shade.doubt=true;estimate=widest(other.signs?.strong>filmLimits.mottled?filmLimits.spotted:filmLimits.doubt,estimate||[0,0])}
 if(estimate)estimate=widest(estimate,covered(other));
 // A long feathery edge can pass for loose sand. The range then reaches past the
 // size with all of it left on.
 if(estimate&&other.signs?.streaks>filmLimits.streaks)estimate=widest(estimate,[0,filmLimits.feathery]);
 if(estimate&&other.before)estimate=widest(estimate,[0,+(other.before.base/other.base-1+.03).toFixed(3)]);
 // Haze over the edge, or sun and shade that cross there, leave stretches where no
 // look is sure of itself. An even patch whose sand ends ragged all round is still
 // not covered by anything, so the size is an estimate: with film taken off, the
 // middle of before and after, as the patch ends between the two. Hardly wider than
 // the spreader there is too little sand for that.
 // A patch that is ragged for certain may be as uneven as a star.
 const hazed=()=>{
  const rows=other.before?[other.before,other]:[other];
  if(rows.some(r=>!r.ragged||r.spread>(other.free?.12:.08)||r.base<115)||Math.abs(rows[0].base/other.base-1)>.06)return null;
  const seen=rows.length>1?between(rows[0],other):other;
  return {...seen,good:true,weak:[],shade:{...picked.shade,learnt:+seen.base.toFixed(1),spread:+seen.spread.toFixed(3),hazy:true,estimate:widest(other.signs?.ring>filmLimits.specks?filmLimits.spotted:filmLimits.hazy,covered(other))}}
 };
 const veiled=other.before&&other.veiled&&!usual.glare&&hazed();if(veiled)return veiled;
 // What was taken for film may be shade. If the reading does not hold without it,
 // the middle of it and the one from before counts: the size is right in shade a
 // little above it, and with sand a little below. In the thickest sand the two are
 // too far from the patch to say anything.
 if(!fine(picked)&&other.before&&!(other.signs?.fringe>filmLimits.thickest)){
  const kept=pickReading(usual,other.before,shade);
  if(fine(kept))return {...between(kept,other),shade:{...kept.shade,kept:other.film,estimate:widest(filmLimits.middle,covered(other))}}
 }
 // With only a little of it taken off, half of that was sand of the patch.
 if(picked.good&&estimate&&other.before&&other.film<=filmLimits.half){
  const whole=pickReading(usual,other.before,shade);
  if(fine(whole))return {...between(whole,picked),shade:{...picked.shade,estimate}}
 }
 // The network's outline runs smoothly all round, but in one or two directions it
 // is not sure where the sand ends, as with thin sand between many stones. The size
 // then is an estimate. With film taken off that way it is the one from before.
 if(!fine(picked)&&!usual.glare){
  const soft=[other.before,other].find(r=>r?.soft&&!r.smooth);
  if(soft)return {...soft,good:true,weak:[],shade:{...picked.shade,learnt:+soft.base.toFixed(1),spread:+soft.spread.toFixed(3),soft:true,estimate:widest(filmLimits.unsure,covered(soft))}}
 }
 const hazy=!fine(picked)&&!usual.glare&&hazed();if(hazy)return hazy;
 return estimate?{...picked,shade:{...picked.shade,estimate}}:picked
}
function pickReading(usual,other,shade){
 // Smooth ground beside the usual edge is mostly sand in thin shade. Beside the
 // network's edge something lies there, and then neither counts.
 const fine=r=>r.good&&!r.weak.length&&!r.smooth,a=fine(usual),b=fine(other),why=r=>r.smooth?'smooth':r.good?r.weak.length?'edge':'ok':r.cut?'cut':r.small?'small':r.glare?'bright':'shape';
 // Both readings are kept with the test, to explain a size later.
 const both={noticed:shade,usual:a?+usual.base.toFixed(1):why(usual),learnt:b?+other.base.toFixed(1):why(other),...(b&&!a?{spread:+other.spread.toFixed(3)}:{}),...(usual.strip?{strip:usual.strip}:{}),...(a&&b?{gap:+(other.base/usual.base-1).toFixed(4)}:{})};
 if(other.film)both.film=other.film;
 if(other.signs)both.signs=other.signs;
 // An even haze of sand is smooth and hides the edge from the usual reading. Once
 // plenty of it is taken off and an even patch is left, that patch counts. In shade
 // it takes more, as a shadow can look like a little of it.
 const haze=other.film>(shade?filmLimits.much:filmLimits.seen)&&other.signs?.strong>(shade?filmLimits.clear:filmLimits.firm)&&other.good&&!other.weak.length&&other.smooth!==2&&other.spread<=filmLimits.round;
 if(other.smooth&&!haze)return {...usual,good:false,shade:both};
 // Only the network's edge has the film taken off. Otherwise the usual reading has
 // to have found a patch too: without it a pattern of shade can pass for a film.
 if(other.film)return a&&b||haze?{...other,shade:both}:{...usual,good:false,shade:both};
 if(a&&b){
  const gap=Math.abs(both.gap);
  // Over a film the usual reading goes too far out. A hint of sand is enough here,
  // as this only picks between two readings that are close.
  if(!shade&&(sandHint(other.signs)>filmLimits.hint||sandRange(0,other.signs))&&both.gap<0&&gap<=shadeMost)return {...other,shade:both};
  // The network takes a rim of sand along a shadow's edge for road, and
  // shadeStrip can go a little too far there, so the middle counts.
  if(usual.strip&&both.gap<0&&gap<=.04)return {...between(other,usual),shade:both};
  // Without any shade noticed only thin shade can mislead the usual one, and that
  // makes it small. On stones much bigger than it learnt from the network itself
  // reads up to 3% small. Further apart it is a film of sand blown over the road.
  if(!shade&&both.gap<-.01&&gap<=.0265)return {...usual,shade:both};
  if(!shade&&gap>shadeGap)return {...usual,good:false,shade:both};
  return gap>shadeMost?{...usual,good:false,shade:both}:{...(gap>shadeGap?other:between(other,usual)),shade:both}
 }
 const near=Math.abs(other.base/usual.base-1);
 // Two readings of the same size over smooth ground: both follow what lies there.
 if(usual.smooth&&(!b||near<.01))return {...usual,good:false,shade:both};
 // The usual reading alone does not count in shade, unless the network sees the
 // same patch and only misses part of its edge.
 if(a&&shade&&!(other.good&&near<shadeGap))return {...usual,good:false,shade:both};
 // Sand with a bite out of it is more likely covered by something than ragged,
 // so the network alone does not overrule a refusal there, nor where the road
 // itself is burnt out to white.
 return {...(b&&!usual.glare&&(other.spread<=.046||other.free)?other:usual),shade:both}
}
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
 const sun=hidden?{red:new Float32Array(N*N),blue:new Float32Array(N*N),gray:new Float32Array(N*N).fill(NaN)}:null;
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
  if(sun){sun.red[i]=light(taken[4*k]);sun.blue[i]=light(taken[4*k+2]);sun.gray[i]=(sun.red[i]+2*light(taken[4*k+1])+sun.blue[i])/4}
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
 let first=measureSand(rect,N,inner,band,dim,255,false,wideBand,false,sun),white=255,share=0;
 if(burnt&&first.base>0){
  // Share of the sunlit sand that is plain white. The half-way point between
  // road and sand then lies higher than the photo shows, and an edge set
  // without that reads up to 3% wide.
  share=plainWhite(first.center,inner+16,.9*first.base);white=sandLevel(share);
  if(white>255)first=measureSand(rect,N,inner,band,dim,white,false,wideBand,false,sun)
 }
 const result=dim&&first.outline&&evenShade(rect,before,dim,N,first.outline,inner)?measureSand(rect,N,inner,band,dim,white,true,wideBand,false,sun):first;
 if(sun&&result.outline)result.smooth=smoothBeside(result.outline,sun,N,dim);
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
 const finish=result=>{
  if(result.base<75||result.base>N/2-23)result.good=result.soft=false;
  result.axes.flat().forEach((p,i)=>{
   if(Math.min(...p,N-p[0],N-p[1])<18&&!result.weak.includes(i)){result.weak.push(i);result.soft=false}
  });
  // A calibration mask can never supply evidence for an edge. Require
  // a clear 10 mm inspection zone beyond the analysed sand contour.
  if(frame.compact){
   result.axes.flat().forEach((point,i)=>{
    if(frame.points.some(t=>dist(t,fromPixel(point))/frame.pixelsPerMM<66)&&!result.weak.includes(i)){result.weak.push(i);result.soft=false}
   });
   const o=fromPixel(result.center);
   if(dist(o,frame.origin)/frame.pixelsPerMM>20||frame.points.some(pt=>dist(pt,o)/frame.pixelsPerMM<result.base/2+63))result.good=result.soft=false;
  }
  // The spreader must stand well inside the sand, near the middle of the patch.
  if(hidden&&(dist(result.center,[N/2,N/2])>60/Math.min(1,u)||result.axes.flat().some(p=>dist(p,[N/2,N/2])<inner+16)))result.good=result.soft=false;
  // Independent consistency check for a roughly elliptical footprint.
  // Opposite sums of squared inverse diameters must approximately agree.
  const inverse=result.axes.map(pair=>1/dist(...pair)**2);
  const a=inverse[0]+inverse[2],b=inverse[1]+inverse[3];
  // Diameters taken over the whole way round are smoother, so they have to agree
  // more closely than four narrow ones.
  if(!Number.isFinite(a+b)||!result.free&&2*Math.abs(a-b)/(a+b)>(hidden?.08:.09))result.good=result.soft=false;
  result.axes=result.axes.map(axis=>axis.map(fromPixel));
  result.across=Math.round(result.base*u);if(result.ring)result.ring=result.ring.map(v=>+(v*u).toFixed(1));
  return {...result,frame}
 };
 const usual=finish(result);
 const alone=()=>usual.smooth?{...usual,good:false}:usual;
 if(!hidden||u!==1||typeof sandNet==='undefined'||!sandNet.weights)return alone();
 // The network finds the sand in the photo as it was taken, shade and all.
 // shadeChoice says which of the two readings counts.
 const look=learnt(rect,N,([x,y])=>{const [px,py]=fromPixel([x,y]);return px<0||py<0||px>=w-1||py>=h-1?-1:4*(Math.round(py)*w+Math.round(px))},taken,([x,y])=>hidden(...fromPixel([x,y])),inner,u);
 if(!look)return alone();
 const cover=look.flat;let other=measureSand(cover,N,inner,null,null,255,false,40);
 // The usual reading goes further out over a film, so a thin one counts sooner then.
 const drift=usual.good&&!usual.weak.length&&other.good?+(other.base*learntTrim/usual.base-1).toFixed(4):null;
 const settle=o=>{
  if(o.outline){
   o.smooth=clothOver(o.outline,rect,N,dim,look.flat)?2:smoothBeside(o.outline,sun,N,dim);
   // Paper or a bag ends clean. Where the sand ends ragged all round, smooth ground
   // beside it only leaves a doubt.
   if(o.smooth&&o.outline.free){o.smooth=0;o.outline.doubt=o.veiled=true}
   if(o.uneven&&o.outline.free&&!o.smooth){o.good=o.free=true;o.weak=[]}
  }
  o.doubt=o.outline?.doubt;o.full=o.outline?.most;o.strange=o.outline?.strange;o.bare=o.outline?.bare;o.ragged=!o.cut&&o.outline?.ragged;delete o.outline;o.burnt=usual.burnt;
  const [ox,oy]=o.center,near=v=>+(v*learntTrim).toFixed(1);
  o.axes=o.axes.map(pair=>pair.map(p=>[ox+(p[0]-ox)*learntTrim,oy+(p[1]-oy)*learntTrim]));
  o.base*=learntTrim;if(o.ring)o.ring=o.ring.map(near);
  return finish(o)
 };
 if(look.film&&other.outline){
  // A clean edge has no film on it, whatever the network makes of it. Where only a
  // little would come off it has to be plain to see.
  const fringe=sandFringe(rect,other.outline,N),bare=underFilm(other.outline,look,N,rect);
  const least=fringe!==null&&fringe<filmLimits.edge?1:drift!==null&&drift<filmLimits.apart&&bare.strong>filmLimits.firm?filmLimits.little:filmLimits.least;
  // As it is without that, before the sweep changes the ground it is checked on.
  const before=bare.found.some(Boolean)?settle({...other,weak:[...other.weak]}):null;
  const rim=sandRim(rect,other.outline,N);
  // Sand pushed far out between the stones ends in long feathers: streaks that run
  // outwards. Blown sand has no direction. Feathers belong to the patch and stay on.
  const streaks=fringe>filmLimits.long?sandStreaks(rect,other.outline,N):0;
  if(streaks>filmLimits.streaks){
   other.signs={drift,fringe,...rim,share:0,strong:bare.strong,streaks};
   return shadeChoice(usual,settle(other),!!dim)
  }
  const {share,...seen}=sweepFilm([cover,rect],other.outline,look,N,least,bare);
  const signs={drift,fringe,...rim,share,...seen};
  if(share)other={...measureSand(cover,N,inner,null,null,255,false,40),film:share,before:{...before,signs}};
  other.signs=signs
 }
 return shadeChoice(usual,settle(other),!!dim)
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
// Sand blown over the edge leaves an estimate: how small and how large the patch
// may be, in whole mm, and the depths that go with it. Null for a plain reading.
function sandEstimate(s){
 const v=values(s);if(v.hand||!v.depth||!s.burst)return null;
 const range=sandRanges(s.burst.rows);if(!range)return null;
 const [under,over]=range;
 const least=Math.floor(v.mean*(1-under)),most=Math.ceil(v.mean*(1+over)),deep=d=>4000*s.vol/(Math.PI*d*d);
 return {least,most,shallow:deep(most),deep:deep(least)}
}
// The depth in words, never as if it were certain when it is an estimate.
function depthText(s){
 const v=values(s);return v.depth?(sandEstimate(s)?'about ':'')+format(v.depth,2)+' mm':''
}
// How an estimate is told, on every screen and page that shows its size.
function sandWords(s){
 const e=sandEstimate(s);
 const why=s.burst?.rows?.some(r=>r.shade?.doubt)?'the edge has a deep dent, or something lies over it':'blown sand may hide the edge';
 return e?'An estimate: '+why+'. The patch is between '+e.least+' and '+e.most+' mm across, so '+format(e.shallow,2)+' to '+format(e.deep,2)+' mm deep.':''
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
