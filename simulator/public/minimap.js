// WoW X points north and Y west; the scene uses z=X, x=Y.
import {visibleTraceBlocks} from './trace-display.js?v=0.1.0-alpha.3-outland';
// Rotate north-up map coordinates so the bicycle always points up.
export function mapPoint(x,z,playerX,playerZ,heading,pixelsPerUnit){
  const a=heading-Math.PI,c=Math.cos(a),s=Math.sin(a),east=(playerX-x)*pixelsPerUnit,south=(playerZ-z)*pixelsPerUnit;
  return{x:east*c-south*s,y:east*s+south*c};
}
export function compassPoints(heading,radius){
  const a=heading-Math.PI,c=Math.cos(a),s=Math.sin(a);
  return[{name:'N',x:0,y:-radius},{name:'E',x:radius,y:0},{name:'S',x:0,y:radius},{name:'W',x:-radius,y:0}].map(p=>({...p,x:p.x*c-p.y*s,y:p.x*s+p.y*c}));
}

const boundsByNetwork=new WeakMap();
export function drawNetwork(c,network,x,z,scale,{radius:pixels=72,width=1.25,nodes=true}={}){
  if(!network)return;
  let edges=boundsByNetwork.get(network);
  if(!edges){
    edges=network.edges.map(([, ,points])=>{
      let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
      for(const [px,,pz] of points){
        minX=Math.min(minX,px);maxX=Math.max(maxX,px);
        minZ=Math.min(minZ,pz);maxZ=Math.max(maxZ,pz);
      }
      return {points,minX,minZ,maxX,maxZ};
    });
    boundsByNetwork.set(network,edges);
  }
  const radius=pixels/scale;
  c.strokeStyle='#fff';c.lineWidth=width;c.beginPath();
  for(const {points,minX,minZ,maxX,maxZ} of edges){
    if(maxX<x-radius||minX>x+radius||maxZ<z-radius||minZ>z+radius)continue;
    points.forEach(([px,,pz],i)=>c[i?'lineTo':'moveTo']((x-px)*scale,(z-pz)*scale));
  }
  c.stroke();
  c.fillStyle='#fff';c.beginPath();
  for(const [px,,pz] of network.nodes){
    if(Math.abs(x-px)>radius||Math.abs(z-pz)>radius)continue;
    const dx=(x-px)*scale,dy=(z-pz)*scale;
    c.moveTo(dx+2,dy);c.arc(dx,dy,2,0,Math.PI*2);
  }
  c.fill();
}

export function drawSessionTrace(c,points,x,z,scale,{live=true,livePoint=[x,z],radius=72/scale}={}){
  if(!points?.length)return;
  c.strokeStyle='#ff4149';c.lineWidth=2;c.beginPath();
  for(const block of visibleTraceBlocks(points,x,z,radius))block.points.forEach(([,px,,pz],i)=>c[i?'lineTo':'moveTo']((x-px)*scale,(z-pz)*scale));
  if(live){const last=points.at(-1);c.moveTo((x-last[1])*scale,(z-last[3])*scale);c.lineTo((x-livePoint[0])*scale,(z-livePoint[1])*scale);}c.stroke();
}

export function drawPlayerArrow(context,x,y,color,rotation=0){
  context.save();
  context.translate(x,y);
  if(rotation)context.rotate(rotation);
  context.fillStyle=color;
  context.strokeStyle='#19291f';
  context.lineWidth=1.5;
  context.beginPath();
  context.moveTo(0,-7);
  context.lineTo(5,6);
  context.lineTo(0,3);
  context.lineTo(-5,6);
  context.closePath();
  context.fill();
  context.stroke();
  context.restore();
}
