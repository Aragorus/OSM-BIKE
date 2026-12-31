import test from 'node:test';
import assert from 'node:assert/strict';
import {FogCulling} from '../public/fog-culling.js';
import {updateLinearFog} from '../public/stream-fog.js';
import {Scene,Fog,PerspectiveCamera,Mesh,BoxGeometry,MeshBasicMaterial,Group} from '../public/vendor/three.module.js';

test('zone fog does not cull an occluder inside the circular stream range',()=>{
 const scene=new Scene();scene.fog=new Fog('green',-20,100);scene.fog.streamFar=1000;
 const camera=new PerspectiveCamera(60,1,.1,2000),renderer={renderBufferDirect(){}};
 const culling=new FogCulling(renderer,camera,scene),material=new MeshBasicMaterial();
 const mesh=new Mesh(new BoxGeometry(10,10,10),material);mesh.position.z=-400;mesh.updateMatrixWorld();
 assert.equal(culling.outside(mesh,mesh.geometry,material),false);
 scene.fog.far=30;assert.equal(culling.outside(mesh,mesh.geometry,material),false);
 scene.fog.streamFar=300;assert.equal(culling.outside(mesh,mesh.geometry,material),true);
 culling.dispose();mesh.geometry.dispose();material.dispose();
});
test('regional weather and unloaded-edge protection have independent ranges',()=>{
 const fog={near:-50,far:100};updateLinearFog(fog,1500,100,[{end:200,startFactor:.1,weight:1}],true);
 assert.equal(fog.streamFar,1500);assert.ok(fog.far<250);
 updateLinearFog(fog,80,.016,[{end:200,startFactor:.1,weight:1}],true);
 assert.equal(fog.streamFar,80);assert.equal(fog.far,80);
});

import {renderRangeUniforms,setRenderRangeCentre} from '../public/render-range-fade.js';
test('ride scenery CPU culling is radial, conservative, independent of the camera and local origin',()=>{
 const scene=new Scene();scene.fog=new Fog('green',-20,100);scene.fog.streamFar=30000/.9144;
 const camera=new PerspectiveCamera(60,1,.1,40000),shadow=new PerspectiveCamera();
 camera.position.set(-6000,30,3000);
 let draws=0;const renderer={renderBufferDirect(){draws++;}};
 const culling=new FogCulling(renderer,camera,scene),material=new MeshBasicMaterial(),mesh=new Mesh(new BoxGeometry(10,10,10),material),root=new Group();
 const textures={renderMetres:{value:1000}},rider={x:100,z:200};
 root.userData.renderRangeFade=renderRangeUniforms(textures);
 root.add(mesh);scene.add(root);
 for(const origin of [{x:0,z:0},{x:100000,z:-100000}]){
  setRenderRangeCentre(textures,rider,origin);
  for(const angle of [0,Math.PI/4,Math.PI/2,Math.PI]){
   for(const [distance,outside] of [[990,false],[1004,false],[1020,true]]){
    mesh.position.set(rider.x+distance/.9144*Math.cos(angle),0,rider.z+distance/.9144*Math.sin(angle));
    scene.updateMatrixWorld(true);culling.beginFrame();
    assert.equal(culling.outside(mesh,mesh.geometry,material),outside);
   }
  }
 }
 renderer.renderBufferDirect(camera,scene,mesh.geometry,material,mesh,null);assert.equal(draws,0);
 renderer.renderBufferDirect(shadow,scene,mesh.geometry,material,mesh,null);assert.equal(draws,1);
 delete root.userData.renderRangeFade;culling.beginFrame();assert.equal(culling.outside(mesh,mesh.geometry,material),false);
 culling.dispose();mesh.geometry.dispose();material.dispose();
});
