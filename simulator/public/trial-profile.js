import {METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
import {GRADIENT_MULTIPLIER} from './gradient.js?v=real-grade1';
import {gradientColor} from './gradient-colors.js?v=0.1.0-alpha.3-outland';
const profiles=new WeakMap();
export function trialProfileData(segment){
 if(profiles.has(segment))return profiles.get(segment);
 const points=segment.points??[],samples=[];let distance=0;
 const stride=Math.max(1,Math.ceil(points.length/500));
 for(let i=0;i<points.length;i++){
  if(i)distance+=Math.hypot(points[i][0]-points[i-1][0],points[i][2]-points[i-1][2])*M;
  if(i%stride===0||i===points.length-1)samples.push([distance,points[i][1]*M]);
 }
 const heights=samples.map(p=>p[1]),minimum=heights.length?Math.min(...heights):0,maximum=heights.length?Math.max(...heights):0;
 const result={samples,distance,minimum,maximum};profiles.set(segment,result);return result;
}
export function trialProgress(segment,progress){
 const distance=Math.max(0,Number.isFinite(segment.distance)?segment.distance:trialProfileData(segment).distance);
 const done=Math.max(0,Math.min(distance,Number.isFinite(progress)?progress:0));
 return {fraction:distance?done/distance:0,remaining:distance-done};
}
export function drawTrialProfile(canvas,segment,progress){
 if(!canvas)return;
 const {width,height}=canvas.getBoundingClientRect();if(!width||!height)return;
 const ratio=Math.min(2,globalThis.devicePixelRatio||1);canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
 const c=canvas.getContext('2d');if(!c)return;c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,width,height);
 const data=trialProfileData(segment),{fraction,remaining}=trialProgress(segment,progress),padding=5,range=Math.max(1,data.maximum-data.minimum);
 const x=d=>padding+d/(data.distance||1)*(width-padding*2),y=e=>height-padding-(e-data.minimum)/range*(height-padding*2);
 c.fillStyle='#192a25';c.fillRect(0,0,width,height);
 c.fillStyle='#c1e6c420';c.fillRect(0,0,x(fraction*data.distance),height);
 if(data.samples.length){
  const area=()=>{c.beginPath();c.moveTo(x(0),height);for(const [d,e]of data.samples)c.lineTo(x(d),y(e));c.lineTo(x(data.distance),height);c.closePath();};
  area();c.fillStyle='#8caa8750';c.fill();
  c.save();c.beginPath();c.rect(0,0,x(fraction*data.distance),height);c.clip();area();c.fillStyle='#b8d79970';c.fill();c.restore();
  c.lineWidth=2;c.lineJoin='round';
  for(let i=1;i<data.samples.length;i++){
   const a=data.samples[i-1],b=data.samples[i],run=b[0]-a[0];
   c.strokeStyle=gradientColor(run>0?(b[1]-a[1])/run*100*GRADIENT_MULTIPLIER:0);
   c.beginPath();c.moveTo(x(a[0]),y(a[1]));c.lineTo(x(b[0]),y(b[1]));c.stroke();
  }
 }
 const marker=x(fraction*data.distance);c.strokeStyle='#fff5cb';c.lineWidth=2;c.beginPath();c.moveTo(marker,0);c.lineTo(marker,height);c.stroke();
 canvas.setAttribute('aria-label','Elevation profile, '+(remaining/1000).toFixed(2)+' km remaining');
}
