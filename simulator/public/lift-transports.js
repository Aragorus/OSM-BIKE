import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {LIFT_DEFINITIONS} from './lift-data.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT} from './units.js?v=0.1.0-alpha.3-outland';
const MAP_BASE=1600/3*32,CYCLE_MS=30000;
// Use one shared cycle for paired cars. Client tracks differ by at most 33 ms;
// normalized progress preserves their native stops and keeps opposite cars paired.
export function liftPosition(definition,time){
 const t=((time%CYCLE_MS)+CYCLE_MS)%CYCLE_MS/CYCLE_MS*definition.period,points=definition.points;
 let i=0;while(i+1<points.length&&points[i+1][0]<=t)i++;
 const a=points[i],b=points[Math.min(i+1,points.length-1)],f=b[0]===a[0]?0:(t-a[0])/(b[0]-a[0]);
 return {x:definition.position[0],y:definition.position[1]+a[3]+(b[3]-a[3])*f,z:definition.position[2]};
}
export class LiftTransports{
 constructor(origin,definitions=LIFT_DEFINITIONS){
  this.origin=origin;this.definitions=definitions;this.states=new Map();this.ray=new THREE.Raycaster();this.matrix=new THREE.Matrix4();
  for(const d of definitions){const matrix=new THREE.Matrix4().makeRotationY(d.orientation-Math.PI/2).setPosition(...d.position),p={type:'m2',file:d.model,id:d.id,transport:d.id,p:[MAP_BASE-d.position[0],d.position[1],MAP_BASE-d.position[2]],nativeMatrix:matrix.elements,s:1,r:[0,0,0]};this.states.set(d.id,{definition:d,placement:p,matrix,previous:matrix.clone()});}
 }
 placements(map){return [...this.states.values()].filter(s=>s.definition.map===map).map(s=>s.placement);}
 update(models,rider,{map=1,eyeHeight=0,grounded=false,time=Date.now()}={}){
  let passenger=null;
  if(grounded&&rider)for(const record of models.values())if(record.info.transport&&record.loaded&&!record.disposed){
   for(const mesh of record.collisionMeshes||[]){
    const box=mesh.userData.bounds,feet=rider.y-eyeHeight;if(rider.x<box.min.x||rider.x>box.max.x||rider.z<box.min.z||rider.z>box.max.z)continue;
    this.ray.set(new THREE.Vector3(rider.x,feet+.12,rider.z),new THREE.Vector3(0,-1,0));this.ray.far=.26;
    const hit=this.ray.intersectObject(mesh,false).find(h=>h.face.normal.y>.35&&Math.abs(h.point.y-feet)<.12);
    if(hit){passenger=this.states.get(mesh.userData.transport);break;}
   }
   if(passenger)break;
  }
  for(const state of this.states.values()){
   if(state.definition.map!==map)continue;state.previous.copy(state.matrix);const p=liftPosition(state.definition,time);state.matrix.makeRotationY(state.definition.orientation-Math.PI/2).setPosition(p.x,p.y,p.z);state.placement.p[1]=p.y;
  }
  for(const record of models.values())if(record.info.transport&&record.loaded&&!record.disposed){
   for(let i=0;i<record.placements.length;i++){
    const p=record.placements[i],state=this.states.get(p.transport);if(!state)continue;this.matrix.copy(state.matrix);this.matrix.elements[12]-=this.origin.x;this.matrix.elements[14]-=this.origin.z;
    for(const mesh of record.meshes)mesh.setMatrixAt(i,this.matrix);
    for(const mesh of record.colliderCache?.get(p.id)?.meshes||[]){mesh.matrixWorld.copy(this.matrix);mesh.matrixAutoUpdate=true;mesh.userData.transportDeltaY=state.matrix.elements[13]-state.previous.elements[13];mesh.userData.transportVerticalSpeed=(liftPosition(state.definition,time+20).y-state.matrix.elements[13])*50*METRES_PER_WORLD_UNIT;mesh.userData.bounds.copy(mesh.geometry.boundingBox).applyMatrix4(this.matrix);}
   }
   for(const mesh of record.meshes){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();}
  }
  if(passenger){const dy=passenger.matrix.elements[13]-passenger.previous.elements[13];rider.y+=dy;const p=liftPosition(passenger.definition,time),next=liftPosition(passenger.definition,time+20);return {id:passenger.definition.id,dy,verticalSpeed:(next.y-p.y)*50*METRES_PER_WORLD_UNIT};}
  return null;
 }
}
