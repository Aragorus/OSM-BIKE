import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {atlasLevels,treegenGrassAtlas} from '../public/proctree-ground-atlases.js';
import {hedgeProfile,buildTreeGenHedges} from '../public/proctree-hedges.js';
import {groundSections,roadside} from '../public/mallorca-roadside.js?v=alpine-realism1';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {streamedGrassWindow} from '../public/ground-grass.js?v=alpine-realism1';
function packed(name){const b=gunzipSync(readFileSync(new URL('../public/assets/proctree-ground/'+name+'.bin',import.meta.url)));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);}
test('native Studio grass presets contain complete coverage-preserving mip chains',()=>{
 for(const name of ['alpine','lawn','meadow','pasture','prairie','sedge','tussock','woodland']){
  const levels=atlasLevels(packed('grass-'+name),512,true);assert.equal(levels.length,10);assert.equal(levels.at(-1).width,1);
  const b=levels[0].data;let opaque=0,transparent=0;for(let i=3;i<b.length;i+=4){if(b[i]>=110)opaque++;if(!b[i])transparent++;}assert.ok(opaque>1000&&transparent>1000,name);
  assert.equal(treegenGrassAtlas(name),treegenGrassAtlas(name));
 }
 for(const name of ['clipped','wild']){const a=atlasLevels(packed('hedge-'+name),256,false)[0];assert.ok(a.data.every((v,i)=>i%4!==3||v===255));assert.ok(new Set(a.data).size>10);}
});
test('TreeGen selects native grass atlas by land cover and keeps one quad per card',()=>{
 const grid={east:0,north:0,latitude:55.7,longitude:12.5,land:new Uint8Array(4096).fill(C.wood),cover:new Uint8Array(65536).fill(C.wood)},root=new T.Group();
 const update=streamedGrassWindow(root,grid,()=>3);update(-25,-25,null,1000);
 assert.ok(root.children.length);assert.ok(root.children.every(m=>m.userData.grassPreset==='woodland'&&m.material.map.name==='TreeGen grass-woodland'&&m.geometry.index.count===6));
 update.dispose();
});
test('hedges follow slopes, have rounded crowns, respect gaps and tunnel clearance, and batch by type',()=>{
 const root=new T.Group(),h=(x,z)=>3+.2*x;
 const lines=[['hedge',0,0,9,0,1.5,{width:1,hedgeType:'clipped'}],['hedge',9,0,9,5,1.5,{width:1,hedgeType:'clipped'}],['hedge',12,0,24,0,2,{width:1.6,hedgeType:'wild'}],['hedge',28,0,30,0,2,{width:1}]];
 const sections=[...groundSections(lines,(x,z)=>[x,z,h(x,z)])];
 const meshes=buildTreeGenHedges(root,sections,{clearTunnel:x=>x<27},h,()=>true);
 assert.equal(meshes.length,2);assert.ok(meshes.every(m=>m.userData.treegenHedge&&m.castShadow&&m.receiveShadow&&m.geometry.attributes.uv.count===m.geometry.attributes.position.count));
 const clipped=meshes.find(m=>m.name.includes('clipped')),wild=meshes.find(m=>m.name.includes('hedgerow'));
 assert.ok(clipped&&wild);assert.ok(clipped.userData.hedgeSections>=4);assert.ok(wild.geometry.attributes.position.array.filter((_,i)=>i%3===0).every(x=>x>=12-1e-5&&x<=24+1e-5));
 const a=clipped.geometry.attributes.position.array;let buried=false,top=false;for(let i=0;i<a.length;i+=3){let y=a[i+1]-h(a[i],a[i+2]);if(y<0)buried=true;if(y>1.3/M)top=true;assert.ok(Number.isFinite(y));}assert.ok(buried&&top);
 assert.equal(hedgeProfile({width:1,hedgeType:'clipped',colour:'#112233'},1.5,false).tone,'#112233');
 const scenery=new T.Group();roadside(scenery,{lines:[lines[0]]},h,[],{cover:new Uint8Array(65536).fill(C.urban),east:100,north:100});assert.ok(scenery.children.some(m=>m.userData.treegenHedge));
});
