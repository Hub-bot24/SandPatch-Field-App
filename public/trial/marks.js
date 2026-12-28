'use strict';
// Size of the photo from the spreader's own marks.
//
// The disc of the spreader has three welds round the foot of the tube and a number
// scratched beside them. They never move, and they lie inside the part of the disc
// that sand on the rim covers. Laid over a map of those marks, a photo tells its
// scale to within about half a percent, whatever sand is on the rim and whatever
// lens took it. The map is made from 13 photos of one spreader, see marksmap.js.
// Another spreader has other marks: the match then is poor, and nothing is read.
//
// Sun turns the scratches dark and shade turns them light, so the map holds both,
// and the border of a shadow on the disc is left out.
const markLimits={grid:4,wide:36,most:33.6,tube:18.2,near:17,colour:.5,detail:.8,signed:1,shift:.01,turns:120,scales:[.92,.95,.98,1.01],keep:6,
 // Sure: a good fit that beats every other place on the disc. A fair fit that
 // isn't sure still speaks against a size `doubt` larger.
 score:.42,clear:.12,fair:.38,doubt:.025,
 // From how much sand the marks count, and count whole.
 sand:[.005,.01],
 // How much more sand they may see than the top of the tube does.
 above:[.031,.031,.022]};
const spreaderMarks={
 levels:null,
 load(){
  if(this.levels)return this.levels;
  const L=markLimits,q=L.grid,N=2*L.wide*q+1,raw=atob(marksMap),spots=[];
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){const r=hypot(x/q-L.wide,y/q-L.wide);if(r>L.near&&r<L.most+1)spots.push(y*N+x)}
  // Colour, detail, scratches in shade and in sun, each a byte; -128 is not known.
  const layers=[0,1,2,3].map(k=>{const v=new Float32Array(N*N),known=new Float32Array(N*N);spots.forEach((s,i)=>{let b=raw.charCodeAt(k*spots.length+i);if(b>127)b-=256;if(b!==-128){v[s]=b/31;known[s]=1}});return {v,known}});
  return this.levels=[.7,.35,0].map(blur=>[...layers.map(({v,known})=>blur?markBlur(v,N,blur*q,known):v),layers[0].known,layers[2].known,layers[3].known])
 }
};
// Gaussian blur of a square picture, over the known part only when `mask` is given.
function markBlur(src,N,sigma,mask){
 const far=Math.floor(4*sigma+.5),kernel=[];for(let i=-far;i<=far;i++)kernel.push(Math.exp(-i*i/(2*sigma*sigma)));
 const total=kernel.reduce((a,b)=>a+b,0);for(let i=0;i<kernel.length;i++)kernel[i]/=total;
 const run=a=>{
  for(const [along,across] of [[1,N],[N,1]]){
   const out=new Float32Array(N*N);
   for(let l=0;l<N;l++)for(let i=0;i<N;i++){
    let s=0;const at=l*across;
    if(i>=far&&i<N-far)for(let k=0,o=at+(i-far)*along;k<=2*far;k++,o+=along)s+=kernel[k]*a[o];
    else for(let k=-far;k<=far;k++){let j=i+k;if(j<0)j=-j-1;if(j>=N)j=2*N-1-j;s+=kernel[k+far]*a[at+j*along]}
    out[at+i*along]=s
   }
   a=out
  }
  return a
 };
 if(!mask)return run(src);
 // The same mask serves several pictures.
 const kept=markBlur.masks||=new WeakMap(),lows=kept.get(mask)||{};kept.set(mask,lows);
 const top=run(src.map((v,i)=>v*mask[i])),low=lows[sigma]||=run(mask);for(let i=0;i<top.length;i++)top[i]/=low[i]+1e-3;return top
}
// The disc seen straight from above, in mm of the pose: colour, detail, what can
// be used, the detail with its sign, and where it is in shade.
function markPicture(data,w,h,P,n,f){
 const L=markLimits,q=L.grid,N=2*L.wide*q+1,size=N*N,l=Math.sqrt(1-n[0]*n[0]),u=[l,-n[0]*n[1]/l,-n[0]*n[2]/l],v=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]];
 const light=markPicture.light||=Float32Array.from({length:1021},(_,i)=>(i/4/255)**2.2+.002),log=new Float32Array(size),green=new Float32Array(size),seen=new Float32Array(size),inside=new Uint8Array(size);
 const np=dot(n,P),feet=[];for(let i=0;i<30;i++){const z=74*i/29;feet.push([P[0]+n[0]*z,P[1]+n[1]*z,P[2]+n[2]*z,np+z])}
 for(let j=0,i=0;j<N;j++)for(let k=0;k<N;k++,i++){
  const a=k/q-L.wide,b=j/q-L.wide,X=P[0]+a*u[0]+b*v[0],Y=P[1]+a*u[1]+b*v[1],Z=P[2]+a*u[2]+b*v[2],px=w/2+f*X/Z,py=h/2+f*Y/Z;
  const x=clamp(px,0,w-1.001),y=clamp(py,0,h-1.001),x0=Math.floor(x),y0=Math.floor(y),p=x-x0,r=y-y0,o=4*(y0*w+x0),c=[0,0,0];
  for(let m=0;m<3;m++)c[m]=light[Math.round(4*((data[o+m]*(1-p)+data[o+4+m]*p)*(1-r)+(data[o+4*w+m]*(1-p)+data[o+4*w+4+m]*p)*r))];
  const s=c[0]+c[1]+c[2];log[i]=Math.log(s);green[i]=(c[1]-c[0])/s;
  if(hypot(a,b)>=L.most+1)continue;inside[i]=1;
  if(px<0||py<0||px>w-1||py>h-1)continue;
  // Not where the tube stands before the disc.
  const dx=(px-w/2)/f,dy=(py-h/2)/f,nd=n[0]*dx+n[1]*dy+n[2];let free=1;
  for(const g of feet){const t=g[3]/nd,A=t*dx-g[0],B=t*dy-g[1],C=t-g[2];if(A*A+B*B+C*C<=L.tube*L.tube){free=0;break}}
  seen[i]=free
 }
 // Sun and shade: the split of the disc's light in two that differ the most.
 const soft=markBlur(log,N,.35*q),list=soft.filter((_,i)=>seen[i]).sort(),m=list.length;if(m<2500)return null;
 let all=0;for(const x of list)all+=x;
 let sum=0,most=-1,low=0,high=0;
 for(let i=0;i<m;i++){sum+=list[i];if(i<m/20||i>=m-m/20||i%50)continue;const a=sum/(i+1),b=(all-sum)/(m-i-1),g=i*(m-i)*(b-a)**2;if(g>most){most=g;low=a;high=b}}
 const two=high-low>1.1,limit=two?(low+high)/2:list[m>>1]<Math.log(.35)?Infinity:-Infinity;
 const shade=new Uint8Array(size),grow=(a,times,v)=>{for(let t=0;t<times;t++){const b=a.slice();for(let i=N;i<size-N;i++)if(a[i]!==v&&(a[i-1]===v||a[i+1]===v||a[i-N]===v||a[i+N]===v))b[i]=v;a=b}return a};
 for(let i=0;i<size;i++)shade[i]=soft[i]<limit?1:0;
 let border=new Uint8Array(size);
 if(two){for(let i=N;i<size-N;i++)border[i]=shade[i]&&!(shade[i-1]&&shade[i+1]&&shade[i-N]&&shade[i+N])?1:0;border=grow(border,3,1)}
 let use=new Uint8Array(size);for(let i=0;i<size;i++)use[i]=!inside[i]||seen[i]&&!border[i]?1:0;
 use=grow(use,2,0);for(let i=0;i<size;i++)if(!inside[i])use[i]=0;
 const colour=markBlur(green,N,.25*q,seen),fine=markBlur(log,N,.12*q),wide=markBlur(log,N,1.2*q,seen),out=new Float32Array(size),sign=new Float32Array(size),mid=a=>a.length?a.sort()[a.length>>1]:0;
 for(const z of [0,1]){
  const own=i=>seen[i]&&!border[i]&&shade[i]===z,part=colour.filter((_,i)=>own(i));if(part.length<800)continue;
  const level=mid(part),usual=Float32Array.from(fine,(v,i)=>Math.abs(v-wide[i])).filter((_,i)=>own(i)&&use[i]),e=usual.length>300?mid(usual)*1.5+.02:1;
  for(let i=0;i<size;i++)if(shade[i]===z){out[i]=colour[i]-level;sign[i]=clamp((fine[i]-wide[i])/e,-4,4)}
 }
 let c=0,a=0,b=0;for(let i=0;i<size;i++)if(seen[i]&&!border[i]){c++;a+=out[i];b+=out[i]*out[i]}
 const spread=Math.sqrt(Math.max(0,b/c-(a/c)**2))+1e-6;for(let i=0;i<size;i++)out[i]=clamp(out[i]/spread,-4,4);
 const detail=markBlur(sign.map(Math.abs),N,.15*q),signed=markBlur(sign,N,.1*q),mask=Float32Array.from(use);
 return [.7,.35,0].map(blur=>[...[out,detail,signed].map(x=>blur?markBlur(x,N,blur*q,mask):x),mask,shade])
}
// Finds the turn, scale and shift that lay the photo over the map. `scale` is the
// true size over the size in the pose, under 1 when sand makes the base look small.
function markScale(data,w,h,P,n,f){
 // The same look comes more than once while a photo is read.
 const last=markScale.last,key=[w,h,...P,...n,f].join();
 if(last&&last.key===key&&last.data===data)return last.found;
 const found=markFind(data,w,h,P,n,f);markScale.last={data,key,found};return found
}
function markFind(data,w,h,P,n,f){
 if(f/norm(P)<floorLimits.least)return null;
 const L=markLimits,q=L.grid,N=2*L.wide*q+1,map=spreaderMarks.load(),photo=markPicture(data,w,h,P,n,f);if(!photo)return null;
 const spots=step=>{const k=Math.floor(step*q+.5),list=[];for(let y=0;y<N;y+=k)for(let x=0;x<N;x+=k){const r=hypot(x/q-L.wide,y/q-L.wide),i=y*N+x;if(map[2][4][i]&&r>L.near&&r<L.most)list.push(i)}return Int32Array.from(list)},points=[spots(1),spots(.5)];
 const D=new Float64Array(24);
 const fit=(level,which,[turn,scale,dx,dy])=>{
  const F=photo[level],M=map[level],list=points[Math.min(which,1)],c=Math.cos(turn)/scale,s=Math.sin(turn)/scale,[fc,fd,fs,fm,fz]=F,[mc,md,mh,mu,,kh,ku]=M;D.fill(0);
  for(let e=0;e<list.length;e++){
   const i=list[e],X=(i%N)/q-L.wide-dx,Y=Math.floor(i/N)/q-L.wide-dy,x=(c*X+s*Y+L.wide)*q,y=(-s*X+c*Y+L.wide)*q;
   if(!(x>=0&&y>=0&&x<N-1&&y<N-1))continue;
   const o=Math.floor(y)*N+Math.floor(x),p=x-Math.floor(x),r=y-Math.floor(y),a=(1-p)*(1-r),b=p*(1-r),g=(1-p)*r,d=p*r;
   if(fm[o]*a+fm[o+1]*b+fm[o+N]*g+fm[o+N+1]*d<.95)continue;
   const C=fc[o]*a+fc[o+1]*b+fc[o+N]*g+fc[o+N+1]*d,E=fd[o]*a+fd[o+1]*b+fd[o+N]*g+fd[o+N+1]*d,A=mc[i],B=md[i];
   D[0]++;D[1]+=C;D[2]+=A;D[3]+=C*C;D[4]+=A*A;D[5]+=C*A;D[6]+=E;D[7]+=B;D[8]+=E*E;D[9]+=B*B;D[10]+=E*B;
   const z=fz[o]*a+fz[o+1]*b+fz[o+N]*g+fz[o+N+1]*d>.5;if(!(z?kh:ku)[i])continue;
   const S=fs[o]*a+fs[o+1]*b+fs[o+N]*g+fs[o+N+1]*d,H=(z?mh:mu)[i];
   D[11]++;D[12]+=S;D[13]+=H;D[14]+=S*S;D[15]+=H*H;D[16]+=S*H
  }
  const n=D[0];if(n<.12*list.length)return -1;
  const like=(k,n)=>{const x=D[k+2]-D[k]*D[k]/n,y=D[k+3]-D[k+1]*D[k+1]/n;return (D[k+4]-D[k]*D[k+1]/n)/Math.sqrt(x*y+1e-9)};
  return (L.colour*like(1,n)+L.detail*like(6,n)+(D[11]?L.signed*like(12,D[11])*D[11]/n:0))/(L.colour+L.detail+L.signed)-100*Math.max(0,scale-1.03,.9-scale)**2
 };
 const apart=(a,b)=>Math.abs(((a-b)%(2*Math.PI)+3*Math.PI)%(2*Math.PI)-Math.PI),first=[],starts=[];
 for(let j=0;j<L.turns;j++)for(const scale of L.scales){const turn=j*2*Math.PI/L.turns;first.push([fit(0,0,[turn,scale,0,0]),turn,scale])}
 first.sort((a,b)=>b[0]-a[0]);
 for(const x of first){if(starts.every(y=>apart(x[1],y[1])>.12||Math.abs(x[2]-y[2])>.04))starts.push(x);if(starts.length>=L.keep)break}
 const polish=(p,level,size,most)=>{
  const unit=[.03*size,.02*size,.5*size,.5*size],cost=z=>{const v=p.map((x,i)=>x+z[i]*unit[i]);return L.shift*(v[2]*v[2]+v[3]*v[3])-fit(level,level,v)},best=markSearch(cost,most);
  return {value:-best.value,place:p.map((x,i)=>x+best.at[i]*unit[i])}
 };
 let found=starts.map(([,turn,scale])=>polish(polish([turn,scale,0,0],0,1,90).place,1,.5,90)).sort((a,b)=>b.value-a.value);
 found=found.slice(0,3).map(x=>polish(x.place,2,.25,90)).concat(found.slice(3)).sort((a,b)=>b.value-a.value);
 const {value,place}=found[0],other=found.find(x=>apart(x.place[0],place[0])>.06||Math.abs(x.place[1]-place[1])>.012),clear=other?value-other.value:1;
 // Where the middle of the disc lies from P, for sand on one side moves it.
 const [turn,scale,dx,dy]=place,x=-(Math.cos(turn)*dx+Math.sin(turn)*dy)/scale,y=(Math.sin(turn)*dx-Math.cos(turn)*dy)/scale,l=Math.sqrt(1-n[0]*n[0]),u=[l,-n[0]*n[1]/l,-n[0]*n[2]/l],v=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]];
 return {middle:P.map((p,i)=>p+x*u[i]+y*v[i]),scale:place[1],score:value,clear,turn:place[0],shift:[place[2],place[3]],sure:value>=L.score&&clear>=L.clear}
}
// Nelder and Mead's search for the lowest cost, from four steps of 1 about 0.
function markSearch(cost,most){
 const n=4,S=[[0,0,0,0],[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]].map(at=>({at,value:cost(at)}));
 for(let calls=5;calls<most;){
  S.sort((a,b)=>a.value-b.value);
  if(S[n].value-S[0].value<1e-4&&S.every(s=>s.at.every((v,i)=>Math.abs(v-S[0].at[i])<.03)))break;
  const mid=[0,1,2,3].map(i=>(S[0].at[i]+S[1].at[i]+S[2].at[i]+S[3].at[i])/4),go=k=>{const at=mid.map((v,i)=>v+k*(v-S[n].at[i]));calls++;return {at,value:cost(at)}},r=go(1);
  if(r.value<S[0].value){const e=go(2);S[n]=e.value<r.value?e:r}
  else if(r.value<S[n-1].value)S[n]=r;
  else{const c=r.value<S[n].value?go(.5):go(-.5);if(c.value<Math.min(r.value,S[n].value))S[n]=c;else for(let i=1;i<=n;i++){const at=S[i].at.map((v,j)=>(v+S[0].at[j])/2);S[i]={at,value:cost(at)};calls++}}
 }
 return S.sort((a,b)=>a.value-b.value)[0]
}
