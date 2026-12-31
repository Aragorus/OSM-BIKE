import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
const compiled=new WeakMap();
const gap=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));
export function angleBetween(a,b,t){return a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;}
function motion(length,speed,acceleration,depart,arrive){
 const count=Number(depart)+Number(arrive),v=count?Math.min(speed,Math.sqrt(2*acceleration*length/count)):speed;
 const up=depart?v/acceleration:0,down=arrive?v/acceleration:0,upDistance=up*v/2,downDistance=down*v/2,cruise=Math.max(0,length-upDistance-downDistance)/v;
 return {duration:up+cruise+down,distanceAt(t){t=Math.max(0,Math.min(up+cruise+down,t));if(t<up)return acceleration*t*t/2;if(t<up+cruise)return upDistance+(t-up)*v;const left=up+cruise+down-t;return length-acceleration*left*left/2;}};
}
export function compileShipRoute(route){
 if(compiled.has(route))return compiled.get(route);
 const phases=[],nodes=route.nodes,ports=new Map(route.ports.map(p=>[p.id,p]));
 if(nodes.length<2||!nodes[0].portId)throw Error('A ship route must begin at a dock.');
 let points=[nodes[0].point],mapId=nodes[0].mapId,fromPort=nodes[0].portId;
 const dock=node=>phases.push({type:'dock',mapId:node.mapId,port:ports.get(node.portId),position:node.point,rotation:ports.get(node.portId).rotation,duration:node.delay*1000});
 const sail=(toPort=null)=>{if(points.length>1&&gap(points[0],points.at(-1))>.01){const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)),false,'centripetal');curve.arcLengthDivisions=Math.max(200,points.length*30);const length=curve.getLength(),profile=motion(length,route.speed??30,route.acceleration??1,Boolean(fromPort),Boolean(toPort));phases.push({type:'sail',mapId,curve,length,profile,fromPort:ports.get(fromPort),toPort:ports.get(toPort),duration:profile.duration*1000});}points=[];fromPort=null;};
 dock(nodes[0]);
 for(let i=1;i<=nodes.length;i++){
  const previous=nodes[i-1],node=nodes[i%nodes.length];
  if(previous.teleport||previous.mapId!==node.mapId){sail();points=[node.point];mapId=node.mapId;}
  else points.push(node.point);
  if(node.portId){sail(node.portId);if(i<nodes.length)dock(node);points=[node.point];mapId=node.mapId;fromPort=node.portId;}
 }
 const waits=phases.filter(p=>p.type==='dock').reduce((s,p)=>s+p.duration,0),sailing=phases.filter(p=>p.type==='sail').reduce((s,p)=>s+p.duration,0);
 if(route.period<=waits||sailing<=0)throw Error('Invalid ship timetable.');
 let time=0;for(const phase of phases){if(phase.type==='sail')phase.duration*=((route.period-waits)/sailing);phase.start=time;time+=phase.duration;phase.end=time;}
 phases.at(-1).end=route.period;
 const result={route,phases,ports};compiled.set(route,result);return result;
}
export function sampleShip(route,time){
 const {phases}=compileShipRoute(route),clock=time+(route.offset??0),cycle=Math.floor(clock/route.period),t=((clock%route.period)+route.period)%route.period;
 const index=Math.max(0,phases.findIndex(p=>t>=p.start&&t<p.end)),phase=phases[index];
 let position,rotation;
 if(phase.type==='dock'){position=phase.position;rotation=phase.rotation;}
 else{
  const elapsed=(t-phase.start)/phase.duration*phase.profile.duration,u=Math.max(0,Math.min(1,phase.profile.distanceAt(elapsed)/phase.length));
  const point=phase.curve.getPointAt(u),tangent=phase.curve.getTangentAt(u);position=point.toArray();rotation=Math.atan2(tangent.x,tangent.z)+Math.PI/2;
  if(phase.fromPort&&u<.08)rotation=angleBetween(phase.fromPort.rotation,rotation,u/.08);
  if(phase.toPort&&u>.92)rotation=angleBetween(rotation,phase.toPort.rotation,(u-.92)/.08);
 }
 let next,arrivesIn=0;
 for(let offset=1;offset<=phases.length;offset++){const candidate=phases[(index+offset)%phases.length];if(candidate.type==='dock'){next=candidate.port;arrivesIn=((candidate.start-t)%route.period+route.period)%route.period;break;}}
 return {id:route.id,route,mapId:phase.mapId,position:[...position],rotation,phase:index,cycle,docked:phase.type==='dock',port:phase.port??null,nextPort:next,remaining:(phase.end-t)/1000,arrivesIn:arrivesIn/1000};
}
export function shipMatrix(frame,origin={x:0,z:0}){return new THREE.Matrix4().makeRotationY(frame.rotation).setPosition(frame.position[0]-origin.x,frame.position[1],frame.position[2]-origin.z);}
export function carryShipPassenger(previous,next,point,origin={x:0,z:0}){return new THREE.Vector3(point.x+origin.x,point.y,point.z+origin.z).applyMatrix4(previous.clone().invert()).applyMatrix4(next).sub(new THREE.Vector3(origin.x,0,origin.z));}
