'use strict';
// Photo scale from the spreader left standing in the middle of the patch.
//
// The dark base is a circle of known size on pale sand, so its outline gives
// millimetres per pixel. Three things are corrected, because each one alone
// can put a diameter out by 1 to 2%:
//  1. Height. The outline seen from above is the top of the metal disc, which
//     sits above the sand by the thickness of the base, so it looks bigger
//     than a circle drawn on the sand would.
//  2. Tilt. The top of the tube stands a known height above the disc. Where it
//     appears against the base shows the angle the phone looks down at. The
//     outline of the base cannot show this: seen at an angle it gets shorter,
//     but its side wall comes into view and makes it longer again.
//  3. Light. Edges are placed half-way between dark and bright in linear
//     light. In the stored photo values, blur moves a half-way edge towards
//     the dark side, which makes the base read small and the sand read big.
const spreaderDefaults={pad:75.1,disc:75.1,base:8.4,height:74,tube:34.2};
const spreaderLimits={hazy:[.2,.02,.05],discSeen:.47,view:10,aim:6,rms:.16,half:.09,loose:.12,rim:.9,refit:.12,firm:[.35,.25],metal:225,support:.45,gap:130,minRadius:45,hole:.86,sandyLeast:.92,sandyMost:1.12,ringSeen:.41,faintest:.38,near:.03,faint:.06,usual:.07,stated:[.9,1.13],unstated:[.88,1.25],slight:.025,sand:.006,sandAtMost:.022,sandLearnt:[.015,.018],tubeLow:.962,rough:.07,clear:.47,tubeSeen:.28,lens:.601};
const LINEAR=(()=>{const t=new Float32Array(256);for(let i=0;i<256;i++)t[i]=255*Math.pow(i/255,2.2);return t})();
function linearGray(data,w,h){
 const g=new Float32Array(w*h);
 for(let i=0;i<g.length;i++)g[i]=(LINEAR[data[4*i]]+2*LINEAR[data[4*i+1]]+LINEAR[data[4*i+2]])/4;
 return g
}
// Hard shadow from the phone, the person or a post. Sunlight is yellow-white
// and shade is lit by the blue sky, so shaded ground is bluer whatever it is
// made of, while shaded sand is about as bright as sunlit road. The shaded
// part is found by its colour and brought to the brightness it would have in
// the sun, using ground of the same kind either side of the shadow's edge.
// Returns null when the light is even, so those photos are read untouched.
const shadeLimits={apart:.5,share:.015,gain:1.6,pairs:40};
function relight(data,w,h){
 const q=Math.max(1,Math.round(Math.min(w,h)/420)),W=Math.floor(w/q),H=Math.floor(h/q),n=W*H;
 const red=new Float32Array(n),blue=new Float32Array(n),gray=new Float32Array(n),burnt=new Uint8Array(n);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  let r=0,g=0,b=0;
  for(let j=0;j<q;j++)for(let i=0;i<q;i++){const k=4*((y*q+j)*w+x*q+i);if(Math.max(data[k],data[k+1],data[k+2])>=250)burnt[y*W+x]=1;r+=LINEAR[data[k]];g+=LINEAR[data[k+1]];b+=LINEAR[data[k+2]]}
  const m=q*q;red[y*W+x]=r/m;blue[y*W+x]=b/m;gray[y*W+x]=(r+2*g+b)/(4*m)
 }
 // Colour of the light over a small area, so that pixels crushed to black,
 // which have no colour left, do not count. Black areas take it from wider.
 // Ground the camera has burnt out to white has lost its colour too: white looks
 // warm beside sand that kept its blue, and the rest of an evenly lit patch was
 // taken for shade. Its colour is left out, and it counts as sunlit.
 const kept=new Float32Array(n);let lost=0;for(let i=0;i<n;i++)if(burnt[i]){red[i]=blue[i]=0;lost++}else kept[i]=1;
 const near=lost?blur(kept,W,H,3):null,wide=lost?blur(kept,W,H,12):null;
 const warm=blur(red,W,H,3),cool=blur(blue,W,H,3),warmWide=blur(red,W,H,12),coolWide=blur(blue,W,H,12),c=new Float32Array(n);
 for(let i=0;i<n;i++)c[i]=warm[i]+cool[i]>2?Math.log((cool[i]+.25)/(warm[i]+.25)):Math.log((coolWide[i]+.05)/(warmWide[i]+.05));
 if(lost)for(let i=0;i<n;i++){
  const a=near[i]>.15?[cool[i],warm[i],near[i],.25]:[coolWide[i],warmWide[i],wide[i],.05];
  if(burnt[i]||!(a[2]>.02))c[i]=NaN;else if(a[0]+a[1]>2*a[2]||a[3]===.05)c[i]=Math.log((a[0]/a[2]+a[3])/(a[1]/a[2]+a[3]))
 }
 // Two groups by colour.
 const bins=new Float32Array(120),bin=v=>clamp(Math.round((v+1)*40),0,119);
 let seen=0;for(let i=0;i<n;i++)if(c[i]===c[i]){bins[bin(c[i])]++;seen++}
 let total=0;for(let i=0;i<120;i++)total+=i*bins[i];
 let best=0,cut=0,low=0,sum=0,m0=0,m1=0;
 for(let i=0;i<119;i++){
  low+=bins[i];sum+=i*bins[i];if(!low||low===seen)continue;
  const a=sum/low,b=(total-sum)/(seen-low),v=low*(seen-low)*(a-b)*(a-b);
  if(v>best){best=v;cut=i;m0=a/40-1;m1=b/40-1}
 }
 let shaded=0;for(let i=cut+1;i<120;i++)shaded+=bins[i];
 if(m1-m0<shadeLimits.apart||shaded<n*shadeLimits.share||shaded>n*(1-shadeLimits.share))return null;
 if(lost)for(let i=0;i<n;i++)if(c[i]!==c[i])c[i]=m0;
 const lo=m0+.3*(m1-m0),hi=m0+.7*(m1-m0),part=new Float32Array(n);
 for(let i=0;i<n;i++){const t=clamp((c[i]-lo)/(hi-lo),0,1);part[i]=t*t*(3-2*t)}
 // Beside burnt-out sand, specks and the blue-black base alone are no proof of
 // a shadow: it has to cover some ground in one piece.
 if(lost>n*.02){const whole=blur(part,W,H,12);let core=0;for(let i=0;i<n;i++)if(whole[i]>.95)core++;if(core<n*.04)return null}
 // The half-shadow along the shadow's edge. Colour turns blue only in its
 // darker part, so the band is taken wider than the colour change shows.
 const zone=new Uint8Array(n);
 for(let y=2;y<H-2;y++)for(let x=2;x<W-2;x++){
  const i=y*W+x;if(part[i]<.35||part[i]>.65)continue;
  const s=hypot(part[i+2]-part[i-2],part[i+2*W]-part[i-2*W])/4;if(s<.01)continue;
  const r=Math.round(clamp(2.5/s,3,16));
  for(let j=Math.max(0,y-r);j<=Math.min(H-1,y+r);j++)for(let k=Math.max(0,x-r);k<=Math.min(W-1,x+r);k++)if((j-y)*(j-y)+(k-x)*(k-x)<=r*r)zone[j*W+k]=1
 }
 // The same ground just inside and just outside that band.
 const g=blur(gray,W,H,1),pairs=[],inside=(x,y)=>x>=1&&y>=1&&x<W-1&&y<H-1,cell=(x,y)=>Math.round(y)*W+Math.round(x);
 for(let y=3;y<H-3;y+=2)for(let x=3;x<W-3;x+=2){
  const i=y*W+x;if(part[i]<.3||part[i]>.7)continue;
  const gx=part[i+2]-part[i-2],gy=part[i+2*W]-part[i-2*W],s=hypot(gx,gy);if(s<.05)continue;
  const ux=gx/s,uy=gy/s;let a=1,b=1;
  while(a<26&&inside(x+ux*a,y+uy*a)&&zone[cell(x+ux*a,y+uy*a)])a++;
  while(b<26&&inside(x-ux*b,y-uy*b)&&zone[cell(x-ux*b,y-uy*b)])b++;
  a++;b++;
  if(a>26||b>26||!inside(x+ux*a,y+uy*a)||!inside(x-ux*b,y-uy*b))continue;
  if(part[cell(x+ux*a,y+uy*a)]<.97||part[cell(x-ux*b,y-uy*b)]>.03)continue;
  pairs.push([g[cell(x+ux*a,y+uy*a)],g[cell(x-ux*b,y-uy*b)]])
 }
 if(pairs.length<shadeLimits.pairs)return null;
 // Dark ground (road) from the pairs. Pale ground (sand) from the palest
 // hundredth of each side, when the shade holds something that much paler
 // than its road, as the sun does. The line through the two maps shade to
 // sun. With one kind of ground only, a plain gain.
 const dark=pairs.map(p=>p[0]).sort((a,b)=>a-b),split=Math.sqrt((dark[Math.floor(dark.length*.1)]+.5)*(dark[Math.floor(dark.length*.9)]+.5));
 const A=pairs.filter(p=>p[0]<split),B=pairs.filter(p=>p[0]>=split);
 let gain,lift=0,ratio=0;
 // Sunlit sand burnt out to white was brighter than the photo can show. Its
 // level is then taken from the shaded sand, which sky light keeps at about a
 // fifth of the sun (4.8 times on the real patches).
 const bright=(b1,b0)=>lost>n*.02&&b1>240?Math.max(b1,Math.min(4.5*b0,900)):b1;
 const one=med(pairs.map(p=>p[1]/(p[0]+.5))),inShade=[],inSun=[];
 for(let i=0;i<n;i+=3)if(zone[i])continue;else if(part[i]>.97)inShade.push(g[i]);else if(part[i]<.03)inSun.push(g[i]);
 const top=v=>{v.sort((a,b)=>a-b);return v[Math.floor(v.length*.99)]};
 if(A.length>pairs.length*.12&&inShade.length>300&&inSun.length>300){
  const a0=med(A.map(p=>p[0])),a1=med(A.map(p=>p[1])),b0=top(inShade),b1=bright(top(inSun),b0);
  if(b0>2.5*a0+2&&b1>1.5*a1&&b1>shadeLimits.gain*b0&&b1<25*b0&&(b0+.5)/(a0+.5)>.7*b1/(a1+.5)){gain=(b1-a1)/(b0-a0);lift=a1-gain*a0;ratio=b1/b0}
 }
 if(gain===undefined&&A.length>pairs.length*.12&&B.length>pairs.length*.12){
  const a0=med(A.map(p=>p[0])),a1=med(A.map(p=>p[1])),b0=med(B.map(p=>p[0])),b1=bright(med(B.map(p=>p[1])),b0);
  if(b0>2.5*a0+2&&b1>1.5*a1){gain=(b1-a1)/(b0-a0);lift=a1-gain*a0;ratio=b1/b0}
 }
 if(gain===undefined)gain=ratio=one;
 if(!(gain>shadeLimits.gain)||!(ratio>shadeLimits.gain))return null;
 // How much of the full correction each place needs. Outside the band it is
 // all or nothing. Inside it, the colour says what share of the sun still
 // reaches the ground: sky light is `sky` of full light, less in red than in
 // blue by the colour difference found above.
 const sky=1/ratio,tint=Math.exp(m1-m0),skyRed=4*sky/((1+Math.sqrt(tint))**2),skyBlue=skyRed*tint,need=new Float32Array(n);
 for(let i=0;i<n;i++){
  if(!zone[i]){need[i]=part[i]>.5?1:0;continue}
  const k=Math.exp(c[i]-m0),sun=k<=1?1:k>=tint?0:clamp((skyBlue-k*skyRed)/(k*(1-skyRed)-(1-skyBlue)),0,1);
  need[i]=(1/(sky+(1-sky)*sun)-1)/(ratio-1)
 }
 const out=new Uint8ClampedArray(data),back=v=>255*Math.pow(clamp(v,0,255)/255,1/2.2);
 for(let y=0;y<h;y++){
  const fy=clamp((y+.5)/q-.5,0,H-1.001),y0=Math.floor(fy),v=fy-y0;
  for(let x=0;x<w;x++){
   const fx=clamp((x+.5)/q-.5,0,W-1.001),x0=Math.floor(fx),u=fx-x0,i=y0*W+x0;
   const t=(need[i]*(1-u)+need[i+1]*u)*(1-v)+(need[i+W]*(1-u)+need[i+W+1]*u)*v;
   if(t<.02)continue;
   const k=4*(y*w+x),was=(LINEAR[data[k]]+2*LINEAR[data[k+1]]+LINEAR[data[k+2]])/4;
   out[k]=out[k+1]=out[k+2]=back(was+t*(gain*was+lift-was))
  }
 }
 // `shadeAt` gives how far a point of the photo was in shade, 0 to 1.
 const shadeAt=(x,y)=>need[clamp(Math.floor(y/q),0,H-1)*W+clamp(Math.floor(x/q),0,W-1)];
 return {data:out,gain,lift,share:shaded/n,pairs:pairs.length,shadeAt,burnt:lost>n*.02}
}
// Rough position: vote for centres of circles that are dark inside.
function spreaderCandidates(lin,w,h){
 const q=Math.max(1,Math.round(Math.min(w,h)/360)),W=Math.floor(w/q),H=Math.floor(h/q),small=new Float32Array(W*H);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  let s=0;for(let j=0;j<q;j++)for(let i=0;i<q;i++)s+=lin[(y*q+j)*w+x*q+i];
  small[y*W+x]=Math.sqrt(s/(q*q)/255)*255
 }
 const g=q>1?blur(small,W,H,1):small,short=Math.min(W,H),low=Math.max(4,Math.round(short*.035)),high=Math.round(short*.17);
 const votes=new Float32Array(W*H),edges=[],m=Math.round(short*.06);
 for(let y=m;y<H-m;y++)for(let x=m;x<W-m;x++){
  const i=y*W+x,gx=g[i+1]-g[i-1],gy=g[i+W]-g[i-W],s=hypot(gx,gy);
  if(s<14||s<.16*(g[i]+20))continue;
  const ux=gx/s,uy=gy/s,k=Math.min(1,s/60);edges.push([x,y,ux,uy,k]);
  for(let r=low;r<=high;r++){
   const cx=Math.round(x-ux*r),cy=Math.round(y-uy*r);
   if(cx>0&&cy>0&&cx<W&&cy<H)votes[cy*W+cx]+=k/r
  }
 }
 const smooth=blur(votes,W,H,1),picks=[];
 for(let n=0;n<5;n++){
  let best=0,at=0;for(let i=0;i<smooth.length;i++)if(smooth[i]>best){best=smooth[i];at=i}
  if(!best)break;
  const cx=at%W,cy=at/W|0,ring=new Float32Array(high+3);
  for(const [x,y,ux,uy,k] of edges){
   const dx=x-cx,dy=y-cy,r=hypot(dx,dy);
   if(r>=low&&r<=high&&(dx*ux+dy*uy)/r>.9)ring[Math.round(r)]+=k/r
  }
  const sum=Array.from(ring,(v,i)=>v+(ring[i-1]||0)+(ring[i+1]||0)),top=Math.max(...sum);
  // The base is the outer ring. The tube makes smaller rings inside it.
  for(let r=high;r>low;r--)if(sum[r]>top*.4&&sum[r]>=sum[r-1]&&sum[r]>=(sum[r+1]||0)){picks.push([(cx+.5)*q,(cy+.5)*q,r*q,best]);if(picks.length%2===0)break}
  for(let y=Math.max(0,cy-5);y<=Math.min(H-1,cy+5);y++)for(let x=Math.max(0,cx-5);x<=Math.min(W-1,cx+5);x++)smooth[y*W+x]=0
 }
 return picks
}
function sampler(g,w,h){
 return (x,y)=>{
  const i=Math.floor(x),j=Math.floor(y);if(i<0||j<0||i>=w-1||j>=h-1)return NaN;
  const u=x-i,v=y-j,k=j*w+i;
  return (g[k]*(1-u)+g[k+1]*u)*(1-v)+(g[k+w]*(1-u)+g[k+w+1]*u)*v
 }
}
// Every dark-to-bright step along rays out from the centre, placed at its
// half-way level. A ray can hold several: the base, a shadow, the sand edge.
function outlineSteps(at,cx,cy,r0,rays){
 const out=[],from=r0*.55,to=r0*1.6,n=Math.round((to-from)*2),p=new Float32Array(n);
 // The least step that counts is set for a photo in good light. In a dim
 // one it comes down with the brightness of the ground around the base.
 const around=[];
 for(let j=0;j<rays;j+=4){const t=j*2*Math.PI/rays;for(let k=1.15;k<1.55;k+=.05){const v=at(cx+Math.cos(t)*r0*k,cy+Math.sin(t)*r0*k);if(v===v)around.push(v)}}
 around.sort((a,b)=>a-b);
 const least=around.length?clamp(6*around[Math.floor(around.length*.9)]/120,.8,6):6;
 for(let j=0;j<rays;j++){
  const t=j*2*Math.PI/rays,ux=Math.cos(t),uy=Math.sin(t);let bad=false;
  for(let k=0;k<n;k++){
   const r=from+k/2,x=cx+ux*r,y=cy+uy*r,v=(at(x,y)+at(x-uy,y+ux)+at(x+uy,y-ux))/3;
   if(v!==v){bad=true;break}p[k]=v
  }
  if(bad)continue;
  for(let k=n-2,next=p[n-1];k>0;k--){const here=p[k];p[k]=(p[k-1]+here+next)/3;next=here}
  const found=[];
  for(let k=16;k<n-16;k++){
   const d=p[k+3]-p[k-3];
   if(d<=0||d<p[k+2]-p[k-4]||d<p[k+4]-p[k-2])continue;
   // Levels either side are read where this step flattens out, not at a
   // fixed distance, so a shadow edge just beyond does not shift it.
   const flat=.3*(p[k+1]-p[k-1]);let a=k-2,b=k+2;
   while(a>k-14&&p[a+1]-p[a-1]>flat)a--;
   while(b<k+14&&p[b+1]-p[b-1]>flat)b++;
   const lo=(p[a]+p[a-1])/2,hi=(p[b]+p[b+1])/2;
   if(hi-lo<least||hi-lo<.25*(hi+lo))continue;
   const mid=(lo+hi)/2;let best=null;
   for(let i=k-7;i<k+7;i++)if(p[i]<mid&&p[i+1]>=mid){const s=i+(mid-p[i])/(p[i+1]-p[i]);if(best===null||Math.abs(s-k)<Math.abs(best-k))best=s}
   if(best===null)continue;
   const r=from+best/2;
   if(found.length&&r-found[found.length-1][2]<2)continue;
   found.push([cx+ux*r,cy+uy*r,r,j,hi/(lo+1)])
  }
  // A second step close outside is usually the edge of the base's shadow.
  found.forEach((f,i)=>{f[5]=i+1<found.length&&found[i+1][2]-f[2]<r0*.4;if(i<4)out.push(f)})
 }
 return out
}
// Ellipse through points as P x² + 2Q xy + R y² = 1 about its own centre.
function fitEllipse(points,cx,cy,r){
 const M=Array.from({length:5},()=>Array(6).fill(0));
 for(const [px,py] of points){
  const x=(px-cx)/r,y=(py-cy)/r,row=[x*x-y*y,2*x*y,x,y,1,x*x+y*y];
  for(let i=0;i<5;i++)for(let j=0;j<6;j++)M[i][j]+=row[i]*row[j]
 }
 const v=solve(M);if(!v)return null;
 const [a,b,c,d,e]=v,P=1-a,Q=-b,R=1+a,det=P*R-Q*Q;if(!(det>0))return null;
 const ox=(c/2*R-d/2*Q)/det,oy=(d/2*P-c/2*Q)/det,k=e+P*ox*ox+2*Q*ox*oy+R*oy*oy;if(!(k>0))return null;
 const m=(P+R)/2,s=hypot((P-R)/2,Q);
 return {cx:cx+ox*r,cy:cy+oy*r,P:P/k/(r*r),Q:Q/k/(r*r),R:R/k/(r*r),major:r*Math.sqrt(k/(m-s)),minor:r*Math.sqrt(k/(m+s))}
}
const ellipseOff=(e,x,y)=>{const dx=x-e.cx,dy=y-e.cy;return Math.sqrt(e.P*dx*dx+2*e.Q*dx*dy+e.R*dy*dy)-1};
function roughOutline(all,cx,cy,r0,rays){
 // Steps with nothing close outside them first. In deep shade the specks in
 // the sand show as steps too, so if those give no ring, try every step.
 const clear=all.filter(s=>!s[5]),a=clear.length>rays*.4?ringOf(clear,cx,cy,r0,rays):null;
 if(a&&a.rays>=rays*.6)return a;
 const b=ringOf(all,cx,cy,r0,rays);
 return a&&(!b||a.rays>=b.rays)?a:b
}
function ringOf(steps,cx,cy,r0,rays){
 // Start from the ring most rays agree on, so a shadow cannot pull the fit.
 let best=0,mode=r0;
 for(let r=r0*.7;r<=r0*1.4;r+=r0*.01){const c=steps.filter(s=>Math.abs(s[2]-r)<r0*.05).length;if(c>best){best=c;mode=r}}
 let use=steps.filter(s=>Math.abs(s[2]-mode)<r0*.07),e=null;
 for(let i=0;i<7;i++){
  if(use.length<rays*.3)return null;
  const f=fitEllipse(use,cx,cy,mode);if(!f||!(f.major<r0*1.7&&f.minor>r0*.5))return null;
  e=f;const tol=Math.max(.012,.06/(1+i));
  use=steps.filter(s=>Math.abs(ellipseOff(e,s[0],s[1]))<tol)
 }
 // How many directions hold a step on the ring.
 e.rays=new Set(use.map(s=>s[3])).size;
 return e
}
// The circle round a ring taken for the tube that has the most directions
// brighter outside than inside, as [x,y,radius]: where to look for the base.
function roundBase(at,e){
 const n=48,step=e.major*.05,d=Math.max(2,e.major*.04),dirs=Array.from({length:n},(_,j)=>[Math.cos(j*2*Math.PI/n),Math.sin(j*2*Math.PI/n)]);
 let best=null,most=0;
 for(let r=e.major*1.4;r<=e.major*2.4;r+=step)for(let oy=-.5*e.major;oy<=.5*e.major;oy+=step)for(let ox=-.5*e.major;ox<=.5*e.major;ox+=step){
  const x=e.cx+ox,y=e.cy+oy;let sum=0;
  for(const [ux,uy] of dirs){const a=at(x+ux*(r-d),y+uy*(r-d)),b=at(x+ux*(r+d),y+uy*(r+d));if(b>a)sum+=Math.min(1,(b-a)/(b+a)*4)}
  if(sum>most){most=sum;best=[x,y,r]}
 }
 return most>n*.5?best:null
}
// Top of the tube: its outer edge and the edge of its hole are circles about
// one centre, so both vote for the same point whatever their brightness.
// `even` brings each part of the spreader up by itself, for a shadow's edge
// running across it: the shaded half of the ring is far too faint otherwise.
// `size` is the radius the tube's outer edge should have for a phone at this
// height, as a share of the base's; other rings, inside the tube or on the
// base, are not looked at.
function tubeTop(lin,w,h,e,need=22,even=false,size=0){
 const R=e.major,half=Math.ceil(R*1.28),x0=Math.round(e.cx)-half,y0=Math.round(e.cy)-half,N=2*half+1;
 if(x0<2||y0<2||x0+N>w-2||y0+N>h-2)return null;
 const g=new Float32Array(N*N);
 for(let y=0;y<N;y++)for(let x=0;x<N;x++)g[y*N+x]=Math.sqrt(lin[(y0+y)*w+x0+x]/255)*255;
 // In shade the metal is dim: bring the brightest of the spreader's top up
 // to what it shows in the open, so the same tests apply.
 const tops=[];for(let y=0;y<N;y+=2)for(let x=0;x<N;x+=2)if(hypot(x-half,y-half)<R*.8)tops.push(g[y*N+x]);
 const ranked=Float32Array.from(tops).sort(),level=ranked[Math.floor(tops.length*.97)],lift=clamp(spreaderLimits.metal/(level+1),1,8);
 if(even){
  // The brightest metal in each cell, spread smoothly between the cells.
  const C=Math.max(6,Math.round(R*.2)),n=Math.ceil(N/C)+1,cells=new Float32Array(n*n);
  for(let v=0;v<n;v++)for(let u=0;u<n;u++){
   const seen=[];for(let y=Math.max(0,(v-1)*C);y<Math.min(N,(v+1)*C);y+=2)for(let x=Math.max(0,(u-1)*C);x<Math.min(N,(u+1)*C);x+=2)if(hypot(x-half,y-half)<R*.95)seen.push(g[y*N+x]);
   cells[v*n+u]=seen.length?Float32Array.from(seen).sort()[Math.floor(seen.length*.95)]:level
  }
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
   const u=x/C,v=y/C,a=Math.floor(u),b=Math.floor(v),p=u-a,q=v-b,k=b*n+a;
   const top=(cells[k]*(1-p)+cells[k+1]*p)*(1-q)+(cells[k+n]*(1-p)+cells[k+n+1]*p)*q;
   g[y*N+x]=Math.min(255,g[y*N+x]*clamp(spreaderLimits.metal/(top+1),1,12))
  }
 }else if(lift>1)for(let i=0;i<g.length;i++)g[i]*=lift;
 const s=blur(g,N,N,1),votes=new Float32Array(N*N),low=Math.round(R*(size?size*.78:.34)),high=Math.round(R*(size?size*1.08:.68)),edges=[];
 for(let y=2;y<N-2;y++)for(let x=2;x<N-2;x++){
  if(hypot(x-half,y-half)>R*1.26)continue;
  const i=y*N+x,gx=s[i+1]-s[i-1],gy=s[i+N]-s[i-N],m=hypot(gx,gy);
  if(m<5||m<.07*(s[i]+20))continue;
  const ux=gx/m,uy=gy/m,k=Math.min(1,m/30),dx=x-half,dy=y-half,d=hypot(dx,dy);
  // The base's own outline is not the tube.
  if(d>R*.88&&d<R*1.14&&Math.abs(dx*ux+dy*uy)>d*.9)continue;
  edges.push([x,y,ux,uy,k]);
  if(R>90&&x+y&1)continue;
  for(let r=low;r<=high;r++)for(const sign of [-1,1]){
   const cx=Math.round(x+sign*ux*r),cy=Math.round(y+sign*uy*r);
   if(cx>=0&&cy>=0&&cx<N&&cy<N)votes[cy*N+cx]+=k/r
  }
 }
 const v=blur(votes,N,N,2);let best=0,at=0;
 for(let i=0;i<v.length;i++)if(v[i]>best&&hypot(i%N-half,(i/N|0)-half)<R*.8){best=v[i];at=i}
 if(!best)return null;
 let cx=at%N,cy=at/N|0;
 // Radius of the strongest ring about that centre, then its centre by fit.
 const ring=new Float32Array(high+3);
 for(const [x,y,ux,uy,k] of edges){const dx=x-cx,dy=y-cy,r=hypot(dx,dy);if(r>=low&&r<=high&&Math.abs(dx*ux+dy*uy)/r>.92)ring[Math.round(r)]+=k/r}
 let top=0,r1=0;for(let r=low;r<=high;r++){const t=ring[r-1]+ring[r]+ring[r+1];if(t>top){top=t;r1=r}}
 const near=edges.filter(([x,y,ux,uy])=>{const dx=x-cx,dy=y-cy,r=hypot(dx,dy);return Math.abs(r-r1)<2.5&&Math.abs(dx*ux+dy*uy)/r>.92});
 const bins=new Set(near.map(([x,y])=>Math.floor((Math.atan2(y-cy,x-cx)+Math.PI)/(2*Math.PI)*36)%36));
 if(bins.size<need||near.length<40)return null;
 const f=fitEllipse(near,cx,cy,r1);
 if(f&&hypot(f.cx-cx,f.cy-cy)<4&&f.minor/f.major>.85){cx=f.cx;cy=f.cy}
 return {x:x0+cx,y:y0+cy,radius:r1,support:bins.size/36}
}
// Size of the tube's top ring against the size the base says it should have, 1
// when they agree. Sand on the rim of the base makes the base look small and
// the whole patch read big, but it cannot lie on the top of the tube. The outer
// edge and the hole are looked for together, in every direction, whatever is
// brighter. `R` is the radius to expect, in pixels. From high up the hole's edge
// can pass for the tube's. No lens makes the tube look smaller than `low`, so
// then the ring around it is taken, if it shows nearly as well.
function tubeSize(lin,w,h,rim,R,low=0){
 const at=sampler(lin,w,h),score=(x,y,r,n)=>{
  let sum=0;
  for(let j=0;j<n;j++){
   const t=j*2*Math.PI/n,ux=Math.cos(t),uy=Math.sin(t);
   const step=q=>{const v=d=>at(x+ux*(q+d*R/85),y+uy*(q+d*R/85)),a=v(-1.2)+v(-2.4),b=v(1.2)+v(2.4),s=(b-a)/(2+a+b);return s===s?s:0};
   sum+=Math.min(.35,Math.abs(step(r)))+Math.min(.35,Math.max(0,step(r*spreaderLimits.hole)))
  }
  return sum/n
 };
 const u=R/85,search=(least,most)=>{
 let best=[-1];
 for(let k=least;k<=most;k+=.01)for(let y=-6;y<=6;y+=2)for(let x=-6;x<=6;x+=2){const s=score(rim.x+x*u,rim.y+y*u,R*k,60);if(s>best[0])best=[s,k,x,y]}
 for(const [dk,d] of [[.004,1],[.0015,.5]]){
  const [,k,x,y]=best;best=[-1];
  for(let i=-3;i<=3;i++)for(let b=-2;b<=2;b++)for(let a=-2;a<=2;a++){const s=score(rim.x+(x+a*d)*u,rim.y+(y+b*d)*u,R*(k+i*dk),120);if(s>best[0])best=[s,k+i*dk,x+a*d,y+b*d]}
 }
  return best
 };
 const best=search(.86,1.2);
 if(best[1]<low){
  const ring=search(low,1.06),ratio=best[1]/ring[1];
  if(ring[0]>.8*best[0]&&ring[1]>low&&ratio>spreaderLimits.hole-.03&&ratio<spreaderLimits.hole+.06)return {size:ring[1],score:ring[0],hole:true}
 }
 // Seen faintly, something else can stand out more: then also the best at its right size.
 const near=best[0]<spreaderLimits.tubeSeen?search(.98,1.021):null;
 return {size:best[1],score:best[0],...(near?{near:{size:near[1],score:near[0]}}:{})}
}
// The size the tube has against the base for a view `v` times the one assumed.
const tubeAt=(v,D,height)=>v*(D-height)/(v*D-height);
// In sun the tube throws a dark band across the sand, pointing away from the
// sun. So do an arm or a phone in the way. Returns the bands, longest first.
function shadowBands(at,e){
 const n=72,level=[];
 for(let j=0;j<n;j++){
  const t=j*2*Math.PI/n,ux=Math.cos(t),uy=Math.sin(t),v=[];
  for(let k=1.16;k<=1.46;k+=.03){const x=at(e.cx+ux*e.major*k,e.cy+uy*e.major*k);if(x===x)v.push(x)}
  level.push(v.length>5?med(v):NaN)
 }
 const seen=level.filter(v=>v===v);if(seen.length<n*.8)return [];
 const usual=med(seen),dark=level.map(v=>v<usual*.45);
 // Every run of dark directions. A band is 15 to 90 degrees wide, and the
 // longest run has to be one, or the tube's own shadow is not known.
 const runs=[];
 for(let j=0;j<n;j++){if(!dark[j]||dark[(j+n-1)%n])continue;let len=0;while(len<n&&dark[(j+len)%n])len++;runs.push([len,(j+(len-1)/2)*2*Math.PI/n])}
 runs.sort((a,b)=>b[0]-a[0]);
 return runs.filter(r=>r[0]>=3&&r[0]<=18).map(r=>({side:r[1],longest:r===runs[0]}))
}
const shadowSide=(at,e)=>shadowBands(at,e).find(b=>b.longest)?.side??null;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],norm=a=>hypot(...a);
// The lens to go by on a phone whose own is learnt, when a clean base would mean
// `view` times that. A little less can be the lens. Well below it is sand on the
// rim that makes the base look small. Being 4% out in the lens moves the size by
// only 1%. `broken`: the outline of the base is broken up and says next to
// nothing about the lens.
function viewUsed(view,broken=false){
 if(broken)return 1+clamp(.15*(view-1),-.015,.015);
 return view>=.99?view:.99-(view>.95?(.99-view)*.2:0)
}
// Where the base is, `D` mm away for the lens expected, when the top of its tube
// looks `size` times what that distance gives. `view` is the lens a clean base
// would mean, `seen` the lens to go by and `small` how much of its true width the
// base shows.
function byTubeTop(D,size,height,broken){
 const low=height+D*(size-1),view=low>0?height*size/low:9,seen=viewUsed(view,broken),k=(height+seen*(D-height)/size)/D;
 return {view,seen,small:k/seen}
}
// Which way the base faces, from where the top of the tube is seen. The top
// sits `rise` mm from the disc centre P along the direction being solved for.
function facing(P,ray,rise){
 const dd=dot(ray,ray),dp=dot(ray,P),disc=dp*dp-dd*(dot(P,P)-rise*rise);
 if(disc<0)return null;
 const t=(dp-Math.sqrt(disc))/dd;
 return ray.map((v,i)=>(t*v-P[i])/rise)
}
function spreaderPose(steps,rim,e,w,h,dims,rays,shade=null,lens=null,tight=0){
 const f=spreaderLimits.lens*(dims.lens||1)*hypot(w,h),ox=w/2,oy=h/2;
 const rTop=(dims.disc||dims.pad)/2,rPad=dims.pad/2,base=dims.base,rise=dims.height;
 const rayOf=(x,y)=>[(x-ox)/f,(y-oy)/f,1],rimRay=rayOf(rim.x,rim.y);
 // Distance outside the nearest of: the top of the disc, the pad on the
 // sand and, when `q` holds a shift, the disc's shadow on the sand. In mm.
 const off=(q,n,x,y)=>{
  const d=rayOf(x,y),nd=dot(n,d),np=dot(n,q),t1=np/nd,t2=(np-base)/nd;
  const a=hypot(t1*d[0]-q[0],t1*d[1]-q[1],t1*d[2]-q[2])-rTop;
  const bx=t2*d[0]-q[0]+base*n[0],by=t2*d[1]-q[1]+base*n[1],bz=t2*d[2]-q[2]+base*n[2];
  const b=hypot(bx,by,bz)-rPad;
  if(q.length<5)return Math.min(a,b);
  // Shift along two fixed directions; only its part in the sand plane counts.
  const k=q[3]*n[0]+q[4]*n[1],sx=q[3]-k*n[0],sy=q[4]-k*n[1],sz=-k*n[2];
  return Math.min(a,b,hypot(bx-sx,by-sy,bz-sz)-rTop)
 };
 const z0=f*rTop/e.major;let P=[(e.cx-ox)/f*z0,(e.cy-oy)/f*z0,z0];
 if(lens)P.push(lens[0],lens[1]);
 const size=P.length;let n=facing(P,rimRay,rise);
 if(!n)return {issue:'tubeAngle'};
 if(shade!==null){
  // The base's own shadow lies on the same side as the tube's and can pass
  // for part of the base, so only the half facing the sun is used.
  steps=steps.filter(s=>Math.cos(s[3]*2*Math.PI/rays-shade)<.09)
 }
 const close=from=>from.filter(s=>Math.abs(ellipseOff(e,s[0],s[1]))<(shade!==null?.1:lens?.06:.03));
 let use=close(steps),rms=9;
 if(shade===null&&!lens){
  // Steps with nothing close outside them, unless too few of them lie on
  // the outline, as in deep shade where specks in the sand show as steps.
  const clear=steps.filter(s=>!s[5]),near=close(clear);
  if(clear.length>rays*.4&&near.length>=Math.max(rays*.3,use.length*.6)){steps=clear;use=near}
 }
 if(use.length<rays*.2)return {issue:'outline'};
 for(let round=0;round<4;round++){
  for(let it=0;it<8;it++){
   const res=use.map(s=>off(P,n,s[0],s[1])),J=[];
   for(let k=0;k<size;k++){
    const Q=P.slice();Q[k]+=.05;const m=facing(Q,rimRay,rise);if(!m)return {issue:'tubeAngle'};
    J.push(use.map((s,i)=>(off(Q,m,s[0],s[1])-res[i])/.05))
   }
   const A=J.map((a,i)=>J.map((b,j)=>a.reduce((s,v,r)=>s+v*b[r],0)+(i===j?1e-6:0)).concat(-a.reduce((s,v,r)=>s+v*res[r],0)));
   const step=solve(A);if(!step)return {issue:'outline'};
   P=P.map((v,k)=>v+step[k]);n=facing(P,rimRay,rise);
   if(!n||!(P[2]>50))return {issue:'tubeAngle'};
   if(hypot(...step)<.002)break
  }
  // One step per ray: the one nearest the model.
  const nearest=new Map();
  for(const s of steps){const r=off(P,n,s[0],s[1]),old=nearest.get(s[3]);if(!old||Math.abs(r)<Math.abs(old[1]))nearest.set(s[3],[s,r])}
  const all=[...nearest.values()],spread=med(all.map(a=>Math.abs(a[1]))),tol=Math.min(.9,Math.max(.22,2.5*1.48*spread))*(round<3?1.6:1),most=tight&&round?tight*(round<2?2:1):9;
  // Sand lying on the disc can only make the outline look smaller, so steps
  // inside the model are dropped sooner than steps outside it.
  const keep=all.filter(a=>a[1]<Math.min(tol,most)&&a[1]>-Math.min(tol*(round<1?1:round<2?.7:.5),most));
  if(keep.length<rays*(shade!==null?.2:.3))return {issue:'outline'};
  use=keep.map(a=>a[0]);rms=Math.sqrt(keep.reduce((s,a)=>s+a[1]*a[1],0)/keep.length)
 }
 const seen=new Set(use.map(s=>s[3]));let gap=0,run=0;
 for(let j=0;j<2*rays;j++){run=seen.has(j%rays)?0:run+1;gap=Math.max(gap,run)}
 const shift=lens?hypot(P[3],P[4]):0;P=P.slice(0,3);
 const view=Math.acos(clamp(-dot(n,P)/norm(P),-1,1))*180/Math.PI;
 return {P,n,f,rms,shift,shaded:shade!==null,support:seen.size/rays*(shade!==null?2.1:1),gap:Math.min(gap,rays)*360/rays,view,distance:norm(P)}
}
// Reads the spreader in a photo. Returns a frame in the same form as the
// printed 340 mm frame: `corners` are where a 340 mm square lying on the sand,
// centred under the spreader, would appear in the photo.
function spreaderFrame(data,w,h,dims){
 // Where the spreader stands, when wholeFit has already found it.
 const given=dims?.given;
 dims={...spreaderDefaults,...Object.fromEntries(Object.entries(dims||{}).filter(([k,v])=>v>0))};
 const fail=(issue,extra)=>({valid:false,spreader:true,count:0,points:[],issue,...extra});
 // The tube is read in the photo as taken: evening out the light flattens
 // the little contrast the metal has in shade.
 const taken=data,raw=linearGray(data,w,h),lit=relight(data,w,h);if(lit)data=lit.data;
 const rays=240;
 // If none passes, the reason given is that of the widest one, except that
 // an outline that was read and only leans too far comes first: the phone
 // has to move, not the base be wiped.
 // Try each rough position in full and keep the widest outline that passes.
 // Rings inside the base (the tube, its hole, sand lying on the disc) can
 // look like a smaller base, but only the real one has nothing wider.
 let best=null,worst=null,sure=false;
 // The size of the tube's top against what the base says. A lens draws a ring
 // bigger away from the middle of the picture: 5% at 15 degrees.
 const tubeOf=({pose,rim})=>{const q=hypot(rim.x-w/2,rim.y-h/2)/pose.f;return tubeSize(raw,w,h,rim,pose.f*dims.tube/2/(pose.distance-dims.height)*(1+q*q)**.75,tubeAt(1.3,pose.distance,dims.height))};
 const rings=[],rims=[],leaning=[],pairs=[];
 const search=(lin,seeds=spreaderCandidates(lin,w,h))=>{
 const at=sampler(lin,w,h),tried=[];
 for(const [cx,cy,r0] of seeds){
  if(tried.some(t=>hypot(t[0]-cx,t[1]-cy)<r0*.12&&Math.abs(t[2]-r0)<r0*.12))continue;
  tried.push([cx,cy,r0]);
  const first=roughOutline(outlineSteps(at,cx,cy,r0,rays),cx,cy,r0,rays);
  if(!first)continue;
  // Take the steps again about the fitted centre, so the rays are even.
  const size=(first.major+first.minor)/2,steps=outlineSteps(at,first.cx,first.cy,size,rays),e=roughOutline(steps,first.cx,first.cy,size,rays);
  if(!e||e.minor/e.major<.94)continue;
  rings.push(e);
  const point=[e.cx,e.cy],note=(issue,extra)=>{const rank=issue==='angle'?1:0;if(!worst||rank>worst.rank||rank===worst.rank&&e.major>worst.size)worst={size:e.major,rank,out:fail(issue,{points:[point],...extra})}};
  if(e.major<spreaderLimits.minRadius*Math.min(1,Math.min(w,h)/1440)){note('far');continue}
  if(Math.min(e.cx,e.cy,w-e.cx,h-e.cy)<e.major*1.3){note('offCentre');continue}
  // In hard shadow the shaded half of the ring is faint, so half a ring will do.
  // Read twice, as taken and with each part of the metal brought up by itself;
  // the ring seen in more directions counts.
  const height=spreaderLimits.lens*(dims.lens||1)*hypot(w,h)*(dims.disc||dims.pad)/2/e.major,ringSize=dims.tube/(dims.disc||dims.pad)*height/Math.max(60,height-dims.height);
  const same=rims.find(o=>hypot(o.e.cx-e.cx,o.e.cy-e.cy)<1.5&&Math.abs(o.e.major-e.major)<2);
  let rim=same?.rim;
  if(!same){
   rim=tubeTop(raw,w,h,e,lit?18:22,true,ringSize);
   if(!(rim?.support>=.9)){const plain=tubeTop(raw,w,h,e,lit?18:22,false,ringSize);if(!rim||plain&&plain.support>rim.support)rim=plain}
   rims.push({e,rim})
  }
  if(!rim){note('noTube');continue}
  pairs.push({e,rim,point});
  const bands=shadowBands(at,e),fit=(side,shift=null,tight=0)=>spreaderPose(steps,rim,e,w,h,dims,rays,side,shift,tight);
  // High sun: no band from the tube, but the base still throws a thin shadow
  // on one side. Fit the base and its shadow together.
  const whole=()=>{
   let pose=fit(null);
   if(!pose.issue&&pose.rms>spreaderLimits.refit)for(let j=0;j<8;j++){
    const t=j*Math.PI/4,alt=fit(null,[2.5*Math.cos(t),2.5*Math.sin(t)]);
    if(!alt.issue&&alt.shift<6&&alt.rms<pose.rms)pose=alt
   }
   // Stones and shade beside the rim pull on the fit. Where most of the rim lies
   // on one clean outline, that outline counts and they don't.
   if(!pose.issue&&pose.rms>spreaderLimits.refit)for(const near of spreaderLimits.firm){
    const alt=fit(null,null,near);
    if(!alt.issue&&alt.support>=.6&&alt.gap<=60&&alt.rms<=spreaderLimits.refit){pose=alt;break}
   }
   return pose
  };
  let shade=bands.find(b=>b.longest)?.side??null,pose=shade===null?whole():fit(shade);
  // With two bands the tube's is the one that leaves the cleaner half to read:
  // the other half holds the base's own shadow.
  if(shade!==null&&!pose.issue&&pose.rms<=spreaderLimits.half)for(const b of bands){
   if(b.longest)continue;
   const alt=fit(b.side);if(!alt.issue&&alt.support>=.6&&alt.rms<pose.rms*.95){pose=alt;shade=b.side}
  }
  // The band may be the shadow of an arm or the phone and not the tube's. The
  // half left to read then holds the tube's shadow and fits badly. The other
  // bands are tried, and the whole ring, which has to fit cleanly. Such a fit
  // counts only when nothing passes by the longest band.
  if(bands.length&&(pose.issue||pose.rms>spreaderLimits.half))for(const side of [null,...bands.map(b=>b.side)]){
   if(side===shade)continue;
   const alt=side===null?whole():fit(side,null,.2);
   if(!alt.issue&&alt.rms<=spreaderLimits.rough&&alt.support>=.6&&alt.gap<=(side===null?60:200)){pose=alt;pose.other=true;shade=side??bands.find(b=>b.side!==shade)?.side??null;break}
  }
  if(pose.issue){note(pose.issue);continue}
  const info={shadow:shade,view:pose.view,rms:pose.rms,support:pose.support,gap:pose.gap,distance:pose.distance,outline:e.major,rim:[rim.x,rim.y]};
  // Half a ring that fits poorly is the tube with the metal around it, not
  // the base: the real base, half in shade, still fits within .06 mm.
  if(pose.gap>140&&pose.rms>spreaderLimits.half){note('angle',{...info,rim:null});continue}
  // On a leaning view the tube and the metal around it can fit as well as a
  // base does. With part of the ring missing, the top of the tube has to be
  // seen all the way round: in real half-shade it is, inside the tube it is not.
  if(pose.gap>60&&rim.support<spreaderLimits.rim){note('angle',{...info,rim:null});continue}
  if(pose.view>spreaderLimits.view){if(pose.rms<spreaderLimits.loose&&pose.gap<=60)leaning.push(e);note('angle',info);continue}
  // A poor fit on a leaning view is put down to the lean first.
  if(pose.rms>spreaderLimits.rms||pose.support<spreaderLimits.support||pose.gap>(pose.shaded?230:spreaderLimits.gap)){note(pose.view>spreaderLimits.aim?'angle':'outline',info);continue}
  if(!best||(pose.other?best.pose.other&&e.major>best.e.major:best.pose.other||e.major>best.e.major))best={e,pose,info,point,rim};
  // A clean outline with the tube's top above it in the right proportion can
  // only be the base, so nothing else needs to be looked at.
  if(best.e===e&&!pose.other&&pose.rms<=spreaderLimits.rough&&pose.gap<=60){
   best.tube=tubeOf(best);
   if(best.tube.score>=spreaderLimits.clear&&Math.abs(best.tube.size-1)<=spreaderLimits.near){sure=true;return}
  }
 }
 };
 // Takes the size from the top of the tube, the base only giving the middle.
 const setByTube=(pose,info,rim,size,broken)=>{
  const {seen,small:shown}=byTubeTop(pose.distance,size,dims.height,broken),f=pose.f*seen;
  // Under 1.5% it can as well be the lens of a clean photo: the middle of the two
  // sizes is then never more than .8% out.
  const small=shown<.985?shown:(1+shown)/2,k=small*seen,P=[pose.P[0]*small,pose.P[1]*small,pose.P[2]*k],n=facing(P,[(rim.x-w/2)/f,(rim.y-h/2)/f,1],dims.height);
  if(!n)return false;
  pose.f=f;pose.P=P;pose.n=n;info.distance=norm(P);info.view=pose.view=Math.acos(clamp(-dot(n,P)/norm(P),-1,1))*180/Math.PI;pose.small=small;
  if(small<.985)info.sandy=+(1/small).toFixed(3);
  return true
 };
 // What the floor of the tube says about the size, for a base that stands as in
 // `pose` and a ring of `ring` pixels at the top of the tube: by how much the
 // photo's scale is off, null when it can't be seen for certain.
 // The marks on the disc come first, being the more exact, see marks.js.
 let doubt=false;
 const byFloor=(pose,rim,ring)=>{
  const D=pose.distance,H=dims.height,L=floorLimits,size=ring/(pose.f*dims.tube/2/(D-H)),small=(H+(D-H)/size)/D;
  // A shadow on the disc can make them fit at a wrong scale. The top of the tube
  // then doesn't agree, and they say nothing.
  let marks=markScale(taken,w,h,pose.P,pose.n,pose.f);
  if(marks&&1/marks.scale-1/small>markLimits.above[dims.trust||0])marks=null;
  if(marks?.sure){const off=1/marks.scale-1;return {alone:off,off,size,marks:true,middle:marks.middle}}
  const seen=floorSize(raw,w,h,pose.P,pose.n,pose.f,rim,ring*wholeLimits.hole,L.radius/small);
  let found=null;
  if(seen&&seen.gap>=L.gap&&seen.score>=L.score){
   // The top of the tube is a rougher guide, but it has to be near. A shadow over
   // the tube can pass for a floor 3 to 4% too wide. No lens a phone has leaves the
   // top that far below the floor, so then the floor says nothing.
   const off=seen.radius/L.radius-1,top=1/small-1;
   // Where the top says more sand than the floor, a lens stated too long does the
   // same: the more it does, the less it counts.
   const part=L.top[dims.trust||0]*(dims.trust===1?clamp(1-(top-off)/L.lean,0,1):1);
   if(off>=L.under&&Math.abs(off-top)<=L.apart&&off-top<=L.above[dims.trust||0])found={alone:off,off:(1-part)*off+part*top,size}
  }
  if(marks?.score>=markLimits.fair&&1/(1+(found?Math.max(0,share(found)):0))-marks.scale>markLimits.doubt)doubt=true;
  return found
 };
 // Sand on the rim: the scale is `off` larger than the base shows. The top of the
 // tube then tells the lens, within what phones have.
 const setByFloor=(pose,info,rim,{size,middle},off)=>{
  const at=middle||pose.P,small=1/(1+off),D=pose.distance,H=dims.height,low=small*D-(D-H)/size,seen=clamp(low>0?H/low:9,...(dims.trust?[.95,1.05]:[.9,1.12]));
  const f=pose.f*seen,P=[at[0]*small,at[1]*small,at[2]*small*seen],n=facing(P,[(rim.x-w/2)/f,(rim.y-h/2)/f,1],H);
  if(!n)return false;
  pose.f=f;pose.P=P;pose.n=n;pose.distance=info.distance=norm(P);info.view=pose.view=Math.acos(clamp(-dot(n,P)/norm(P),-1,1))*180/Math.PI;
  pose.small=(pose.small||1)*small;info.sandy=+(1/pose.small).toFixed(3);
  return true
 };
 // A small difference is the noise of the reading: from `sure` on it counts whole.
 const share=({off,marks})=>{const [none,all]=marks?markLimits.sand:floorLimits.sure[dims.trust||0];return off*clamp((off-none)/(all-none),0,1)};
 if(given){
  const {P,n,f,view,distance,point,rim,score}=given,major=f*(dims.disc||dims.pad)/2/distance;
  if(Math.min(point[0],point[1],w-point[0],h-point[1])<major*1.3)return fail('offCentre');
  best={e:{major},pose:{P,n,f,view,distance,rms:0},info:{shadow:shadowSide(sampler(lit?linearGray(data,w,h):raw,w,h),{cx:point[0],cy:point[1],major}),view,rms:0,support:1,gap:0,distance,outline:major,rim:[rim.x,rim.y],whole:+score.toFixed(2)},point,rim};
  // The two rings of the spreader have to agree on how far away it is.
  const D=distance,q=hypot(rim.x-w/2,rim.y-h/2)/f,tube=tubeSize(raw,w,h,rim,f*dims.tube/2/(D-dims.height)*(1+q*q)**.75);
  best.info.tube=[+tube.size.toFixed(3),+tube.score.toFixed(2)];best.info.lens=+given.lens.toFixed(3);
  // On a lean the ring is no circle and comes out a little small.
  const [least,most]=wholeLimits.lens,wide=given.lens/(dims.lens||1);let sound=tube.size<=1+spreaderLimits.near&&tube.size>=.945&&(dims.trust>1||wide>=least&&wide<=most);
  // A wider lens than expected can also be sand on the rim, and is refused. Once
  // the lens is known the top of the tube sets the size, seen here as it would be
  // with that lens.
  const D1=D/wide,size=wide*Math.max(1,tube.size)*(D1-dims.height)/(D-dims.height),at=byTubeTop(D1,size,dims.height);
  // The rings then have to agree better: 2.5% small is the lean, 4.5% a wrong fit.
  if(dims.trust>1&&at.seen>at.view){
   const own={...best.pose,f:f/wide,distance:D1,P:[P[0],P[1],P[2]/wide]};
   sound=tube.size>=wholeLimits.tube&&size<=spreaderLimits.sandyMost&&at.view>0&&tube.score>=spreaderLimits.ringSeen&&setByTube(own,best.info,rim,size)&&own.view<=wholeLimits.view;if(sound)best.pose=own
  }
  // The floor of the tube tells sand from a wider lens, whatever the lens is.
  const flat=[P[0],P[1],P[2]/wide],own={...best.pose,f:f/wide,distance:norm(flat),P:flat};
  const floor=tube.size>=.945&&tube.score>=spreaderLimits.ringSeen?byFloor(own,rim,tube.size*f*dims.tube/2/(D-dims.height)):null;
  if(floor){
   const off=share(floor);best.info[floor.marks?'marks':'floor']=+floor.off.toFixed(3);
   if(off>0){
    delete best.info.lens;
    sound=setByFloor(own,best.info,rim,floor,off)&&own.view<=wholeLimits.view;if(sound)best.pose=own
   }else if(tube.size<=1+spreaderLimits.near)sound=true
  }
  if(!sound)return fail('outline',{points:[point],...best.info})
 }else{
 // With a hard shadow the base is looked for in the evened-out copy first,
 // then in the photo as taken: each loses the outline in different places.
 search(lit?linearGray(data,w,h):raw);
 // Either copy can lose the base and keep only the tube, so both are searched
 // and the widest outline is taken.
 if(lit&&!sure)search(raw);
 // Only the tube was found, or perhaps only the tube: the base is the wider ring around it, up to half
 // its own radius to one side on a leaning view.
 // A ring that passes but fits loosely may still be the tube, so the wider one
 // is looked for then too.
 if(!sure&&(!best||best.pose.rms>spreaderLimits.half||best.pose.gap>60)){
  const seeds=[];
  for(const e of rings.filter((e,i)=>(!best||e===best.e)&&e.major>40&&rings.findIndex(o=>hypot(o.cx-e.cx,o.cy-e.cy)<8&&Math.abs(o.major-e.major)<8)===i).slice(0,3)){
   const r=e.major*1.6;seeds.push([e.cx,e.cy,r]);
   for(let j=0;j<8;j++)seeds.push([e.cx+.4*r*Math.cos(j*Math.PI/4),e.cy+.4*r*Math.sin(j*Math.PI/4),r])
  }
  if(seeds.length)search(raw,seeds)
 }
 // Over the tube's middle the base can sit so far to one side that stones in the
 // sand hide it from the rings tried above. So where nothing was found, or only
 // a ring without a tube standing on it, the circle round the tube that is
 // darker than its outside in most directions.
 if(!best||(best.tube||=tubeOf(best)).score<spreaderLimits.tubeSeen){
  const at=sampler(raw,w,h),seeds=[];
  for(const e of rings.filter((e,i)=>e.major>28&&rings.findIndex(o=>hypot(o.cx-e.cx,o.cy-e.cy)<8&&Math.abs(o.major-e.major)<8)===i).slice(0,3)){const s=roundBase(at,e);if(s)seeds.push(s)}
  if(seeds.length)search(raw,seeds)
 }
 }
 // Sand on the rim can leave no outline that fits. The top of the tube is still
 // clean, so with a ring that is surely the tube standing in a wider one, the
 // tube gives the size and the wider ring only the middle and the lean.
 const byTube=()=>{
  if(given)return null;
  const f=spreaderLimits.lens*(dims.lens||1)*hypot(w,h),R=(dims.disc||dims.pad)/2,L=spreaderLimits,seenPairs=[];let own=null,spare=null;
  // The best covered ring first.
  for(const {e,rim,point} of pairs.sort((a,b)=>b.e.rays-a.e.rays)){
   if(e.rays<rays*.33||seenPairs.some(o=>hypot(o.point[0]-point[0],o.point[1]-point[1])<2&&Math.abs(o.e.major-e.major)<2))continue;
   seenPairs.push({e,point});
   const Z=f*R/e.major,P=[(e.cx-w/2)/f*Z,(e.cy-h/2)/f*Z,Z],distance=norm(P),pose={P,f,distance,rms:0,support:e.rays/rays,gap:0},tube=tubeOf({pose,rim});
   if(tube.score<(rim.support>=L.rim?L.ringSeen:L.clear)||tube.size<L.sandyLeast||tube.size>L.sandyMost){if(tube.score>=L.faintest)spare||={e,rim,point,pose,tube};continue}
   if(own&&tube.score<own.tube.score+.05)continue;
   own={e,rim,point,pose,tube}
  }
  // The marks on the disc make up for a poor ring, and for a lens not learnt yet.
  const poor=!own;own||=spare;if(!own)return null;
  // An outline this broken is sand, not the lens, so the lens is taken as known.
  const {e,rim,point,pose,tube}=own,info={shadow:null,rms:0,support:pose.support,gap:0,outline:e.major,rim:[rim.x,rim.y],tube:[+tube.size.toFixed(3),+tube.score.toFixed(2)],byTube:1};
  const ring=tube.size*pose.f*dims.tube/2/(pose.distance-dims.height);
  if(!setByTube(pose,info,rim,tube.size,true))return null;
  pose.distance=info.distance;
  let floor=byFloor(pose,rim,ring);
  if((poor||!(dims.trust>1))&&!floor?.marks)return null;
  // A ring too small for the outline round it is not to be trusted without marks.
  if(!floor?.marks&&tube.size<L.tubeLow)return null;
  // A torn outline puts the middle and the lean off as well: once more from there.
  if(floor?.marks){
   if(!setByFloor(pose,info,rim,floor,floor.off))return null;
   const again=byFloor(pose,rim,ring);if(!again?.marks)return null;floor=again
  }
  if(floor){
   info[floor.marks?'marks':'floor']=+floor.off.toFixed(3);
   if(!floor.marks&&Math.abs(floor.alone)>floorLimits.loose[1]||!setByFloor(pose,info,rim,floor,floor.marks?floor.alone:Math.min(floor.alone*floorLimits.loose[0],Math.max(0,tube.size-1))))return null
  }
  return pose.view<=L.view?{e,rim,point,pose,info,byTube:true}:null
 };
 const faintTube=found=>{
  const [score,off,rms]=spreaderLimits.hazy,{near}=found.tube;
  if(!near||near.score<score||Math.abs(near.size-1)>off||found.pose.rms>rms||found.pose.gap>60)return false;
  found.tube=near;return true
 };
 let why=null;
 // A wider base seen at too much of a lean means the smaller ring is its tube.
 if(best&&leaning.some(e=>e.major>1.25*best.e.major&&hypot(e.cx-best.e.cx,e.cy-best.e.cy)<.6*e.major))why=fail('angle',{points:[best.point],...best.info,rim:null});
 // A loose fit with a gap in it is not trusted: a small part of the tube and
 // its shadow can pass for the base and give a size half as wide again.
 else if(best&&best.pose.rms>spreaderLimits.loose&&best.pose.gap>60)why=fail('outline',{points:[best.point],...best.info});
 else if(!best)why=worst?worst.out:fail('noSpreader');
 // Where glare hides the base, the tube can pass for it and the patch then
 // reads half as wide again. It has no tube of its own standing on it.
 // In haze or shade its tube shows faintly. Then a whole, clean ring counts as the
 // base when what shows of the tube has just the right size: on a tube taken for
 // the base nothing does.
 else if(!given&&(best.tube||=tubeOf(best)).score<spreaderLimits.tubeSeen&&!faintTube(best))why=fail('angle',{points:[best.point],...best.info,tube:[+best.tube.size.toFixed(3),+best.tube.score.toFixed(2)],rim:null});
 if(why){best=dims.byTube?byTube():null;if(!best)return why}
 const {pose,info,point,rim}=best;
 // The base sets the size. The top of the tube, a known height above it, then
 // shows how wide the lens sees, so any phone will do and the photo need not say
 // which lens took it. `dims.lens` is the view to start from, 1 for a 26 mm
 // lens, and `dims.trust` how sure that is: 2 learnt from this phone's own saved
 // tests (see learntLens), 1 stated by the photo, otherwise a plain guess.
 // Sand on the rim makes the base look small too, see viewUsed.
 if(!given&&!best.byTube){
  const D=pose.distance,L=spreaderLimits,tube=best.tube;
  info.tube=[+tube.size.toFixed(3),+tube.score.toFixed(2)];
  // The view this picture would have if there is no sand on the rim.
  const over=tube.size-1,view=dims.height+D*over>0?dims.height*tube.size/(dims.height+D*over):9,clear=tube.score>=L.clear&&view>.5;
  if(clear)info.lens=+(view*(dims.lens||1)).toFixed(3);
  const rough=pose.rms>L.rough;
  // The floor of the tube says whether there is sand, whatever the lens.
  const floor=tube.score>=L.faintest&&tube.size>=.94&&tube.size<=L.sandyMost?byFloor(pose,rim,tube.size*pose.f*dims.tube/2/(D-dims.height)):null,sand=floor?share(floor):0;
  if(floor)info[floor.marks?'marks':'floor']=+floor.off.toFixed(3);
  // A base that looks small for its tube is a wider lens, or sand on its rim,
  // and one photo can't always tell which. No sand lies on the tube's top,
  // though, and a scale taken from there hardly minds the lens. That scale counts
  // when this phone's lens is learnt from its own tests and the ring is well seen.
  // Otherwise the photo is refused: 3 mm of sand reads 3% wide, and a photo that
  // states its lens 1 mm wrong would read 2% small if it were taken for sand.
  if(sand>0){
   delete info.lens;
   if(!setByFloor(pose,info,rim,floor,sand))return fail('outline',{points:[point],...info})
  }else if(!floor&&(dims.trust>1?viewUsed(view)>view:over>(dims.trust===1?L.sand:L.sandAtMost))){
   const ring=view>.5&&(clear||tube.score>=L.ringSeen&&rim.support>=L.rim?tube.size<=L.sandyMost:tube.score>=L.faintest&&over<=L.faint);
   if(!(dims.trust>1)||!ring||!setByTube(pose,info,rim,tube.size)||!info.sandy&&over>L.sandLearnt[+clear])return fail('outline',{points:[point],...info});
  }else if(!(dims.trust>1)||clear&&!rough&&Math.abs(view-1)<L.usual){
   // A rough outline or a faint tube settles nothing about the lens, so then
   // the view has to be near the one expected.
   if(rough||!clear){if(!floor&&Math.abs(over)>(rough?L.near:L.faint))return fail(clear?'outline':'zoom',{points:[point],...info})}
   else{
    const [least,most]=dims.trust?L.stated:L.unstated;
    // From high up the tube is a small ring, and a third of a pixel on it is
    // already another lens. The patch hardly changes with that.
    const blur=.35/(pose.f*dims.tube/2/(D-dims.height));
    if(!floor&&(tube.size>tubeAt(least,D,dims.height)+blur||tube.size<tubeAt(most,D,dims.height)-blur))return fail(view<1?'outline':'zoom',{points:[point],...info});
    const seen=clamp(view,least,most),f=pose.f*seen,P=[pose.P[0],pose.P[1],pose.P[2]*seen],n=facing(P,[(rim.x-w/2)/f,(rim.y-h/2)/f,1],dims.height);
    if(n){pose.f=f;pose.P=P;pose.n=n;info.distance=norm(P);info.view=Math.acos(clamp(-dot(n,P)/norm(P),-1,1))*180/Math.PI}
   }
  }else{
   if(!floor&&(tube.size<L.tubeLow||over>L.slight))return fail('outline',{points:[point],...info})
  }
 }
 // Flat axes on the sand, lined up with the photo.
 const {P,n,f}=pose,ox=w/2,oy=h/2,k=dot([1,0,0],n);
 let e1=[1-k*n[0],-k*n[1],-k*n[2]];e1=e1.map(v=>v/norm(e1));
 const e2=[n[1]*e1[2]-n[2]*e1[1],n[2]*e1[0]-n[0]*e1[2],n[0]*e1[1]-n[1]*e1[0]],sign=e2[1]<0?-1:1;
 const centre=P.map((v,i)=>v-dims.base*n[i]);
 const project=X=>[ox+f*X[0]/X[2],oy+f*X[1]/X[2]];
 const onSand=(x,y)=>project(centre.map((v,i)=>v+x*e1[i]+sign*y*e2[i]));
 const corners=[[-170,-170],[170,-170],[170,170],[-170,170]].map(([x,y])=>onSand(x,y));
 // True where a point of the photo shows the spreader and not the sand.
 const rTop=(dims.disc||dims.pad)/2+2.5,rPad=dims.pad/2+2.5,rTube=dims.tube/2+2.5,np=dot(n,P);
 const hidden=(x,y)=>{
  const d=[(x-ox)/f,(y-oy)/f,1],nd=dot(n,d);
  const reach=(lift,r)=>{const t=(np+lift)/nd;return hypot(t*d[0]-P[0]-lift*n[0],t*d[1]-P[1]-lift*n[1],t*d[2]-P[2]-lift*n[2])<r};
  if(reach(0,rTop)||reach(-dims.base,rPad))return true;
  for(let i=0;i<=8;i++)if(reach(dims.height*i/8,rTube))return true;
  return false
 };
 const mm=dist(onSand(-50,0),onSand(50,0))/100;
 if(doubt)return fail('outline',{points:[point],...info});
 if(!given&&!best.byTube&&info.marks===undefined){info.disc=+discSeen(raw,w,h,P,n,f,e1,e2,(dims.disc||dims.pad)/2*(pose.small||1)).toFixed(2);if(info.disc<spreaderLimits.discSeen)return fail('outline',{points:[point],...info})}
 return {valid:true,spreader:true,count:1,points:[point],corners,residual:pose.rms,pixelsPerMM:mm,hidden,relit:lit?lit.data:null,shadeAt:lit?lit.shadeAt:null,shade:lit?lit.share:0,...info}
}
// What to tell the person holding the phone, from one frame of the live view.
// `ready` means the spreader is read and the phone looks nearly straight down
// the tube, which is when the shots are taken.
function spreaderAim(data,w,h,dims){
 const f=spreaderFrame(data,w,h,dims),at=f.points[0]||null;
 // The top of the tube leans away from the point under the phone, so the
 // phone has to move the way the top appears to lean.
 const way=()=>{
  if(!f.rim||!at)return '';
  const a=Math.atan2(f.rim[1]-at[1],f.rim[0]-at[0]);
  return ' '+['\u2192','\u2198','\u2193','\u2199','\u2190','\u2196','\u2191','\u2197'][(Math.round(a/(Math.PI/4))+8)%8]
 };
 if(f.valid){
  // About 25 cm up is enough for most patches. A patch too wide for the photo
  // is caught when the sand is traced, and the phone is then asked higher.
  if(Math.min(w,h)/f.pixelsPerMM<250)return {ready:false,at,text:'Lift the phone higher'};
  if(f.view>spreaderLimits.aim)return {ready:false,usable:f.view<spreaderLimits.view-1,at,text:'Move over the tube'+way()};
  return {ready:true,at,text:'Lined up'}
 }
 const text={far:'Move closer',offCentre:'Bring the spreader to the middle',noTube:'Look straight down the tube',tubeAngle:'Look straight down the tube',
  angle:'Move over the tube'+way(),outline:'Base not clear. Wipe sand off it'}[f.issue]||'Point at the spreader on the sand';
 return {ready:false,at,text}
}
// Second go for a photo the search above refused, mostly because the phone
// leaned: the edge of the base, the rim of the tube's top and its hole are laid
// over the photo together, as one spreader in one position. Slower, and worse
// than the outline alone when sand lies on the rim, so it never replaces a
// reading. On photos with a known size, right fits scored 1.42 to 1.83 and
// wrong ones up to 1.38.
const wholeLimits={lens:[.95,1.2],tube:.965,score:1.45,view:15,tiny:200,small:360,middle:720,hole:.8626};
const circleOf=n=>Array.from({length:n},(_,i)=>[Math.cos(2*i*Math.PI/n),Math.sin(2*i*Math.PI/n)]),circle120=circleOf(120),circle40=circleOf(40);
// A copy with the short side at `size`, each pixel the mean of what it covers.
function shrunk(g,w,h,size){
 const s=Math.min(1,size/Math.min(w,h)),W=Math.round(w*s),H=Math.round(h*s);
 const along=(from,n,N,lines,read)=>{
  const out=new Float32Array(N*lines);
  for(let i=0;i<N;i++){
   const a=i*n/N,b=Math.min(n,(i+1)*n/N);
   for(let k=Math.floor(a);k<b;k++){const part=(Math.min(b,k+1)-Math.max(a,k))/(b-a);for(let l=0;l<lines;l++)out[l*N+i]+=part*from[read(k,l)]}
  }
  return out
 };
 const rows=along(g,w,W,h,(k,l)=>l*w+k),turned=along(rows,h,H,W,(k,l)=>k*W+l),out=new Float32Array(W*H);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++)out[y*W+x]=Math.sqrt(255*turned[x*H+y]);
 return {g:out,w:W,h:H,s}
}
// Simplex search for the lowest value of `f` near `start`.
function lowest(f,start,steps,most,near,flat){
 const n=start.length;let S=[start,...steps.map((d,i)=>start.map((v,j)=>i===j?v+d:v))].map(x=>({x,y:f(x)}));
 const by=(a,b)=>a.y-b.y,mix=(c,x,t)=>c.map((v,i)=>v+t*(x[i]-v)),point=x=>({x,y:f(x)});
 S.sort(by);
 for(let k=0;k<most;k++){
  if(S[n].y-S[0].y<=flat&&S.every(p=>p.x.every((v,i)=>Math.abs(v-S[0].x[i])<=near)))break;
  const c=start.map((_,i)=>{let sum=0;for(let j=0;j<n;j++)sum+=S[j].x[i];return sum/n}),last=S[n],r=point(mix(c,last.x,-1));
  if(r.y<S[0].y){const e=point(mix(c,last.x,-2));S[n]=e.y<r.y?e:r}
  else if(r.y<S[n-1].y)S[n]=r;
  else{
   const outside=r.y<last.y,q=point(mix(c,last.x,outside?-.5:.5));
   if(q.y<=(outside?r.y:last.y)&&(outside||q.y<last.y))S[n]=q;
   else S=[S[0],...S.slice(1).map(p=>point(mix(S[0].x,p.x,.5)))]
  }
  S.sort(by)
 }
 return S[0]
}
function wholeFit(lin,w,h,dims){
 const L=wholeLimits,R=(dims.disc||dims.pad)/2,tubeR=dims.tube/2,holeR=tubeR*L.hole,f0=spreaderLimits.lens*(dims.lens||1)*hypot(w,h),X=new Float64Array(120),Y=new Float64Array(120);
 // The rough looks use a third of the directions.
 const directions=k=>{n=k;circle=k===40?circle40:circle120};let n=120,circle=circle120;
 // Mean step in brightness across the closed line X, Y, `d` pixels either side.
 const across=(im,d,low,high,plain)=>{
  const {g,w,h}=im;let cx=0,cy=0,sum=0;for(let i=0;i<n;i++){cx+=X[i];cy+=Y[i]}cx/=n;cy/=n;
  const at=(x,y)=>{const i=Math.floor(x),j=Math.floor(y);if(i<0||j<0||i>=w-1||j>=h-1)return 0;const u=x-i,v=y-j,k=j*w+i;return (g[k]*(1-u)+g[k+1]*u)*(1-v)+(g[k+w]*(1-u)+g[k+w+1]*u)*v};
  for(let i=0;i<n;i++){
   const a=(i+1)%n,b=(i+n-1)%n;let nx=Y[a]-Y[b],ny=X[b]-X[a];const l=hypot(nx,ny)+1e-9;nx/=l;ny/=l;
   const x=X[i],y=Y[i];if(nx*(x-cx)+ny*(y-cy)<0){nx=-nx;ny=-ny}
   nx*=d;ny*=d;
   const inside=at(x-nx,y-ny)+at(x-2*nx,y-2*ny),outside=at(x+nx,y+ny)+at(x+2*nx,y+2*ny);let v=(outside-inside)/(outside+inside+3);
   if(!plain)v=Math.abs(v);sum+=v<low?low:v>high?high:v
  }
  return sum/n
 };
 const axes=(a,b)=>{
  const x=Math.sin(a),y=Math.sin(b),z=-Math.sqrt(Math.max(1-x*x-y*y,1e-6)),l=hypot(z,x),u=[-z/l,0,x/l];
  return {n:[x,y,z],u,v:[y*u[2]-z*u[1],z*u[0]-x*u[2],x*u[1]-y*u[0]]}
 };
 const ring=(p,A,im,r,z,put)=>{
  const f=f0*im.s*(p[5]||1),cx=im.w/2,cy=im.h/2,c0=p[0]+A.n[0]*z,c1=p[1]+A.n[1]*z,c2=p[2]+A.n[2]*z;
  for(let i=0;i<n;i++){const [c,s]=circle[i],q=c2+r*(A.u[2]*c+A.v[2]*s);put(i,f*(c0+r*(A.u[0]*c+A.v[0]*s))/q+cx,f*(c1+r*(A.u[1]*c+A.v[1]*s))/q+cy)}
 };
 const toLine=(i,x,y)=>{X[i]=x;Y[i]=y};
 // The outer outline: the edge of the disc's top and of the base's underside.
 const outline=(p,A,im)=>{
  const pts=[];ring(p,A,im,R,0,(i,x,y)=>pts.push([x,y]));ring(p,A,im,dims.pad/2,-dims.base,(i,x,y)=>pts.push([x,y]));
  pts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const half=list=>{const o=[];for(const q of list){while(o.length>1&&(o[o.length-1][0]-o[o.length-2][0])*(q[1]-o[o.length-2][1])-(o[o.length-1][1]-o[o.length-2][1])*(q[0]-o[o.length-2][0])<=0)o.pop();o.push(q)}o.pop();return o};
  const hull=half(pts).concat(half(pts.reverse()));hull.push(hull[0]);
  const run=[0];for(let i=1;i<hull.length;i++)run.push(run[i-1]+hypot(hull[i][0]-hull[i-1][0],hull[i][1]-hull[i-1][1]));
  for(let i=0,k=0;i<n;i++){const t=run[run.length-1]*i/n;while(run[k+1]<t)k++;const u=(t-run[k])/(run[k+1]-run[k]);X[i]=hull[k][0]+u*(hull[k+1][0]-hull[k][0]);Y[i]=hull[k][1]+u*(hull[k+1][1]-hull[k][1])}
 };
 const parts=(p,im,d)=>{
  const A=axes(p[3],p[4]);outline(p,A,im);const e=across(im,d,-.1,.5,true)/.5;
  ring(p,A,im,tubeR,dims.height,toLine);const o=across(im,d,0,.35)/.35;
  ring(p,A,im,holeR,dims.height,toLine);return [e,o,across(im,d,0,.35)/.35]
 };
 const cost=(im,d)=>p=>{
  if(!(p[2]>120&&p[2]<1200&&Math.abs(p[3])<=.6&&Math.abs(p[4])<=.6&&!(p[5]<.7||p[5]>1.4)))return 9;
  const [e,o,i]=parts(p,im,d);return -(e+.5*o+.5*i)
 };
 const small=shrunk(lin,w,h,L.small),fs=f0*small.s,W=small.w,H=small.h,tiny=shrunk(lin,w,h,L.tiny),ft=f0*tiny.s,w1=tiny.w,h1=tiny.h,up=small.s/tiny.s;
 // Every place and distance, looking straight down: the best few of each kind.
 const rings=[],either=[];
 const disc=(x,y,r)=>{for(let i=0;i<n;i++){X[i]=x+r*circle[i][0];Y[i]=y+r*circle[i][1]}};
 for(let k=0;k<11;k++){
  const Z=(dims.lens||1)*190*1.09**k,r=ft*R/Z;
  for(let y=h1*.2;y<h1*.8;y+=r*.16)for(let x=w1*.2;x<w1*.8;x+=r*.16){
   // Thirty directions are enough here.
   let sum=0,size=0;const g=tiny.g,at=(x,y)=>{const i=x|0,j=y|0;if(x<0||y<0||i>=w1-1||j>=h1-1)return 0;const u=x-i,v=y-j,k=j*w1+i;return (g[k]*(1-u)+g[k+1]*u)*(1-v)+(g[k+w1]*(1-u)+g[k+w1+1]*u)*v};
   for(let i=0;i<120;i+=4){const [c,s]=circle120[i],a=at(x+c*(r-1),y+s*(r-1))+at(x+c*(r-2),y+s*(r-2)),b=at(x+c*(r+1),y+s*(r+1))+at(x+c*(r+2),y+s*(r+2)),v=(b-a)/(a+b+3);sum+=clamp(v,-.1,.5);size+=Math.min(Math.abs(v),.3)}
   rings.push([sum/30,x*up,y*up,r*up]);either.push([size/30*Math.sqrt(r/60),x*up,y*up,r*up])
  }
 }
 const close=(a,b)=>hypot(a[1]-b[1],a[2]-b[2])*R/b[3]<=7&&Math.abs(b[3]/a[3]-1)<=.09;
 const pick=(list,count,others=[])=>{list.sort((a,b)=>b[0]-a[0]);const out=[];for(const t of list){if(![...others,...out].some(o=>close(t,o)))out.push(t);if(out.length===count)break}return out};
 const first=pick(rings,60),second=pick(either,16,first),fine=[];
 directions(40);
 for(const [,x,y,r] of first){
  let P=[x,y,r];
  for(const d of [2.5,1])P=lowest(q=>{if(q[2]<=8)return 1;disc(...q);return -across(small,d,-.1,.5,true)},P,[2.5,2.5,2.5],80,.05,1e-4).x;
  if(!fine.some(o=>hypot(P[0]-o[1],P[1]-o[2])<=2&&Math.abs(P[2]-o[3])<=1.5)){disc(...P);fine.push([-across(small,1,-.1,.5,true),...P])}
 }
 fine.sort((a,b)=>a[0]-b[0]);
 // Each of those at every lean.
 const look=cost(small,1);let best=[];
 for(const [,x,y,r] of [...fine.slice(0,16),...first.slice(0,12),...second]){
  const Z=fs*R/r,at=[],done=new Set(),lean=(a,b)=>{if(Math.abs(a)>10||Math.abs(b)>10||done.has(a*50+b))return;done.add(a*50+b);const p=[(x-W/2)*Z/fs,(y-H/2)*Z/fs,Z,a*.04,b*.04];at.push({x:p,y:look(p),a,b})};
  // Every second step, then every step around the best few.
  for(let a=-10;a<=10;a+=2)for(let b=-10;b<=10;b+=2)lean(a,b);
  for(const t of at.slice().sort((a,b)=>a.y-b.y).slice(0,9))for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)lean(t.a+i,t.b+j);
  at.sort((a,b)=>a.y-b.y);best.push(at[0]);
  const other=at.slice(1,12).find(t=>hypot(t.x[3]-at[0].x[3],t.x[4]-at[0].x[4])>.12);if(other)best.push(other)
 }
 best.sort((a,b)=>a.y-b.y);
 const kept=[];for(const {x:t} of best)if(kept.length<18&&kept.every(b=>hypot(t[0]-b[0],t[1]-b[1])>4||Math.abs(t[2]/b[2]-1)>.04||hypot(t[3]-b[3],t[4]-b[4])>.06))kept.push(t);
 let now=kept,out=[];
 for(const [im,d,count] of [[small,1.8,12],[small,1,6],[shrunk(lin,w,h,L.middle),1.6,4]]){
  if(d<1.8)directions(120);
  out=now.map(p=>lowest(cost(im,d),p,[2,2,6,.03,.03],130,.02,1e-4)).sort((a,b)=>a.y-b.y);now=[];
  for(const {x:o} of out)if(now.length<count&&now.every(b=>hypot(o[0]-b[0],o[1]-b[1])>3||Math.abs(o[2]/b[2]-1)>.03||hypot(o[3]-b[3],o[4]-b[4])>.05))now.push(o)
 }
 // The best few on the full photo: the small copies do not always put the right
 // one first.
 const full={g:lin,w,h,s:1};let end=null;
 for(const p of now){let t={x:p};for(const [d,step,most] of [[2.6,[1,1,3,.015,.015],160],[1.5,[.5,.5,1.5,.01,.01],160]])t=lowest(cost(full,d),t.x,step,most,.02,1e-4);if(!end||t.y<end.y)end=t}
 for(const [step,most] of [[[3,3,-8,.06,.06],200],[[-3,3,8,-.06,.06],200],[[2,-2,-5,.03,-.03],200],[[.7,.7,2,.012,.012],400]])end=lowest(cost(full,1.5),end.x,step,most,.005,1e-6);
 // The lens is found with it: the base sets the size, the tube above it the view.
 if(!(dims.trust>1)){
  // Between views that fit as well, the one nearer the usual is taken.
  const c=end.x,fit=cost(full,1.5),free=p=>fit(p)+3*(p[5]-1)**2;let own=null;
  // A wider lens from closer by leaves the base as it is.
  for(const v of [.92,1,1.08]){const t=lowest(free,[c[0],c[1],c[2]*v,c[3],c[4],v],[1,1,-5,.02,.02,-.02],200,.01,1e-5);if(!own||t.y<own.y)own=t}
  end=lowest(free,own.x,[1,1,5,.01,.01,.02],400,.0005,1e-6)
 }
 end.y=cost(full,1.5)(end.x);
 const p=end.x,P=p.slice(0,3),axis=axes(p[3],p[4]).n,top=P.map((v,i)=>v+dims.height*axis[i]),view=Math.acos(clamp(-dot(axis,P)/norm(P),-1,1))*180/Math.PI;
 const f=f0*(p[5]||1);
 return {P,n:axis,f,lens:(dims.lens||1)*(p[5]||1),score:-end.y,parts:parts(p,full,1.5),view,distance:norm(P),point:[f*P[0]/P[2]+w/2,f*P[1]/P[2]+h/2],rim:{x:f*top[0]/top[2]+w/2,y:f*top[1]/top[2]+h/2}}
}
// Share of the way round the metal disc at which its edge really is where the
// pose puts it, .3 to .75 mm either side, in the photo as taken. A shadow lying
// along the disc can pull the pose off with half the edge out of sight: then a
// third or so is found, against more than half for a right one. (The idea of
// counting the ring round the pose is from ChatGPT's third version.)
function discSeen(gray,w,h,P,n,f,u,v,radius){
 const px=sampler(gray,w,h),N=120;let seen=0;
 for(let j=0;j<N;j++){
  const c=Math.cos(2*Math.PI*j/N),s=Math.sin(2*Math.PI*j/N),d=[0,1,2].map(i=>u[i]*c+v[i]*s),b=P.map((q,i)=>q+radius*d[i]);
  const x=w/2+f*b[0]/b[2],y=h/2+f*b[1]/b[2],ds=clamp(1.5*b[2]/f,.3,.75),at=t=>px(x+d[0]*t*f/b[2],y+d[1]*t*f/b[2]);
  let peak=-1,pos=0,centre=0;
  for(let k=-4;k<=4;k++){
   const q=k*ds/3,a=at(q-ds),m=at(q+ds),g=Math.abs(m-a)/(a+m+1.5),val=Math.abs(m-a)*(1-.04*Math.abs(k));
   if(!k)centre=g;if(val>peak){peak=val;pos=q}
  }
  if(centre>.14&&Math.abs(pos)<=ds)seen++
 }
 return seen/N
}
