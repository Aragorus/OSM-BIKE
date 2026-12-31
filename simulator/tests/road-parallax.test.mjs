import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {roadParallaxGeometry,roadParallaxOverlay,roadParallaxId} from '../public/road-parallax.js';
import {packRoadMaterial,LandTexture as L} from '../public/local-ground.js';
function fixture(){
 const geometry=new T.PlaneGeometry(487.68/.9144,487.68/.9144,32,32);geometry.rotateX(-Math.PI/2);
 const position=geometry.attributes.position,uv=[];
 for(let i=0;i<position.count;i++)uv.push(.5-position.getX(i)*.9144/487.68,.5-position.getZ(i)*.9144/487.68);
 geometry.setAttribute('terrainUV',new T.Float32BufferAttribute(uv,2));geometry.computeBoundingBox();
 const ids=new Uint8Array(514*514);
 return {geometry,ids};
}
test('road overlay selects only genuine gravel/cobble, keeping original triangles and attributes',()=>{
 const {geometry,ids}=fixture();
 assert.deepEqual([17,18,19,20,23,24,25].filter(roadParallaxId),[18,19,20,23,24,25]);
 ids.fill(packRoadMaterial(L.asphalt,3));assert.equal(roadParallaxGeometry(geometry,ids,514),null);
 ids.fill(packRoadMaterial(L.fineGravel));assert.equal(roadParallaxGeometry(geometry,ids,514),null);
 for(let y=1;y<513;y++)for(let x=255;x<259;x++)ids[y*514+x]=packRoadMaterial(L.gravel);
 const subset=roadParallaxGeometry(geometry,ids,514);assert.ok(subset.index.count<geometry.index.count/2);
 assert.ok(subset.index.count>0);
 assert.notEqual(subset.attributes.position,geometry.attributes.position);
 for(let i=0;i<subset.attributes.position.count;i++)assert.ok(Math.abs(subset.attributes.position.getY(i))<1e-8);
 subset.dispose();geometry.dispose();
});
test('overlay is lazy, distance-culled, non-pickable, and disposed at 0%',()=>{
 const {geometry,ids}=fixture();ids.fill(packRoadMaterial(L.cobble));
 const textureSet={pbr:{},roadHeight:null};
 const material=new T.MeshStandardMaterial();
 const roadMaterials=new T.DataTexture(ids,514,514,T.RedFormat);
 const terrain=new T.Mesh(geometry,material);terrain.userData.singleTerrainMesh=true;
 const layer=roadParallaxOverlay({base:material,textures:textureSet,roadMaterials});
 const camera=new T.Vector3(0,2,0);
 layer.update(terrain,camera);assert.equal(terrain.children.length,0);
 textureSet.roadHeight={};layer.update(terrain,new T.Vector3(0,80,0));assert.equal(terrain.children.length,0);
 layer.update(terrain,camera);assert.equal(terrain.children.length,1);assert.ok(layer.mesh.visible);assert.equal(layer.mesh.material.depthWrite,false);
 assert.equal(layer.mesh.material.transparent,true);assert.equal(layer.mesh.castShadow,false);
 let disposed=false;layer.mesh.geometry.addEventListener('dispose',()=>disposed=true);
 layer.update(terrain,new T.Vector3(0,80,0));assert.equal(layer.mesh.visible,false);
 textureSet.roadHeight=null;layer.update(terrain,camera);assert.equal(terrain.children.length,0);assert.ok(disposed);
 geometry.dispose();roadMaterials.dispose();material.dispose();
});

