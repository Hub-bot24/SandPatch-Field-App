'use strict';
// Finds how much of the ground is sand, at one value for each millimetre, from
// a small network trained on real patches with shadows of a phone, a hand and
// a body laid over them. It is told nothing about light: it learnt that the same
// sand looks blue-grey in the shade and white in the sun.
const sandNet={plan:[8,16,24,32,40],weights:null};
// A second one looks for sand blown over the road beside the patch, at one value
// for each 2 millimetres: where the patch itself is, and where such a film lies.
const filmNet={plan:[12,20,28,36],weights:null};
function loadSand({sizes,scales,data}){
 const raw=atob(data),out=new Float32Array(raw.length/2);let at=0;
 sizes.forEach((n,k)=>{for(const end=at+n;at<end;at++){const v=raw.charCodeAt(2*at)|raw.charCodeAt(2*at+1)<<8;out[at]=(v>32767?v-65536:v)*scales[k]}});
 return out
}
if(typeof sandWeights!=='undefined')sandNet.weights=loadSand(sandWeights);
if(typeof filmWeights!=='undefined')filmNet.weights=loadSand(filmWeights);
// The same sum as netConv in WebAssembly, several times quicker. A phone that
// can't run it (iPhones before iOS 16.4, Lockdown Mode) uses netConv's own loop.
let quickConv;
function startQuick(){
 try{
  const raw=atob(sandConv),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  return new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports
 }catch{return null}
}
function netQuick(x,W,H,cin,w,b,cout){
 if(quickConv===undefined)quickConv=startQuick();
 if(!quickConv)return null;
 try{
  const {memory,conv,base}=quickConv,n=W*H,P=W+2,at=base(),wAt=at+4*cin*P*(H+2),bAt=wAt+4*w.length,to=(bAt+4*cout+15)&~15,end=to+4*n*cout;
  if(end>memory.buffer.byteLength)memory.grow(Math.ceil((end-memory.buffer.byteLength)/65536));
  const all=new Float32Array(memory.buffer);
  all.fill(0,at/4,wAt/4);
  for(let c=0;c<cin;c++)for(let y=0;y<H;y++)all.set(x.subarray(c*n+y*W,c*n+y*W+W),at/4+c*P*(H+2)+(y+1)*P+1);
  all.set(w,wAt/4);all.set(b,bAt/4);
  conv(at,wAt,bAt,to,W,H,cin,cout);
  return all.slice(to/4,end/4)
 }catch{quickConv=null;return null}
}
function netConv(x,W,H,cin,w,b,cout){
 const quick=netQuick(x,W,H,cin,w,b,cout);if(quick)return quick;
 // 3 by 3, edges padded with zero, then everything below zero cut off
 const n=W*H,out=new Float32Array(n*cout),P=W+2,pad=new Float32Array(P*(H+2)*cin);
 for(let c=0;c<cin;c++)for(let y=0;y<H;y++)pad.set(x.subarray(c*n+y*W,c*n+y*W+W),c*P*(H+2)+(y+1)*P+1);
 for(let o=0;o<cout;o++){
  const to=out.subarray(o*n,o*n+n);to.fill(b[o]);
  for(let c=0;c<cin;c++){
   const k=9*(o*cin+c),a=w[k],d=w[k+1],e=w[k+2],f=w[k+3],g=w[k+4],h=w[k+5],l=w[k+6],m=w[k+7],q=w[k+8],s=c*P*(H+2);
   for(let y=0;y<H;y++){
    let i=s+y*P,t=y*W;
    for(const end=t+W;t<end;t++,i++)to[t]+=a*pad[i]+d*pad[i+1]+e*pad[i+2]+f*pad[i+P]+g*pad[i+P+1]+h*pad[i+P+2]+l*pad[i+2*P]+m*pad[i+2*P+1]+q*pad[i+2*P+2]
   }
  }
  for(let i=0;i<n;i++)if(to[i]<0)to[i]=0
 }
 return out
}
// The pictures that come out follow each other in one list.
function netRun({plan,weights:v},x,W,H,p,outs){
 let at=0;const take=n=>v.subarray(at,at+=n),keep=[];
 const layer=(x,W,H,i,o)=>{const w=take(9*i*o),b=take(o);return netConv(x,W,H,i,w,b,o)};
 plan.forEach((c,k)=>{
  if(k){
   const w=W/2,h=H/2,y=new Float32Array(w*h*p);
   for(let q=0;q<p;q++)for(let j=0;j<h;j++)for(let i=0;i<w;i++){const s=q*W*H+2*j*W+2*i;y[q*w*h+j*w+i]=(x[s]+x[s+1]+x[s+W]+x[s+W+1])/4}
   x=y;W=w;H=h
  }
  x=layer(x,W,H,p,c);x=layer(x,W,H,c,c);keep.push(x);p=c
 });
 for(let k=plan.length-2;k>=0;k--){
  const w=2*W,h=2*H,c=plan[k],y=new Float32Array(w*h*(p+c));
  for(let q=0;q<p;q++)for(let j=0;j<h;j++)for(let i=0;i<w;i++)y[q*w*h+j*w+i]=x[q*W*H+(j>>1)*W+(i>>1)];
  y.set(keep[k],p*w*h);x=layer(y,w,h,p+c,c);W=w;H=h;p=c
 }
 const w=take(p*outs),b=take(outs),n=W*H,out=new Float32Array(n*outs);
 for(let o=0;o<outs;o++)for(let i=0;i<n;i++){let s=b[o];for(let q=0;q<p;q++)s+=w[o*p+q]*x[q*n+i];out[o*n+i]=1/(1+Math.exp(-s))}
 return out
}
// `rect` is the ground laid out flat, N by N, half a millimetre to a pixel, as
// the camera took it. Anything with alpha below 255 is not ground.
function sandInput(rect,N){
 const W=N/2,n=W*W,x=new Float32Array(4*n),L=new Float32Array(3*n),light=new Float32Array(256);
 for(let i=0;i<256;i++)light[i]=(i/255)**2.2;
 for(let y=0;y<W;y++)for(let i=0;i<W;i++){
  let c=0,r=0,g=0,b=0;
  for(const s of [2*y*N+2*i,2*y*N+2*i+1,(2*y+1)*N+2*i,(2*y+1)*N+2*i+1])if(rect[4*s+3]===255){c++;r+=light[rect[4*s]];g+=light[rect[4*s+1]];b+=light[rect[4*s+2]]}
  const k=y*W+i;if(c<3)continue;x[3*n+k]=1;
  const f=v=>Math.log(Math.max(Math.pow(v/c,1/2.2),.02))*2.2;L[k]=f(r);L[n+k]=f(g);L[2*n+k]=f(b)
 }
 const a=[],t=[];for(let k=0;k<n;k+=3)if(x[3*n+k]){a.push((L[k]+2*L[n+k]+L[2*n+k])/4);t.push(L[2*n+k]-L[k])}
 if(a.length<500)return null;
 const ma=med(a),mt=med(t);
 for(let k=0;k<n;k++)if(x[3*n+k]){x[k]=((L[k]+2*L[n+k]+L[2*n+k])/4-ma)*.7;x[n+k]=L[2*n+k]-L[k]-mt;x[2*n+k]=(2*L[n+k]-L[k]-L[2*n+k])*1.5}
 return x
}
function sandCover(rect,N){
 const x=sandInput(rect,N);return x&&netRun(sandNet,x,N/2,N/2,4,1)
}
// The first one's sand and, from it, where the second one sees a film.
function sandLook(rect,N){
 const x=sandInput(rect,N);if(!x)return null;
 const cover=netRun(sandNet,x,N/2,N/2,4,1);return {cover,...(filmNet.weights?sandFilm(x,cover,N/2):{})}
}
// Goes on from what the first one found, so shade is out of it already: its
// sand and the light of all four millimetres in each step of 2 mm.
function sandFilm(x,cover,W){
 const w=W/2,n=w*w,y=new Float32Array(9*n);
 for(let j=0;j<w;j++)for(let i=0;i<w;i++){
  const s=2*j*W+2*i,at=[s,s+1,s+W,s+W+1],k=j*w+i;if(at.some(q=>!x[3*W*W+q]))continue;
  at.forEach((q,c)=>{y[c*n+k]=clamp(Math.log(cover[q]/(1-cover[q])),-6,6)/3;y[(4+c)*n+k]=x[q]});y[8*n+k]=1
 }
 const out=netRun(filmNet,y,w,w,9,2);
 // Nothing is known where the photo or the ground ends.
 for(let k=0;k<n;k++)if(!y[8*n+k])out[k]=out[n+k]=0;
 return {inside:out.subarray(0,n),film:out.subarray(n)}
}
