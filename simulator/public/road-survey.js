// Read native walking surfaces without loading render textures or a 3D scene.
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {parseADT,decodeBLTE,heightAt,TILE_SIZE} from './adt.js?v=river3';
import {liquidAt,liquidKind} from './liquids.js?v=river3';
import {parseObjectADT,parseWMOGroup,parseStaticM2} from './object-formats.js?v=0.1.0-alpha.3-outland';
import {WorldObjects,placementMatrix,groupWorldBounds,renderableWMOGroup} from './world-objects.js?v=regional-landscape1';
import {METRES_PER_WORLD_UNIT as M,worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {permittedRoad} from './road-policy.js?v=0.1.0-alpha.3-outland';
import {MAX_ROAD_LENGTH} from './road-edits.js?v=0.1.0-alpha.3-outland';
const BASE=TILE_SIZE*32,tileKey=p=>`${Math.floor((BASE-p[0])/TILE_SIZE)}/${Math.floor((BASE-p[2])/TILE_SIZE)}`;
export function sampleRoadLine(waypoints){
  if(waypoints.length<2)throw Error('Draw a road between two mapped roads.');let total=0;const points=[waypoints[0].slice()];
  for(let i=1;i<waypoints.length;i++){const a=waypoints[i-1],b=waypoints[i],length=Math.hypot(b[0]-a[0],b[2]-a[2])*M;total+=length;if(total>MAX_ROAD_LENGTH)throw Error('Draw connections shorter than 4 km.');const n=Math.max(1,Math.ceil(length));for(let k=1;k<=n;k++){const t=k/n;points.push([a[0]+(b[0]-a[0])*t,0,a[2]+(b[2]-a[2])*t]);}}
  if(total<.2)throw Error('Connect two different points.');return points;
}
// Map clicks can land on a suspension cable a few metres beside the deck.
// Use the native bridge's local long axis to centre the crossing, easing the
// correction at its ends so both snapped road attachments stay unchanged.
export function alignBridgeDeck(points,meshes){
  const frames=meshes.filter(m=>m.userData.bridge).map(mesh=>{
    const box=mesh.geometry.boundingBox,size=box.getSize(new THREE.Vector3()),axis=size.x>=size.z?'x':'z',side=axis==='x'?'z':'x';
    return{mesh,box,axis,side,length:size[axis],width:size[side],inverse:mesh.matrixWorld.clone().invert()};
  }).filter(f=>f.length>=10&&f.length>=f.width*2);
  if(!frames.length)return points;
  const moved=points.map((p,i)=>{
    if(i===0||i===points.length-1)return p.slice();let best=null;
    for(const f of frames){const local=new THREE.Vector3(...p).applyMatrix4(f.inverse),along=local[f.axis],centre=(f.box.min[f.side]+f.box.max[f.side])/2,lateral=Math.abs(local[f.side]-centre),scale=new THREE.Vector3().setFromMatrixScale(f.mesh.matrixWorld)[f.side];
      if(along<f.box.min[f.axis]||along>f.box.max[f.axis]||lateral>f.width/2+worldUnits(1)||lateral*scale>worldUnits(6))continue;
      const t=THREE.MathUtils.clamp(Math.min(along-f.box.min[f.axis],f.box.max[f.axis]-along)/Math.min(12,f.length/4),0,1),blend=t*t*(3-2*t);
      local[f.side]+=(centre-local[f.side])*blend;local.applyMatrix4(f.mesh.matrixWorld);
      if(!best||lateral*scale<best.distance)best={point:[local.x,0,local.z],distance:lateral*scale};
    }
    return best?.point||p.slice();
  });
  const result=sampleRoadLine(moved);result.at(-1)[1]=points.at(-1)[1];return result;
}
export async function checkRoadSamples(points,{surface,signal,onProgress=()=>{},allowSteep=false}){
  const checked=[];let reference=points[0][1];
  for(let i=0;i<points.length;i++){
    signal?.throwIfAborted();const [x,,z]=points[i],floor=await surface(x,z,reference);
    if(!floor||!Number.isFinite(floor.height))throw Error('No rideable surface here. Follow the road artwork more closely.');
    if(floor.blocked)throw Error('This section crosses a wall or an obstacle. Draw around it.');
    if(floor.water&&floor.water.height-floor.height>worldUnits(1))throw Error('This section crosses deep water without a bridge.');
    if(floor.water&&floor.water.height>floor.height+.05&&['magma','slime'].includes(liquidKind(floor.water.type)))throw Error('This section crosses an unsafe liquid.');
    const height=i===0||i===points.length-1?points[i][1]:floor.height;
    if((i===0||i===points.length-1)&&Math.abs(height-floor.height)>worldUnits(2))throw Error('The endpoint is on a different surface. Choose another attachment point.');
    checked.push([x,height,z]);reference=height;
    if(i&&!allowSteep&&!permittedRoad(checked.slice(-2)))throw Error('This section exceeds 25% incline. Move the waypoints onto a gentler path.');
    if(i%50===0){onProgress(i/points.length);await new Promise(resolve=>setTimeout(resolve,0));}
  }
  signal?.throwIfAborted();onProgress(1);return checked;
}
export async function surveyRoad(mapId,waypoints,{signal,onProgress}={}){
  const points=sampleRoadLine(waypoints);points.at(-1)[1]=waypoints.at(-1)[1];
  const json=async file=>{const r=await fetchAsset(new URL('./data/'+file,import.meta.url).href,signal);if(!r.ok)throw Error('Could not load the surface catalog.');return r.json();};
  const [terrain,objects]=await Promise.all([json('classic-manifest.json'),json('objects-manifest.json')]);
  const tiles=new Map(),keys=[...new Set(points.map(tileKey))],meshes=[],geometries=[],material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});let bytes=0;
  const asset=async id=>{if(!objects.files[id])throw Error('Surface asset is not in the catalog.');const r=await fetchAsset('/api/object/'+id,signal);if(!r.ok)throw Error('Could not check a bridge or tunnel. Try again.');const raw=await r.arrayBuffer();if(raw.byteLength>objects.files[id].maxBytes)throw Error('Surface asset exceeds its limit.');return raw;};
  const nearBox=box=>points.some(p=>p[0]>=box.min.x-4&&p[0]<=box.max.x+4&&p[2]>=box.min.z-4&&p[2]<=box.max.z+4);
  const add=(data,p,info)=>{if(!data.collision.length)return;const positions=data.collisionPositions||data.positions;bytes+=positions.byteLength+data.collision.byteLength;if(bytes>64*1024*1024)throw Error('Too many surfaces to check at once. Draw a shorter connection.');const g=new THREE.BufferGeometry();geometries.push(g);g.setAttribute('position',new THREE.BufferAttribute(positions,3));g.setIndex(new THREE.BufferAttribute(data.collision,1));g.computeBoundingBox();g.computeBoundingSphere();const mesh=new THREE.Mesh(g,material);mesh.matrixAutoUpdate=false;mesh.matrixWorld.copy(placementMatrix(p));mesh.userData={support:true,bridge:!!info.bridge,passage:!!info.passage,bounds:g.boundingBox.clone().applyMatrix4(mesh.matrixWorld)};meshes.push(mesh);};
  try{
    if(keys.length>24)throw Error('Draw a shorter connection so its surfaces can be checked.');const placements=new Map();
    for(const key of keys){signal?.throwIfAborted();const [x,y]=key.split('/').map(Number),file=terrain.tiles.find(t=>(t.mapId??1)===mapId&&t.x===x&&t.y===y);if(!file)throw Error('This part of the map is not available.');
      const r=await fetchAsset(`/api/terrain/${mapId}/${x}/${y}`,signal);if(!r.ok)throw Error('Could not check the road surface. Try again.');const tile=parseADT(await decodeBLTE(await r.arrayBuffer()));tiles.set(key,{chunks:tile.chunks,liquids:tile.liquids});
      const id=objects.tiles[mapId+'/'+key];if(id)for(const p of parseObjectADT(await asset(id))){const info=objects.models[p.file];if(info&&!info.vegetation&&!info.scenery&&!info.course&&!info.marker&&(info.type==='wmo'||info.bridge))placements.set(p.type+'/'+p.id,p);}
    }
    const decoded=new Map();for(const p of placements.values()){
      const info=objects.models[p.file];if(info.type==='wmo')for(const group of info.groups){if(!renderableWMOGroup(group)||!nearBox(groupWorldBounds(group,p)))continue;let data=decoded.get(group.file);if(!data){data=parseWMOGroup(await asset(group.file));data={positions:data.positions,collision:data.collision};decoded.set(group.file,data);}add(data,p,info);}
      else{const box=new THREE.Box3(new THREE.Vector3(-30,-30,-30),new THREE.Vector3(30,30,30)).applyMatrix4(placementMatrix(p));if(nearBox(box)){let data=decoded.get(p.file);if(!data){data=parseStaticM2(await asset(p.file),await asset(info.skin));data={positions:data.collisionPositions,collision:data.collision};decoded.set(p.file,data);}add(data,p,info);}}
    }
    const helper={nearby:(x,z)=>meshes.filter(m=>{const b=m.userData.bounds;return x>=b.min.x-.3&&x<=b.max.x+.3&&z>=b.min.z-.3&&z<=b.max.z+.3;}),ray:new THREE.Raycaster(),vector:new THREE.Vector3(),normal:new THREE.Vector3(),normalMatrix:new THREE.Matrix3(),floorCache:new Map(),heightAt:WorldObjects.prototype.heightAt,floorAt:WorldObjects.prototype.floorAt};let previous=null;
    const aligned=alignBridgeDeck(points,meshes);
    return await checkRoadSamples(aligned,{signal,onProgress,allowSteep:true,surface:(x,z,reference)=>{const tile=tiles.get(tileKey([x,0,z]));if(!tile)throw Error('Bridge crosses the edge of the checked area. Add a waypoint on each approach.');const height=WorldObjects.prototype.groundAt.call(helper,x,z,reference,heightAt(tile,x,z)),water=liquidAt(tile.liquids,x,z),blocked=height!==null&&previous&&WorldObjects.prototype.blocked.call(helper,...previous,x,height,z);previous=[x,height,z];return{height,water,blocked};}});
  }finally{for(const g of geometries)g.dispose();material.dispose();}
}
