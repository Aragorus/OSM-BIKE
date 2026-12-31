import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
let pending;
export function loadRidingLods(signal){
  if(!pending)pending=Promise.all(['riding-lods.json','riding-lods.bin'].map(async file=>{
    const response=await fetchAsset(new URL('./models/'+file,import.meta.url).href,signal);
    if(!response.ok)throw Error('Riding LOD '+response.status);
    return file.endsWith('.json')?response.json():response.arrayBuffer();
  })).then(([manifest,buffer])=>{if(manifest.version!==1||manifest.bytes!==buffer.byteLength)throw Error('Invalid riding LOD data');return {manifest,buffer};}).catch(error=>{pending=null;throw error;});
  return pending;
}
export function applyRidingLods(gltf,lods,asset){
  const pairs=new Map();if(!lods)return pairs;const {manifest,buffer}=lods,parts=manifest.parts.filter(p=>p.asset===asset),planned=[];
  gltf.scene.traverse(mesh=>{
    if(!mesh.isMesh)return;const ref=gltf.parser.associations.get(mesh),part=parts.find(p=>p.meshIndex===ref?.meshes&&p.primitiveIndex===ref?.primitives);
    if(!part)return;const geometry=mesh.geometry;
    if(geometry.index?.count!==part.originalCount||geometry.attributes.position.count!==part.vertexCount)throw Error('Riding LOD does not match the source model');
    const read=row=>{if(row.byteOffset%4||row.count%3||row.byteOffset+row.count*4>buffer.byteLength)throw Error('Invalid riding LOD indices');const a=new Uint32Array(buffer,row.byteOffset,row.count);for(const i of a)if(i>=part.vertexCount)throw Error('Riding LOD index out of range');return part.vertexCount<=65535?Uint16Array.from(a):a;};
    planned.push({mesh,geometry,near:read(part.balanced),far:read(part.distant)});
  });
  // Validate everything before touching the source geometries.
  for(const {mesh,geometry,near,far} of planned){
    geometry.setIndex(new THREE.BufferAttribute(near,1));
    const distant=new THREE.BufferGeometry();for(const [key,a]of Object.entries(geometry.attributes))distant.setAttribute(key,a);
    distant.setIndex(new THREE.BufferAttribute(far,1));distant.groups=geometry.groups.map(g=>({...g}));
    if(!geometry.boundingSphere)geometry.computeBoundingSphere();distant.boundingSphere=geometry.boundingSphere.clone();distant.boundingBox=geometry.boundingBox?.clone()||null;
    pairs.set(mesh.name,{near:geometry,far:distant});
  }
  return pairs;
}
export function registerRidingLods(root,pairs,target){root.traverse(mesh=>{const pair=pairs.get(mesh.name);if(mesh.isMesh&&pair)target.set(mesh,pair);});}
