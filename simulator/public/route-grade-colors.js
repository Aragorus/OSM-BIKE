import {gradientColor} from './gradient-colors.js?v=0.1.0-alpha.3-outland';
import {GRADIENT_MULTIPLIER} from './gradient.js?v=real-grade1';
export function routeGradeBands(points){
 const bands=[];let current;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i];
  if(!a?.every(Number.isFinite)||!b?.every(Number.isFinite)){current=null;continue;}
  const run=Math.hypot(b[0]-a[0],b[2]-a[2]);if(run<.001)continue;
  const color=gradientColor((b[1]-a[1])/run*100*GRADIENT_MULTIPLIER);
  if(current?.color===color)current.points.push(b);else{current={color,points:[a,b]};bands.push(current);}
 }
 return bands;
}
export function drawGradientRoad(context,points,project,width=3,dash=[]){
 context.save();context.lineWidth=width;context.lineJoin='round';context.lineCap='round';context.setLineDash(dash);
 for(const band of routeGradeBands(points)){
  context.strokeStyle=band.color;context.beginPath();band.points.forEach((point,i)=>{const [x,y]=project(point);i?context.lineTo(x,y):context.moveTo(x,y);});context.stroke();
 }
 context.restore();
}
