'use strict';
// Size of the photo from the floor inside the spreader's tube.
//
// Sand on the rim of the base hides its edge: the base looks small and the patch
// reads wide. In one photo that is the same as a lens that sees wider, so the top
// of the tube can't settle it without knowing the lens to within a few percent.
// The floor of the tube can. Its edge is a circle as wide as the hole, `lift` mm
// above the metal disc, so at the height of the base itself. Looking down the
// tube it is always partly in view, and no sand on the rim can cover it.
// It is only a faint line in the dark, so a small trained reader looks for it: for
// a middle and a radius it takes the light along lines out across that circle, in
// every direction, and says how much each looks like the corner between floor and
// wall. Trained on 14 photos of one spreader, tested on patches left out of it.
const floorLimits={radius:14.75,lift:2.7,first:10.6,step:.1,count:91,half:20,from:28,found:33,angles:72,off:1,tube:1.39,least:3.4,gap:3,score:4,apart:.045,above:[.014,.014,.025],under:-.03,sure:[[.015,.028],[.007,.016],[.007,.016]],top:[.15,.5,.5],lean:.01,loose:[.6,.035]};
const tubeFloor={
 nets:null,
 load(){
  if(this.nets)return this.nets;
  return this.nets=floorWeights.map(([a,b,c,d,t])=>({a:Float32Array.from(a),b,c,d:d[0],t:t[0],size:a.length/b.length}))
 }
};
// `at` is the light of the photo in 0 to 255, `hole` the radius of the tube's
// hole in pixels, `usual` the radius the top of the tube leads to expect.
// Returns the radius found in mm of the pose, 14.75 when its scale is right.
function floorSize(lin,w,h,P,n,f,rim,hole,usual){
 const L=floorLimits,nets=tubeFloor.load(),{half,count,angles}=L,width=2*half+1,px=f/norm(P);
 const project=X=>[w/2+f*X[0]/X[2],h/2+f*X[1]/X[2]],middle=project(P),reach=Math.floor(px*26);
 const x0=Math.max(0,Math.floor(middle[0])-reach),y0=Math.max(0,Math.floor(middle[1])-reach),W=Math.min(w,Math.floor(middle[0])+reach)-x0,H=Math.min(h,Math.floor(middle[1])+reach)-y0;
 if(px<L.least||W<60||H<60)return null;
 // Light on a log scale, hardly blurred.
 let g=new Float32Array(W*H);for(let y=0;y<H;y++)for(let x=0;x<W;x++)g[y*W+x]=Math.log(lin[(y0+y)*w+x0+x]/255+.0015);
 const sigma=.1*px,far=Math.floor(4*sigma+.5),kernel=[];for(let i=-far;i<=far;i++)kernel.push(Math.exp(-i*i/(2*sigma*sigma)));
 const total=kernel.reduce((a,b)=>a+b,0);
 for(const [along,W1,H1] of [[1,W,H],[W,H,W]]){
  const out=new Float32Array(W*H),across=along===1?W:1;
  for(let l=0;l<H1;l++)for(let i=0;i<W1;i++){let s=0;for(let k=-far;k<=far;k++){let j=i+k;if(j<0)j=-j-1;if(j>=W1)j=2*W1-1-j;s+=kernel[k+far]*g[l*across+j*along]}out[l*across+i*along]=s/total}
  g=out
 }
 const l=Math.sqrt(1-n[0]*n[0]),u=[(1-n[0]*n[0])/l,-n[0]*n[1]/l,-n[0]*n[2]/l],v=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]];
 const ways=Array.from({length:angles},(_,j)=>{const a=j*2*Math.PI/angles,c=Math.cos(a),s=Math.sin(a);return [0,1,2].map(i=>c*u[i]+s*v[i])}),clear=hole*.95-1;
 const light=new Float32Array(angles*count),seen=new Uint8Array(angles*count),mean=new Float32Array(count),open=new Uint8Array(count),feed=new Float32Array(nets[0].size);
 // How well a corner fits at every radius about one middle, `skip` directions apart.
 const look=(a,b,skip,some)=>{
  const C=P.map((p,i)=>p+L.lift*n[i]+a*u[i]+b*v[i]);
  for(let j=0;j<angles;j++)for(let k=0;k<count;k++){
   const r=L.first+k*L.step,d=ways[j],z=C[2]+r*d[2],X=w/2+f*(C[0]+r*d[0])/z,Y=h/2+f*(C[1]+r*d[1])/z,i=j*count+k;
   seen[i]=hypot(X-rim.x,Y-rim.y)<clear?1:0;if(!seen[i])continue;
   const x=clamp(X-x0,0,W-1.001),y=clamp(Y-y0,0,H-1.001),x1=Math.floor(x),y1=Math.floor(y),p=x-x1,q=y-y1,m=y1*W+x1;
   light[i]=(g[m]*(1-p)+g[m+1]*p)*(1-q)+(g[m+W]*(1-p)+g[m+W+1]*p)*q
  }
  const sum=nets.map(()=>new Float32Array(L.found)),used=new Float32Array(L.found);
  for(let j=0;j<angles;j+=skip){
   const A=(j+angles-1)%angles*count,B=j*count,D=(j+1)%angles*count;
   for(let k=0;k<count;k++){open[k]=seen[A+k]&seen[B+k]&seen[D+k];mean[k]=open[k]?(light[A+k]+light[B+k]+light[D+k])/3:0}
   for(let q=0;q<L.found;q+=some){
    const s=q+L.from-half;let ok=true;for(let k=half-8;k<half+6;k++)if(!open[s+k]){ok=false;break}
    if(!ok)continue;
    let c=0,m=0;for(let k=0;k<width;k++)if(open[s+k]){c++;m+=mean[s+k]}m/=c;
    let e=0;for(let k=0;k<width;k++)if(open[s+k])e+=(mean[s+k]-m)**2;e=Math.sqrt(e/c)+.03;
    for(let k=0;k<width;k++)feed[k]=open[s+k]?(mean[s+k]-m)/e:0;
    for(let k=0,i=width;k<width;k+=4)feed[i++]=open[s+k];
    used[q]+=skip;
    nets.forEach((net,z)=>{
     let out=net.d;const {a,b,c,size}=net;
     for(let i=0,at=0;i<b.length;i++){let t=b[i];for(let k=0;k<size;k++)t+=a[at++]*feed[k];if(t>0)out+=c[i]*t}
     sum[z][q]+=skip*Math.tanh(out)
    })
   }
  }
  return Array.from({length:L.found},(_,q)=>q%some?-99:nets.reduce((t,net,z)=>t+net.t*8*sum[z][q]/(used[q]+6),0)/nets.length-L.off*(a*a+b*b)-L.tube*(L.first+(L.from+q)*L.step-usual)**2)
 };
 let best={value:-99,a:0,b:0};
 // Every middle tried is kept: the radius is their mean, each by its weight.
 let tried=[];
 const from=(A,B,reach,step,skip,some)=>{
  best={value:-99};tried=[];
  for(let i=-reach;i<=reach;i++)for(let k=-reach;k<=reach;k++){
   const a=A+i*step,b=B+k*step,all=look(a,b,skip,some),value=Math.max(...all);tried.push({value,all});
   if(value>best.value)best={value,a,b,all}
  }
 };
 from(0,0,5,.4,3,2);from(best.a,best.b,2,.2,2,1);
 const all=look(best.a,best.b,1,1),at=all.indexOf(Math.max(...all)),peak=best.all.indexOf(best.value);
 let sum=0,weight=0,other=-99;
 for(const t of tried)t.all.forEach((s,i)=>{if(Math.abs(i-peak)<=7){const e=Math.exp(s-best.value);weight+=e;sum+=e*(L.first+(L.from+i)*L.step)}});
 all.forEach((s,i)=>{if(Math.abs(i-at)>5)other=Math.max(other,s)});
 return {radius:sum/weight,score:all[at],gap:all[at]-other,off:[best.a,best.b]}
}
