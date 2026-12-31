import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {SHIP_ROUTES} from './ship-data.js?v=0.1.0-alpha.3-outland';
import {sampleShip,shipMatrix,compileShipRoute} from './ship-route.js?v=0.1.0-alpha.3-outland';
import {worldUnits,METRES_PER_WORLD_UNIT} from './units.js?v=0.1.0-alpha.3-outland';
const MAP_BASE=1600/3*32;
export class ShipTransports{
 constructor(origin,routes=SHIP_ROUTES){
  this.origin=origin;this.routes=routes;this.states=new Map();this.passenger=null;this.hold=false;this.ray=new THREE.Raycaster();
  for(const route of routes){const frame=sampleShip(route,Date.now()),matrix=shipMatrix(frame),placement={type:'wmo',file:route.model,id:route.id,transport:route.id,p:[MAP_BASE-frame.position[0],frame.position[1],MAP_BASE-frame.position[2]],nativeMatrix:matrix.elements,r:[0,0,0],s:1,doodadSet:0};this.states.set(route.id,{route,frame,matrix,previous:matrix.clone(),placement});}
 }
 placements(map){return [...this.states.values()].filter(s=>s.frame.mapId===map).map(s=>s.placement);}
 deckReady(models,id){const s=this.states.get(id),record=models.get(String(s?.route.model));return Boolean(record?.loaded&&!record.disposed&&record.colliderCache?.get(id)?.meshes.length);}
 contact(models,rider,eyeHeight,id=null){
  for(const state of this.states.values()){
   if(id&&state.route.id!==id)continue;
   const record=models.get(String(state.route.model)),meshes=record?.colliderCache?.get(state.route.id)?.meshes;
   if(!record?.loaded||record.disposed||!meshes)continue;
   for(const mesh of meshes){const box=mesh.userData.bounds,feet=rider.y-eyeHeight;if(rider.x<box.min.x-.15||rider.x>box.max.x+.15||rider.z<box.min.z-.15||rider.z>box.max.z+.15)continue;
    this.ray.set(new THREE.Vector3(rider.x,feet+.2,rider.z),new THREE.Vector3(0,-1,0));this.ray.near=0;this.ray.far=.4;
    if(this.ray.intersectObject(mesh,false).some(hit=>hit.face.normal.y>.35&&Math.abs(hit.point.y-feet)<.2))return state;
   }
  }return null;
 }
 board(id,rider,{eyeHeight=0,models,mapId}={}){
  const state=this.states.get(id);if(this.passenger||!state?.frame.docked||state.frame.mapId!==mapId||!this.deckReady(models,id))return false;
  const quay=state.frame.port.quay;if(Math.hypot(rider.x+this.origin.x-quay[0],rider.z+this.origin.z-quay[2])>worldUnits(30)||Math.abs(rider.y-eyeHeight-quay[1])>worldUnits(3))return false;
  const local=new THREE.Vector3(...state.route.deck);local.y+=eyeHeight;
  this.passenger={id,local,boardedPort:state.frame.port};this.hold=false;this.placePassenger(state,rider);return true;
 }
 placePassenger(state,rider){rider.copy(this.passenger.local).applyMatrix4(state.matrix);rider.x-=this.origin.x;rider.z-=this.origin.z;}
 canDisembark(floorAt){if(!this.passenger)return false;const frame=this.states.get(this.passenger.id).frame;if(!frame.docked)return false;const q=frame.port.quay,h=floorAt(q[0]-this.origin.x,q[2]-this.origin.z,q[1]);return h!==null&&Math.abs(h-q[1])<=worldUnits(.3);}
 disembark(rider,{eyeHeight=0,floorAt=()=>null,recover=false}={}){
  if(!this.passenger)return null;const state=this.states.get(this.passenger.id),port=recover?this.passenger.boardedPort:state.frame.port;if(!port||!recover&&!state.frame.docked)return null;
  if(!recover&&!this.canDisembark(floorAt))return null;
  this.passenger=null;this.hold=false;rider.set(port.quay[0]-this.origin.x,port.quay[1]+eyeHeight,port.quay[2]-this.origin.z);return port;
 }
 reset(){this.passenger=null;this.hold=false;}
 step(models,rider,{mapId,eyeHeight=0,grounded=false,time=Date.now(),staticFloorAt=()=>null}={}){
  this.lastTime=time;let justBoarded=false;
  if(!this.passenger&&grounded&&rider){const state=this.contact(models,rider,eyeHeight);const land=state?staticFloorAt(rider.x,rider.z,rider.y-eyeHeight):null;if(state?.frame.docked&&state.frame.mapId===mapId&&(land===null||Math.abs(land-rider.y+eyeHeight)>worldUnits(.2))){this.passenger={id:state.route.id,local:new THREE.Vector3(rider.x+this.origin.x,rider.y,rider.z+this.origin.z).applyMatrix4(state.matrix.clone().invert()),boardedPort:state.frame.port};justBoarded=true;}}
  const passenger=this.passenger&&this.states.get(this.passenger.id);
  if(passenger&&!this.hold&&passenger.frame.docked&&grounded&&this.deckReady(models,passenger.route.id)){
   const local=new THREE.Vector3(rider.x+this.origin.x,rider.y,rider.z+this.origin.z).applyMatrix4(passenger.matrix.clone().invert()),land=staticFloorAt(rider.x,rider.z,rider.y-eyeHeight),walkedOntoPier=land!==null&&Math.abs(land-rider.y+eyeHeight)<=worldUnits(.2)&&local.distanceTo(this.passenger.local)>worldUnits(.002);
   if(!walkedOntoPier&&this.contact(models,rider,eyeHeight,passenger.route.id))this.passenger.local.copy(local);
   else{this.passenger=null;}
  }
  let previousFrame;
  for(const state of this.states.values()){
   const old=state.frame;state.previous.copy(state.matrix);state.frame=sampleShip(state.route,time);state.matrix.copy(shipMatrix(state.frame));
   state.placement.p=[MAP_BASE-state.frame.position[0],state.frame.position[1],MAP_BASE-state.frame.position[2]];
   if(this.passenger?.id===state.route.id)previousFrame=old;
  }
  this.syncModels(models,mapId);
  if(!this.passenger)return null;
  const state=this.states.get(this.passenger.id),departed=previousFrame?.docked&&!state.frame.docked;
  if(state.frame.mapId!==mapId)return {id:state.route.id,transfer:state,justBoarded,departed};
  this.placePassenger(state,rider);
  const next=sampleShip(state.route,time+20),nowPoint=this.passenger.local.clone().applyMatrix4(state.matrix),nextPoint=this.passenger.local.clone().applyMatrix4(shipMatrix(next));
  const velocity=next.mapId===state.frame.mapId?nextPoint.sub(nowPoint).multiplyScalar(50):new THREE.Vector3();
  return {id:state.route.id,ship:true,justBoarded,departed,frame:state.frame,dy:state.matrix.elements[13]-state.previous.elements[13],verticalSpeed:velocity.y*METRES_PER_WORLD_UNIT,vx:velocity.x,vz:velocity.z,headingDelta:previousFrame?Math.atan2(Math.sin(state.frame.rotation-previousFrame.rotation),Math.cos(state.frame.rotation-previousFrame.rotation)):0};
 }
 syncModels(models,mapId){
  for(const record of models.values())if(record.loaded&&!record.disposed){let changed=false;
   for(let i=0;i<record.placements.length;i++){
    const p=record.placements[i],state=this.states.get(p.transport);if(!state)continue;
    const matrix=state.matrix.clone();if(p.transportLocal)matrix.multiply(new THREE.Matrix4().fromArray(p.transportLocal));matrix.elements[12]-=this.origin.x;matrix.elements[14]-=this.origin.z;if(state.frame.mapId!==mapId)matrix.scale(new THREE.Vector3(0,0,0));
    for(const mesh of record.meshes)mesh.setMatrixAt(i,matrix);
    for(const mesh of record.colliderCache?.get(p.id)?.meshes??[]){mesh.matrixWorld.copy(matrix);mesh.userData.bounds.copy(mesh.geometry.boundingBox).applyMatrix4(matrix);if(state.frame.mapId!==mapId)mesh.userData.bounds.makeEmpty();mesh.userData.transportDeltaY=0;mesh.userData.transportVerticalSpeed=0;}
    changed=true;
   }
   if(changed)for(const mesh of record.meshes){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();}
  }
 }
 nearby(mapId,x,z,radius=worldUnits(110)){
  let nearest=null;
  for(const state of this.states.values())for(const port of state.route.ports){if(port.mapId!==mapId)continue;const distance=Math.hypot(port.quay[0]-x,port.quay[2]-z);if(distance>radius||nearest&&distance>=nearest.distance)continue;
   let arrival=state.frame.docked&&state.frame.port.id===port.id?0:null;
   if(arrival===null){const phase=compileShipRoute(state.route).phases.find(p=>p.type==='dock'&&p.port.id===port.id),time=((this.lastTime??Date.now())+(state.route.offset??0))%state.route.period;arrival=((phase.start-time+state.route.period)%state.route.period)/1000;}
   nearest={state,port,distance,arrival};
  }return nearest;
 }
}
