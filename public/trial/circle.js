'use strict';
// The app's own camera with a thin circle on it, so the patch is framed with
// road all the way round. A web page cannot draw on the phone's own camera, so
// this is a second way in: one tap takes one photo, which is then measured and
// kept exactly like a photo from the phone's camera.
// Share of the picture's short side inside the circle. It leaves 8% of road on
// each side; readings were steady from 6%.
const circleShare=.84;
let circleRetry=false;
const circleCan=()=>!!navigator.mediaDevices?.getUserMedia;
const circleBox=$('circleCam');
// The video is shown whole, never cropped, so the circle is worked out from
// the part of the screen the picture really covers.
function circleDraw(){
 const v=$('circleVideo'),ring=$('circleRing');
 if(!v.videoWidth||!v.clientWidth)return;
 const k=Math.min(v.clientWidth/v.videoWidth,v.clientHeight/v.videoHeight),r=Math.min(v.videoWidth,v.videoHeight)*k*circleShare/2;
 for(const c of ring.children)c.setAttribute('r',r.toFixed(1))
}
function circleSay(text,ready){$('circleText').textContent=text;$('circleTake').disabled=!ready}
// Average light, and how much fine detail there is: the sharpest of a few
// frames is the one with the least shake.
function circleDetail(canvas){
 const n=480,w=Math.min(n,canvas.width),h=Math.min(n,canvas.height),d=canvas.getContext('2d').getImageData(canvas.width-w>>1,canvas.height-h>>1,w,h).data;
 let light=0,detail=0;
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
  const i=4*(y*w+x)+1,e=4*d[i]-d[i-4]-d[i+4]-d[i-4*w]-d[i+4*w];
  light+=d[i];detail+=e*e
 }
 const all=(w-2)*(h-2);
 return {light:light/all,detail:detail/all}
}
function circleGrab(video){
 const w=video.videoWidth,h=video.videoHeight;
 if(!w||!h)throw Error('resolution');
 const canvas=canvasFor(w,h);canvas.getContext('2d',{willReadFrequently:true}).drawImage(video,0,0);
 return {canvas,...circleDetail(canvas)}
}
// Any way out without a photo leads back to the saved screen, when it was opened
// from there.
function circleBack(){if(outBack&&recordId&&!busy&&!outcome.open)outcome.showModal();outBack=false}
// Opens it like Measure patch does. From the saved screen outBack is set first.
function openCircle(){
 if(busy)return toast('Wait for the current scan to finish.');
 replace(()=>stoneFirst(circleShot))
}
async function circleShot(){
 if(busy||captureSession||!routeCanStart())return;
 circleRetry=false;rulerNext=false;
 if(!circleCan()){toast('This phone shows no camera here. Use its own camera.');return openPhone()}
 // As the open camera of this app it also holds back updates and questions,
 // and it is closed when the app goes to the background.
 const s={video:$('circleVideo'),circle:true,abort:()=>{removeEventListener('resize',circleDraw);if(circleBox.open)circleBox.close();if(!s.done)circleBack()}};
 captureSession=s;circleBox.showModal();circleSay('Starting the camera…');
 addEventListener('resize',circleDraw);
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}}});
  if(s.cancelled)return stream.getTracks().forEach(t=>t.stop());
  s.stream=stream;s.track=stream.getVideoTracks()[0];s.video.srcObject=stream;
  await s.video.play();alive(s);await newFrame(s);alive(s);
  if(s.track.getSettings?.().facingMode==='user')throw Error('front');
  s.track.onended=()=>{if(!s.cancelled&&s.stream)circleFailed(s,Error('ended'))};
  s.video.onresize=circleDraw;circleDraw();
  try{navigator.wakeLock?.request('screen').then(lock=>{if(s.cancelled)lock.release();else s.awake=lock},()=>{})}catch{}
  circleSay('Keep all the sand inside the circle',true)
 }catch(e){if(!s.cancelled)circleFailed(s,e)}
}
// The phone's own camera always works, so any trouble here leads to it. It has
// to be opened by a tap.
function circleFailed(s,e){
 console.error('Circle camera',e);s.done=true;endCapture(s);
 displayOutcome('retry','Use the phone\'s camera',e.name==='NotAllowedError'?'The camera was not allowed here. The phone\'s own camera still works.':'The camera with the circle did not start. The phone\'s own camera still works.','Open the camera',()=>{rulerNext=false;openPhone()});
 $('outSecondary').hidden=true
}
async function circleTake(){
 const s=captureSession;
 if(!s?.circle||!s.stream||s.taking)return;
 s.taking=true;circleSay('Hold still…');
 let best=null;
 try{
  for(let i=0;i<5;i++){
   await newFrame(s);alive(s);
   const shot=circleGrab(s.video);
   if(!best||shot.detail>best.detail){if(best)best.canvas.width=0;best=shot}else shot.canvas.width=0
  }
  // Safari can show a black picture although the camera says it is running.
  if(best.light<4)throw Error('black');
  const w=best.canvas.width,h=best.canvas.height,file=await photoFrom(best.canvas,.95);
  alive(s);if(!file)throw Error('encode');
  const set=s.track.getSettings?.()||{},camera={name:s.track.label||'',width:w,height:h,...(set.zoom?{zoom:set.zoom}:{})};
  best.canvas.width=0;s.done=true;outBack=false;endCapture(s);
  await phoneShot(file,null,camera)
 }catch(e){if(best)best.canvas.width=0;if(!s.cancelled)circleFailed(s,e)}
}
on('circleTake',circleTake);
// The position that was chosen is kept for the next photo.
on('circleClose',()=>endCapture());
// A small second choice on the start screen. The big button stays the phone's camera.
on('circleStart',openCircle);$('circleStart').hidden=!circleCan();
on('circleNative',()=>{if(captureSession)captureSession.done=true;endCapture();rulerNext=false;openPhone()});
circleBox.addEventListener('cancel',e=>{e.preventDefault();endCapture()});
