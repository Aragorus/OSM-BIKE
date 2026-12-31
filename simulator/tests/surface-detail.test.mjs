import {embeddedRockBase} from '../public/embedded-rock.js?v=alpine-realism1';
import test from 'node:test';
import assert from 'node:assert/strict';
import {flowerSizeLimits,boundedPlantHeight,plantWidth,compactWoodySize} from '../public/plant-size.js?v=alpine-realism1';
import {procPlantPages} from '../public/proctree-catalog.js';
import {applyBoundaryTexture} from '../public/mallorca-roadside.js?v=alpine-realism1';
import {LandTexture as L} from '../public/local-ground.js?v=alpine-realism1';

test('baked ground-cover flower cards retain their species size through initial and late-baked aspect ratios',()=>{
 const rose=Object.values(procPlantPages).flatMap(p=>p.entries).find(a=>a.name==='Common Rock Rose');
 assert.ok(rose);
 const h=boundedPlantHeight(rose,'flowerbush',2);
 assert.ok(h<=.31&&h>=.25);
 assert.ok(plantWidth(rose,'flowerbush',h)<=.5);
 assert.ok(plantWidth(rose,'flowerbush',h,20)<=.5);
 assert.deepEqual(compactWoodySize('Common Rock Rose',.287),{height:.287*1.08,width:.50});
});
test('tall flowers keep plausible height and compact width; grass and crops are unaffected',()=>{
 const fox={spec:{kind:'flower',name:'Foxglove',height:1.55},aspect:3};
 assert.equal(boundedPlantHeight(fox,'flower',2),1.55*1.08);
 assert.equal(plantWidth(fox,'flower',1.55),.48);
 assert.equal(boundedPlantHeight({name:'Unknown flower'},'flower',3),.4);
 assert.equal(flowerSizeLimits({spec:{kind:'crop',name:'Maize',height:2.5}},'crop'),null);
 assert.equal(boundedPlantHeight({name:'Grass'},'grass',.8),.8);
});
test('brick and stone walls bind the existing atlas, use distinct shader keys and allow fallback',()=>{
 const atlas={image:{depth:37}},textures={terrain:atlas,local:true},material={},brick={};
 assert.equal(applyBoundaryTexture({},null),false);
 assert.equal(applyBoundaryTexture(material,textures,false),true);
 assert.equal(applyBoundaryTexture(brick,textures,true),true);
 assert.notEqual(material.customProgramCacheKey(),brick.customProgramCacheKey());
 for(const [m,id] of [[material,L.cobble],[brick,L.brick]]){
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>'};
  m.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uBoundaryAtlas.value,atlas);
  assert.ok(shader.fragmentShader.includes('vec3(uv,'+id+'.0)'));
  assert.ok(shader.fragmentShader.includes('boundaryP.xz'));
 }
});


test('scattered stones bury exactly half their scaled height even with an offset pivot',()=>{
 for(const [y,low,high,scale] of [[30,0,1,1.3],[15,-4,8,.35],[4,2,3,.12]]){
  const base=embeddedRockBase(y,low,high,scale);
  assert.ok(Math.abs((base+scale*low)-(y-scale*(high-low)*.5))<1e-10);
  assert.ok(Math.abs((base+scale*high)-(y+scale*(high-low)*.5))<1e-10);
 }
});
