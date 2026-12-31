import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {TILE_SIZE} from './adt.js?v=river3';
export function prepareTerrainBuffers(data,origin){
  const p=data.positions,uv=new Float32Array(p.length/3*2),g=new THREE.BufferGeometry();
  const maxEast=Math.max(...data.chunks.map(c=>c.east)),maxNorth=Math.max(...data.chunks.map(c=>c.north));
  for(let i=0;i<p.length;i+=3){uv[i/3*2]=(maxEast-p[i])/TILE_SIZE;uv[i/3*2+1]=(maxNorth-p[i+2])/TILE_SIZE;p[i]-=origin.x;p[i+2]-=origin.z;}
  g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setIndex(new THREE.BufferAttribute(data.indices,1));g.computeVertexNormals();
  const normal=g.getAttribute('normal'),colors=new Float32Array(p.length),sand=new THREE.Color('#bc8250'),rock=new THREE.Color('#854b39'),low=new THREE.Color('#c59760'),c=new THREE.Color();
  for(let i=0;i<p.length;i+=3){const slope=1-Math.max(0,normal.getY(i/3));c.copy(sand).lerp(rock,Math.min(1,slope*1.8)).lerp(low,Math.max(0,.25-(p[i+1]-35)*.003));c.multiplyScalar(1+Math.sin((p[i]+origin.x)*.025)*Math.sin((p[i+2]+origin.z)*.02)*.045);colors.set([c.r,c.g,c.b],i);}
  g.computeBoundingBox();g.computeBoundingSphere();
  const bounds={min:g.boundingBox.min.toArray(),max:g.boundingBox.max.toArray(),center:g.boundingSphere.center.toArray(),radius:g.boundingSphere.radius};
  const result={uv,normals:normal.array,colors,bounds,batches:data.grid&&data.chunks.length===1?null:terrainBatches(data)};g.dispose();return result;
}
function terrainBatches(data){
  const groups=new Map(),maxEast=Math.max(...data.chunks.map(c=>c.east)),maxNorth=Math.max(...data.chunks.map(c=>c.north));
  for(const chunk of data.chunks){const x=Math.round((maxEast-chunk.east)/(TILE_SIZE/16)),z=Math.round((maxNorth-chunk.north)/(TILE_SIZE/16)),key=(x>>2)+'/'+(z>>2),list=groups.get(key)||[];for(let i=chunk.indexStart;i<chunk.indexEnd;i++)list.push(data.indices[i]);groups.set(key,list);}
  const Type=data.positions.length/3>65535?Uint32Array:Uint16Array,point=new THREE.Vector3();
  return [...groups.values()].filter(indices=>indices.length).map(indices=>{const box=new THREE.Box3().makeEmpty();for(const i of indices)box.expandByPoint(point.fromArray(data.positions,i*3));return {indices:Type.from(indices),min:box.min.toArray(),max:box.max.toArray()};});
}
export function terrainMesh(data,material){
  const g=new THREE.BufferGeometry(),b=data.meshBuffers;g.setAttribute('position',new THREE.BufferAttribute(data.positions,3));g.setAttribute('normal',new THREE.BufferAttribute(b.normals,3));g.setAttribute('terrainUV',new THREE.BufferAttribute(b.uv,2));g.setAttribute('color',new THREE.BufferAttribute(b.colors,3));g.setIndex(new THREE.BufferAttribute(data.indices,1));
  if(b.bounds){g.boundingBox=new THREE.Box3(new THREE.Vector3(...b.bounds.min),new THREE.Vector3(...b.bounds.max));g.boundingSphere=new THREE.Sphere(new THREE.Vector3(...b.bounds.center),b.bounds.radius);}else{g.computeBoundingBox();g.computeBoundingSphere();}
  // OSM heightfields have one already-indexed tile. Reuse it for drawing
  // and picking rather than retaining a second identical index buffer/mesh.
  if(data.grid&&data.chunks.length===1){
    const mesh=new THREE.Mesh(g,material);mesh.matrixAutoUpdate=false;mesh.matrixWorldAutoUpdate=false;
    mesh.userData.renderMeshes=[mesh];mesh.userData.singleTerrainMesh=true;return mesh;
  }
  // Retain the whole-tile mesh for course picking. It has no visible material;
  // sixteen smaller batches share its vertex streams and can be culled separately.
  const hidden=new THREE.MeshBasicMaterial({visible:false}),root=new THREE.Mesh(g,hidden);
  root.userData.renderMeshes=[];root.matrixAutoUpdate=false;root.matrixWorldAutoUpdate=false;
  for(const batch of b.batches||terrainBatches(data)){
    const part=new THREE.BufferGeometry();for(const [name,attribute]of Object.entries(g.attributes))part.setAttribute(name,attribute);part.setIndex(new THREE.BufferAttribute(batch.indices,1));
    const box=new THREE.Box3(new THREE.Vector3(...batch.min),new THREE.Vector3(...batch.max));part.boundingBox=box;part.boundingSphere=box.getBoundingSphere(new THREE.Sphere());
    const mesh=new THREE.Mesh(part,material);mesh.matrixAutoUpdate=false;mesh.matrixWorldAutoUpdate=false;root.add(mesh);root.userData.renderMeshes.push(mesh);
  }
  return root;
}
export function setTerrainMaterial(mesh,material){for(const part of mesh.userData.renderMeshes)part.material=material;}
export function disposeTerrain(mesh){for(const part of mesh.userData.renderMeshes)if(part!==mesh)part.geometry.dispose();
  mesh.geometry.dispose();if(!mesh.userData.singleTerrainMesh)mesh.material.dispose();
  mesh.clear();mesh.userData.renderMeshes=[];}
