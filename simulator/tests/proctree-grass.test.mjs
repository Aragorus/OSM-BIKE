import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js';
import {grassCatalog,grassPresets} from '../public/proctree-grass-catalog.js';
import {grassSpecAt,grassProfile,treegenGrassGeometry,treegenGrassRange} from '../public/proctree-grass.js';
import {grassWindow} from '../public/ground-grass.js?v=alpine-realism1';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';
import {habitatScore} from '../public/proctree-habitats.js';
const grid={east:0,north:0,latitude:55.7,longitude:12.5,land:new Uint8Array(4096).fill(C.meadow),cover:new Uint8Array(65536).fill(C.meadow)};
test('all catalog grass species and ground presets are included; geography and habitat select consistently',()=>{
 assert.equal(grassCatalog.length,134);assert.equal(Object.keys(grassPresets).length,9);
 const s=grassSpecAt(grid,C.meadow,'temperate',30,-100,-100);assert.ok(s.regions.includes('europe'));assert.equal(s,grassSpecAt(grid,C.meadow,'temperate',30,-100,-100));
 assert.ok(s.habitats.some(t=>['meadow','pasture','grassland','temperate'].includes(t)));
 assert.equal(habitatScore({regions:['africa'],habitats:['desert']},'europe',C.meadow,'temperate',10),-Infinity);
 for(const spec of grassCatalog){const g=treegenGrassGeometry(grassProfile(spec,C.meadow,'temperate',20));assert.ok(g.index.count>0&&g.index.count/3<=190);assert.ok([...g.attributes.position.array].every(Number.isFinite));g.dispose();}
});
test('geometry layer stays in a bounded window, reuses deterministic roots, excludes roads and tunnels',()=>{
 const group=new T.Group(),move=grassWindow(group,grid,()=>3,false,null,false,0,true);move(-100,-100);
 const blades=()=>group.children.filter(m=>m.userData.treegenGrass),cards=group.children.find(m=>!m.userData.treegenGrass);
 assert.ok(blades().length&&cards.count>1000);assert.ok(blades().length<=3);
 let count=0;const roots=new Set();for(let i=0;i<cards.count;i++){const a=cards.instanceMatrix.array;roots.add(a[16*i+12]+'/'+a[16*i+14]);}
 for(const mesh of blades()){
  count+=mesh.count;assert.ok(mesh.material.vertexColors&&!mesh.material.map);assert.ok(mesh.geometry.index.count/3<=190);
  for(let i=0;i<mesh.count;i++){const a=mesh.instanceMatrix.array;assert.ok(roots.has(a[16*i+12]+'/'+a[16*i+14]));assert.ok(Math.hypot(a[16*i+12]+104,a[16*i+14]+104)<treegenGrassRange.window+2);}
  const shader={...T.ShaderLib.lambert,uniforms:{}};mesh.material.onBeforeCompile(shader);assert.match(shader.vertexShader,/uBladeTime/);assert.match(shader.fragmentShader,/bladeNoise<vBladeBlend/);
 }
 assert.ok(count>100&&count<2000);grid.clearTunnel=()=>false;move(-110,-110);assert.equal(group.children.some(m=>m.visible),false);delete grid.clearTunnel;
});
