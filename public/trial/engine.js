'use strict';
// Math.hypot does the same and is several times slower on a phone.
const hypot=(a,b,c=0)=>Math.sqrt(a*a+b*b+c*c);
const dist=(a,b)=>hypot(b[0]-a[0],b[1]-a[1]), clamp=(x,l,h)=>Math.max(l,Math.min(h,x)), med=a=>a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)], polar=(o,r,t)=>[o[0]+r*Math.cos(t),o[1]+r*Math.sin(t)];
function solve(A){
 let n=A.length;
 for(let j=0;j<n;j++){
  let k=j;for(let i=j+1;i<n;i++)if(Math.abs(A[i][j])>Math.abs(A[k][j]))k=i;
  [A[k],A[j]]=[A[j],A[k]];
  let q=A[j][j];if(Math.abs(q)<1e-10)return null;
  for(let i=j;i<=n;i++)A[j][i]/=q;
  for(let r=0;r<n;r++)if(r!==j){let v=A[r][j];for(let i=j;i<=n;i++)A[r][i]-=v*A[j][i]}
 }
 return A.map(a=>a[n])
}
function mapping(from,to){
 let A=[];from.forEach(([x,y],i)=>{let [u,v]=to[i];A.push([x,y,1,0,0,0,-x*u,-y*u,u],[0,0,0,x,y,1,-x*v,-y*v,v])});
 let a=solve(A);if(!a)return null;
 return ([x,y])=>{let w=a[6]*x+a[7]*y+1;return [(a[0]*x+a[1]*y+a[2])/w,(a[3]*x+a[4]*y+a[5])/w]}
}
function marker(gray,w,h){
 const found=[];
 const n=w*h, queue=new Int32Array(n),local=blur(gray,w,h,Math.round(Math.min(w,h)*.04));
 for(let threshold of [78,125,-1]){
 let seen=new Uint8Array(n),dark=i=>threshold<0?gray[i]<local[i]*.58:gray[i]<threshold;
 for(let i=0;i<n;i++){
  if(seen[i]||!dark(i))continue;
  let l=0,m=1;queue[0]=i;seen[i]=1;let x0=w,x1=0,y0=h,y1=0;
  while(l<m){
   let a=queue[l++],x=a%w,y=(a/w)|0;x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
   for(let j of [a-1,a+1,a-w,a+w])if(j>=0&&j<n&&!seen[j]&&dark(j)){seen[j]=1;queue[m++]=j}
  }
  if(Math.min(x1-x0,y1-y0)<36||x0<2||x1>w-3||y0<2||y1>h-3||m>n*.34||m<.12*(x1-x0)*(y1-y0))continue;
  let center=[(x0+x1)/2,(y0+y1)/2],far=(o,f)=>{let max=-Infinity,pt;
   for(let j=0;j<m;j++){let x=queue[j]%w,y=(queue[j]/w)|0,v=f?f(x,y):(x-o[0])**2+(y-o[1])**2;if(v>max){max=v;pt=[x,y]}}return pt};
  let a=far(center),b=far(a),cross=(x,y)=>(x-a[0])*(b[1]-a[1])-(y-a[1])*(b[0]-a[0]);
  let corners=[a,far(null,cross),b,far(null,(x,y)=>-cross(x,y))],sizes=corners.map((x,i)=>dist(x,corners[(i+1)%4]));
  if(Math.min(...sizes)<35||Math.max(...sizes)>1.65*Math.min(...sizes))continue;
  let transform=mapping([[0,0],[100,0],[100,100],[0,100]],corners);if(!transform)continue;
  let white=[],black=[],checks=[];
  for(let u=-1;u<=20;u++)for(let v=-1;v<=20;v++){
   let [x,y]=transform([u*5+2.5,v*5+2.5]),r=Math.max(Math.abs(u-9.5),Math.abs(v-9.5));
   if(x<0||x>=w-1||y<0||y>=h-1)continue;
   let val=gray[Math.round(y)*w+Math.round(x)],k=r<3||r>=7&&r<10;
   (k?black:white).push(val);checks.push([k,val])
  }
  let mid=(med(white)+med(black))/2;
  if(med(white)-med(black)>55&&checks.filter(([k,v])=>k===(v<mid)).length>checks.length*.93){
    const point=transform([50,50]);
    // The compact target has a white centre surrounded by a second black ring.
    const sample=(x,y)=>{const [u,v]=transform([x,y]);return gray[Math.round(v)*w+Math.round(u)]};
    const hole=[48,50,52].flatMap(x=>[48,50,52].map(y=>sample(x,y))).filter(v=>v>mid).length;
    const ring=[[40,50],[60,50],[50,40],[50,60]].every(([x,y])=>sample(x,y)<mid);
    const pocket=hole>=8&&ring;
    if(!found.some(t=>dist(t.point,point)<10))found.push({point,corners,pocket});
    if(found.length>8)return found
  }
 }
 }return found
}
function blur(src,w,h,r){
 let stride=w+1,sum=new Float64Array(stride*(h+1)),out=new Float32Array(w*h);
 for(let y=0;y<h;y++){let line=0;for(let x=0;x<w;x++){line+=src[y*w+x];sum[(y+1)*stride+x+1]=line+sum[y*stride+x+1]}}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 let l=Math.max(x-r,0),a=Math.max(y-r,0),b=Math.min(h,y+r+1),c=Math.min(w,x+r+1);
 out[y*w+x]=(sum[b*stride+c]-sum[b*stride+l]-sum[a*stride+c]+sum[a*stride+l])/((c-l)*(b-a))}
 return out
}
function detect(data,w,h,seed,mode='auto'){
 const n=w*h,short=Math.min(w,h),gray=new Float32Array(n),raw=new Float32Array(n);
 for(let i=0;i<n;i++)gray[i]=(data[4*i]+2*data[i*4+1]+data[i*4+2])/4;
 const tag=null,light=blur(gray,w,h,Math.round(short*.12)),g=blur(gray,w,h,Math.max(1,Math.round(short*.002)));
 let peak=0;for(let i=0;i<n;i++)peak=Math.max(peak,light[i]);
 let shadow=mode==='shade'?1:mode==='flat'?0:.8;
 for(let i=w+1;i<n-w-1;i++){
 let v=g[i],texture=(Math.abs(g[i+1]-g[i-1])+Math.abs(g[i-w]-g[i+w]))/(v+20),
 blue=(data[i*4+2]-data[i*4])/(v+20), l=light[i];
 let brightness=v/(peak+1),relative=(v+1)/(l+1);
 let pale=clamp((brightness-.55)*3.5,0,1);
 let shade=clamp((relative-.81)*3.3,0,1)*clamp((v-38)/55,0,1);
 raw[i]=Math.max(pale,shade*shadow,clamp((blue-.12)*4,0,1)*shadow*clamp((v-30)/40,0,1))*clamp(1.25-6*texture,0,1)*clamp(1.6+4*blue,0,1)
 }
 const deviations=new Float32Array(n);
 for(let i=0;i<n;i++)deviations[i]=Math.min(.25,Math.abs(gray[i]-g[i])/(g[i]+12));
 let detail=blur(deviations,w,h,Math.round(short*.014));
 let noise=med(Array.from({length:2200},(_,i)=>detail[Math.floor(i*n/2200)]));
 for(let i=0;i<n;i++){
 let smooth=clamp(1.25-detail[i]/Math.max(.022,Math.min(.068,noise*.83)),0,1);
 let v=gray[i],blue=(data[4*i+2]-data[4*i])/(v+5);
 raw[i]=clamp(.4*raw[i]+.75*smooth*clamp((v-24)/40,0,1)*clamp(1.4+4*blue,0,1),0,1)
 }
 const score=blur(raw,w,h,Math.max(3,Math.round(short*.021)));
 if(tag){let mid=tag.reduce((a,p)=>[a[0]+p[0]/4,a[1]+p[1]/4],[0,0]),r=dist(tag[0],tag[2])*.62;for(let i=0;i<n;i++)if(hypot(i%w-mid[0],(i/w|0)-mid[1])<r)score[i]=0}
 let center=seed||[w/2,h/2],base=short*.23;
 if(!seed){
 let best=0,t=blur(score,w,h,Math.round(short*.17));
 for(let i=0;i<n;i+=3){let x=i%w,y=i/w|0,s=t[i]-.45*hypot(x/w-.5,y/h-.5);
 if(s>best){best=s;center=[x,y]}}
 }
 if(!seed)for(let j=0;j<4;j++){
 let sum=0,X=0,Y=0;
 for(let i=0;i<n;i+=4){let x=i%w,y=i/w|0,d=((x-center[0])**2+(y-center[1])**2)/short**2;if(d>.24)continue;
 let s=Math.max(0,score[i]-.38);sum+=s;X+=s*x;Y+=s*y}
 if(sum>0)center=[X/sum,Y/sum]
 }
 const at=([x,y])=>x<0||y<0||x>=w||y>=h?0:score[(y|0)*w+(x|0)];
 let coverage=0,edges=[],spread=1;
 for(let pass=0;pass<6;pass++){
 let pts=[];for(let j=0;j<96;j++){
 let angle=j*Math.PI/48,best=.14,range=0;
 for(let r=short*.055;r<short*.62;r+=Math.max(1,short*.003)){
 let p=polar(center,r,angle);if(p[0]<3||p[0]>w-3||p[1]<3||p[1]>h-3)break;
 let gap=short*.027,pre=at(polar(center,r-gap,angle)),after=at(polar(center,r+gap,angle)),s=(pre-after)+.17*pre-(pass?.37:.09)*Math.abs(r-base)/base;
 if(s>best&&pre>.32&&after<.56&&p[0]>gap&&p[0]<w-gap&&p[1]>gap&&p[1]<h-gap){best=s;range=r}
 }
 if(range)pts.push([range,angle])
 }
 if(pts.length<14)break;
 if(pass===0)base=med(pts.map(p=>p[0]));
 let valid=pts.filter(p=>Math.abs(p[0]-base)<base*(pass<2?.72:.32));if(valid.length<12)break;
 let M=Array.from({length:3},()=>[0,0,0,0]);
 for(let [r,a] of valid){let row=[Math.cos(a),Math.sin(a),1,r];for(let j=0;j<3;j++)for(let k=0;k<4;k++)M[j][k]+=row[j]*row[k]}
 let fit=solve(M);if(!fit||fit[2]<short*.05||fit[2]>short*.6)break;
 center=[center[0]+fit[0],center[1]+fit[1]];base=fit[2];edges=valid;spread=med(valid.map(p=>Math.abs(p[0]-base)))/base;coverage=edges.length/96
 }
 let ring=Array.from({length:80},(_,i)=>polar(center,base*.72,i*.025*Math.PI)).map(([x,y])=>light[(y|0)*w+(x|0)]||0).sort((a,b)=>a-b);
 let mixed=ring[68]>ring[12]*1.43,cut=center[0]-base<1||center[1]-base<1||center[0]+base>w||center[1]+base>h;
 let good=coverage>.68&&spread<.093&&!cut&&ring[68]>30;
 let axes=[],weak=[];
 const quality=(r,a)=>{let g=0;for(let j=-3;j<=3;j++)g+=at(polar(center,r,a+j*.026));return g/7};
 for(let j=0;j<4;j++){
 let axis=[];
 for(let k=0;k<2;k++){
 let a=j*Math.PI/4+k*Math.PI,r0=base,max=-1,step=short*.028;
 for(let r=.76*base;r<=1.24*base;r+=.5){
 let score=quality(r-step,a)-quality(r+step,a)-.75*Math.abs(r-base)/base;
 if(score>max){max=score;r0=r}
 }
 if(max<.23||Math.abs(base-r0)>.165*base){weak.push(j*2+k);r0=base}
 if(!weak.includes(j*2+k)){
 let max=-1,edge=r0;
 const level=r=>{let arr=[];for(let i=-12;i<=12;i++){
 let [x,y]=polar(center,r,a+i*.006);arr.push(gray[Math.round(y)*w+Math.round(x)]||0)}
 return med(arr)};
 for(let r=r0-step*.72;r<=r0+step*.72;r+=.5){
 let c=(level(r-2)-level(r+2))/(level(r-2)+10)-.09*Math.abs(r-r0)/step;
 if(c>max){edge=r;max=c}}
 if(max>.16)r0=edge;
 }
 axis.push(polar(center,r0,a))
 }
 axes.push(axis)
 }
 if(weak.length>2||noise<.0002)good=false;
 return {tag,center,base,good,mixed,coverage,spread,cut,edges,axes,weak}
}
function toMM(m){
 if(m.frame?.valid&&m.frame.compact)return p=>p.map(x=>x/m.frame.pixelsPerMM);
 if(m.frame?.valid)return mapping(m.frame.corners,frameMM);
 if(m.tag)return mapping(m.tag,[[0,0],[100,0],[100,100],[0,100]]);
 if(!m.scale||!(m.mm>0))return null;let k=m.mm/dist(...m.scale);return p=>[p[0]*k,p[1]*k]
}
function gpsFromJPEG(buf){
 try{
 let v=new DataView(buf),p=2;if(v.getUint16(0)!==65496)return;
 while(p+12<v.byteLength&&v.getUint8(p)===255){
 let tag=v.getUint8(p+1),length=v.getUint16(p+2);if(length<2||tag===218)return;
 if(tag===225&&v.getUint32(p+4)===0x45786966){
 let off=p+10,le=v.getUint16(off)===0x4949,u=i=>v.getUint16(off+i,le),d=i=>v.getUint32(off+i,le);
 function find(pos,key){for(let i=0;i<Math.min(u(pos),512);i++){let x=pos+2+12*i;if(u(x)===key)return x+8}throw Error()}
 let gps=d(find(d(4),34853)),coord=k=>{let start=d(find(gps,k)),f=j=>d(start+j)/d(start+j+4),ref=String.fromCharCode(v.getUint8(off+find(gps,k-1)));if(!'NSEW'.includes(ref))throw Error();return (f(0)+f(8)/60+f(16)/3600)*('SW'.includes(ref)?-1:1)};
 let lat=coord(2),lon=coord(4);if(Math.abs(lat)<=90&&Math.abs(lon)<=180)return {lat,lon,source:'Photo EXIF'}
 }p+=2+length
 }
 }catch{}
}
