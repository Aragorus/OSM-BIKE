import {PlannerArtwork} from './planner-artwork.js?v=ride-balance1';
export function routeMapGeometry(points,width=640,height=340){
  const valid=[];let gap=false;for(const p of points||[]){if(!Number.isFinite(p.x)||!Number.isFinite(p.z)){gap=true;continue;}valid.push({...p,break:Boolean(p.break||gap||valid.length&&p.mapId!==valid.at(-1).mapId)});gap=false;}
  if(!valid.length)return null;
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;for(const p of valid){minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minZ=Math.min(minZ,p.z);maxZ=Math.max(maxZ,p.z);}
  const view={cx:(minX+maxX)/2,cz:(minZ+maxZ)/2,scale:Math.min((width-80)/Math.max(100,maxX-minX),(height-80)/Math.max(100,maxZ-minZ))};
  const project=p=>({x:width/2+(view.cx-p.x)*view.scale,y:height/2+(view.cz-p.z)*view.scale}),segments=[];let segment;
  for(const p of valid){if(!segment||p.break){segment=[];segments.push(segment);}segment.push(project(p));}
  return{view,segments,start:project(valid[0]),finish:project(valid.at(-1)),pointCount:valid.length};
}
export function drawRouteTrace(c,geometry,width=640,height=340){
  if(!geometry){c.fillStyle='#c9c8b1';c.font='16px system-ui';c.textAlign='center';c.fillText('No route positions recorded',width/2,height/2);c.textAlign='left';return;}
  const path=()=>{c.beginPath();for(const segment of geometry.segments)segment.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));};
  c.lineCap='round';c.lineJoin='round';path();c.strokeStyle='#07160f';c.lineWidth=7;c.stroke();path();c.strokeStyle='#f4d172';c.lineWidth=3;c.stroke();
  const {start,finish}=geometry;c.beginPath();c.arc(start.x,start.y,8,0,Math.PI*2);c.strokeStyle='#061b12';c.lineWidth=3;c.stroke();c.strokeStyle='#62e79b';c.lineWidth=3;c.stroke();c.fillStyle='#ef8585';c.strokeStyle='#07160f';c.lineWidth=2;c.beginPath();c.moveTo(finish.x,finish.y-5);c.lineTo(finish.x+5,finish.y);c.lineTo(finish.x,finish.y+5);c.lineTo(finish.x-5,finish.y);c.closePath();c.fill();c.stroke();
  c.font='13px system-ui';c.fillStyle='#fff0c9';c.fillText('N ↑',width-42,24);
}
export class RideRouteMap{
  constructor(canvas,points,mapId,{width=640,height=340}={}){this.width=width;this.height=height;this.canvas=canvas;this.points=points;this.mapId=mapId;this.geometry=routeMapGeometry(points.filter(p=>p.mapId==null||p.mapId===mapId),width,height);this.artwork=new PlannerArtwork({onChange:()=>this.draw(),fallbackLabel:'Map artwork unavailable · route trace shown'});this.draw();if(this.geometry)this.artwork.setMap(mapId);}
  setMap(mapId){this.mapId=mapId;this.geometry=routeMapGeometry(this.points.filter(p=>p.mapId==null||p.mapId===mapId),this.width,this.height);this.artwork.setMap(mapId);this.draw();}
  draw(){if(this.disposed)return;const c=this.canvas.getContext('2d');this.canvas.width=this.width*2;this.canvas.height=this.height*2;c.setTransform(2,0,0,2,0,0);c.fillStyle='#172f31';c.fillRect(0,0,this.width,this.height);if(this.geometry)this.artwork.draw(c,this.geometry.view,this.width,this.height);drawRouteTrace(c,this.geometry,this.width,this.height);}
  dispose(){this.disposed=true;this.artwork.dispose();}
}
