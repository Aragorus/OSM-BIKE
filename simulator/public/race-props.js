import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
const MAP_BASE=1600/3*32;
export const COURSE_BALES=Object.freeze([189810,202697,202698,202695]);
// Course coordinates and floor heights are native world units; heading uses
// Three.js yaw. Place native M2 geometry by its footprint centre and base.
export function courseBalePlacement({file=189810,id,x,y,z,heading=0,scale=1},definition){
  if(!COURSE_BALES.includes(file)||![id,x,y,z,heading,scale].every(Number.isFinite)||scale<=0)throw Error('Invalid course bale placement');
  const b=definition.bounds,cx=(b[0]+b[3])/2*scale,cz=-(b[1]+b[4])/2*scale,px=x-(cx*Math.cos(heading)+cz*Math.sin(heading)),pz=z-(-cx*Math.sin(heading)+cz*Math.cos(heading));
  return{type:'m2',file,id,p:[MAP_BASE-px,y-b[2]*scale,MAP_BASE-pz],r:[0,heading*180/Math.PI-90,0],s:scale};
}
// Simple wooden direction signs, with legible painted arrows. These are scene
// geometry; original hay-bale models/textures still stream through the relay.
export function createDirectionSign({x,y,z,heading=0,direction='right',scale=1},origin={x:0,z:0}){
  if(![x,y,z,heading,scale].every(Number.isFinite)||scale<=0||!['left','right','straight'].includes(direction))throw Error('Invalid direction sign');
  const root=new THREE.Group(),wood=new THREE.MeshStandardMaterial({color:0x765133,roughness:1}),paint=new THREE.MeshStandardMaterial({color:0xffdc72,roughness:.9,emissive:0x3b2d08,emissiveIntensity:.3}),post=new THREE.Mesh(new THREE.BoxGeometry(.1,1.7,.1),wood),board=new THREE.Mesh(new THREE.BoxGeometry(1.6,.9,.09),wood);
  post.position.y=.85;board.position.y=1.55;root.add(post,board);
  const shape=new THREE.Shape();shape.moveTo(-.6,-.13);shape.lineTo(.12,-.13);shape.lineTo(.12,-.32);shape.lineTo(.62,0);shape.lineTo(.12,.32);shape.lineTo(.12,.13);shape.lineTo(-.6,.13);shape.closePath();
  const arrow=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.015,bevelEnabled:true,bevelSegments:1,steps:1,bevelSize:.01,bevelThickness:.005}),paint);arrow.position.set(0,1.55,.052);arrow.rotation.z=direction==='left'?Math.PI:direction==='straight'?Math.PI/2:0;root.add(arrow);
  root.name='Course_'+direction+'_arrow';root.position.set(x-origin.x,y,z-origin.z);root.rotation.y=heading;root.scale.setScalar(worldUnits(scale));return root;
}
export function disposeDirectionSign(root){const geometries=new Set(),materials=new Set();root.traverse(node=>{if(node.isMesh){geometries.add(node.geometry);for(const m of Array.isArray(node.material)?node.material:[node.material])materials.add(m);}});for(const geometry of geometries)geometry.dispose();for(const material of materials)material.dispose();root.removeFromParent();}
