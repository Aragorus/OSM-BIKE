import {faceTree} from './tree-lod.js';
import {fadeMaterial} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
export function shadowCategory(info){
 if(!info)return null;
 if(info.bridge||/bridge/i.test(info.name||''))return 'bridge';
 if(info.detail||/grass/i.test(info.name||''))return 'grass';
 if(info.vegetation&&/tree|palm|pine|oak|canopy/i.test(info.name||''))return 'tree';
 if(info.type==='wmo')return 'building';return 'object';
}
// Terrain remains a receiver. Including its depth in these shared maps causes
// self-shadow bands where coarse depth samples cross the ground at grazing angles.
export const castsSceneryShadow=(category,includeGrass=false)=>category!=='terrain'&&(includeGrass||category!=='grass');
// The main renderer submits procedural vegetation independent of transient
// castShadow flags (the sun and headlight passes toggle those flags).
export const vegetationShadowSource=mesh=>Boolean(mesh?.userData&&(mesh.userData.woodland||mesh.userData.treeSprite||mesh.userData.woodlandNear||mesh.userData.palm||mesh.userData.grass));
function visible(mesh){for(let p=mesh;p;p=p.parent)if(!p.visible)return false;return true;}
// Loaded objects inside the chosen radius can cast. Opaque groups
// share a depth draw; native cutout materials preserve foliage silhouettes.
function fadeGeometry(source,capacity){
 const geometry=new THREE.BufferGeometry();for(const [name,a]of Object.entries(source.attributes))if(name!=='assetFadeStart')geometry.setAttribute(name,a);
 geometry.setIndex(source.index);for(const group of source.groups)geometry.addGroup(group.start,group.count,group.materialIndex);
 geometry.boundingBox=source.boundingBox;geometry.boundingSphere=source.boundingSphere;
 geometry.setAttribute('assetFadeStart',new THREE.InstancedBufferAttribute(new Float32Array(capacity),1));return geometry;
}
function disposeProxy(scene,proxy){
 scene.remove(proxy);proxy.dispose();proxy.customDepthMaterial?.dispose();
 if(proxy.userData.fadeGeometry){const g=proxy.geometry;for(const name of Object.keys(g.attributes))if(name!=='assetFadeStart')g.deleteAttribute(name);g.setIndex(null);g.dispose();}
}
export class SceneryShadows {
 constructor(scene,{includeGrass=false,depthAware=false}={}){this.scene=scene;this.includeGrass=includeGrass;this.depthAware=depthAware;this.proxies=new Map();this.opaque=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});this.matrix=new THREE.Matrix4();this.local=new THREE.Matrix4();this.sphere=new THREE.Sphere();}
 select(candidates,position,radius,volume=null){
  const chosen=[],active=new Set();for(const source of new Set(candidates)){
   if(!castsSceneryShadow(source.userData?.shadowCategory,this.includeGrass)||!visible(source)||!source.geometry||source.isSkinnedMesh)continue;
   const g=source.userData.procShadowGeometry??source.geometry,materials=(Array.isArray(source.material)?source.material:[source.material]).filter(Boolean),usable=materials.filter(m=>m.visible!==false&&m.opacity!==0);if(!usable.length)continue;
   const opaque=usable.length===materials.length&&usable.every(m=>!m.transparent&&!m.alphaTest);
   if(!(g.index?.count??g.attributes.position?.count??0))continue;if(!g.boundingSphere)g.computeBoundingSphere();source.updateWorldMatrix(true,false);
   if(source.isInstancedMesh&&source.boundingSphere&&this.sphere.copy(source.boundingSphere).applyMatrix4(source.matrixWorld).distanceToPoint(position)>worldUnits(radius))continue;
   // The near sun map resolves thin blades. Limit grass work independently
   // of the kilometre-scale scenery range and skip the coarse far map.
   const reach=worldUnits(source.userData.grass?Math.min(radius,17):radius);
   const indices=[],spatial=source.userData.shadowRangeIds?.(position,reach),count=source.isInstancedMesh?source.count:1;
   // Far tree buffers share larger world cells. Test only nearby indexed
   // subcells, then apply exactly the same per-instance shadow volume test.
   for(let j=0;j<(spatial?.length??count);j++){
    const i=spatial?spatial[j]:j;
    if(source.userData.treeCasters&&!source.userData.treeCasters[i])continue;
    this.matrix.copy(source.matrixWorld);if(source.isInstancedMesh){source.getMatrixAt(i,this.local);this.matrix.multiply(this.local);}
    const distance=Math.max(0,this.sphere.copy(g.boundingSphere).applyMatrix4(this.matrix).distanceToPoint(position));if(distance<=reach&&(!volume||volume.intersectsSphere(this.sphere)))indices.push(i);
   }
   if(!indices.length)continue;
   let proxy=this.proxies.get(source);if(proxy&&proxy.instanceMatrix.count<indices.length){disposeProxy(this.scene,proxy);this.proxies.delete(source);proxy=null;}
   if(!proxy){const capacity=2**Math.ceil(Math.log2(indices.length)),fading=Boolean(g.attributes.assetFadeStart);proxy=new THREE.InstancedMesh(fading?fadeGeometry(g,capacity):g,opaque?this.opaque:source.material,capacity);
    if(this.depthAware&&source.userData.procTreeGenShadowDepth){
      proxy.customDepthMaterial=source.userData.procTreeGenShadowDepth();
    }else if(source.userData.procShadowDepth){
      proxy.customDepthMaterial=source.userData.procShadowDepth(!this.includeGrass);
    }else if(source.userData.procDepth){
      proxy.customDepthMaterial=source.userData.procDepth();
    }else if(source.userData.treeSprite){
      proxy.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,
        map:source.material.map,alphaTest:source.material.alphaTest,side:THREE.DoubleSide});
      proxy.customDepthMaterial.onBeforeCompile=shader=>{
        shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',faceTree);
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
          'diffuseColor *= texture2D(map,vMapUv,-.4);');
      };
      proxy.customDepthMaterial.customProgramCacheKey=()=> 'tree-sprite-depth';
    }else if(source.userData.grass){
      // A coarse sun-map pixel spans many blades. Preserve the cutout
      // silhouette instead of averaging the whole tuft into transparency.
      proxy.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,
        map:source.material.map,alphaTest:source.material.alphaTest,side:THREE.DoubleSide});
      proxy.customDepthMaterial.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
          'diffuseColor *= texture2D(map,vMapUv,-2.);');
      };
    }
    if(fading){proxy.userData.fadeGeometry=true;proxy.customDepthMaterial=fadeMaterial(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking}),{instanced:true});}proxy.name='shadow-only-'+source.name;proxy.visible=false;proxy.matrixAutoUpdate=false;proxy.frustumCulled=false;proxy.userData.shadowOnly=true;this.proxies.set(source,proxy);this.scene.add(proxy);}
   const signature=`${source.instanceMatrix?.version||0}:${g.attributes.assetFadeStart?.version||0}:${indices.join(',')}:${source.matrixWorld.elements.join(',')}`;
   if(proxy.userData.signature!==signature){proxy.userData.signature=signature;proxy.matrix.copy(source.matrixWorld);proxy.matrixWorldNeedsUpdate=true;proxy.count=indices.length;for(let i=0;i<indices.length;i++){source.isInstancedMesh?source.getMatrixAt(indices[i],this.matrix):this.matrix.identity();proxy.setMatrixAt(i,this.matrix);if(proxy.userData.fadeGeometry)proxy.geometry.attributes.assetFadeStart.setX(i,g.attributes.assetFadeStart.getX(indices[i]));}proxy.instanceMatrix.needsUpdate=true;if(proxy.userData.fadeGeometry)proxy.geometry.attributes.assetFadeStart.needsUpdate=true;}
   proxy.userData.assetFadeUntil=source.userData.assetFadeUntil||0;
   active.add(source);chosen.push(proxy);
  }
  for(const [source,proxy]of this.proxies)if(!active.has(source)){disposeProxy(this.scene,proxy);this.proxies.delete(source);}return chosen;
 }
 hide(){for(const proxy of this.proxies.values())proxy.visible=false;}
 dispose(){for(const proxy of this.proxies.values())disposeProxy(this.scene,proxy);this.proxies.clear();this.opaque.dispose();}
}
