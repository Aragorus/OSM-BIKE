import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {plantPages} from '../public/plant-sprite-catalog.js?v=flora2';
import {plantProfile,plantHabitat,plantVariant,choosePlant,plantTileLimit} from '../public/plant-sprite-plan.js?v=alpine-realism1';
import {plantLibrary} from '../public/plant-sprite-assets.js?v=flora2';
import {buildFlora} from '../public/plant-sprite-placement.js?v=alpine-realism1';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';
import {fieldCrop,agriculture} from '../public/osm-agriculture.js?v=flora2';
import {readDetail} from '../public/osm-detail.js?v=flora2';

const dk=plantProfile({latitude:55.68,longitude:12.56});
const mallorca=plantProfile({latitude:39.6,longitude:2.7});
const arizona=plantProfile({latitude:32.2,longitude:-111});
const families=h=>h.rows.map(r=>r[0]);
const run=gen=>{let s;do{s=gen.next();}while(!s.done);return s.value;};
const mockDecode=async p=>({data:new Uint8Array(4*p.entries.length),width:1,height:1,depth:p.entries.length});

test('all packed sprites have independent cells, valid UVs and verified PNG dimensions',()=>{
  let count=0;
  for(const p of Object.values(plantPages)){
    const png=readFileSync(new URL('../public/assets/plants/'+p.file,import.meta.url));
    assert.equal(png.readUInt32BE(16),p.cols*p.size);assert.equal(png.readUInt32BE(20),p.rows*p.size);
    assert.ok(p.entries.length<=p.cols*p.rows);
    for(const a of p.entries){count++;const [x,y,w,h]=a.uv;assert.ok(x>0&&y>0&&w>0&&h>0&&x+w<1&&y+h<1);assert.ok(Math.abs(w/h-a.aspect)<.08);}
  }
  assert.equal(count,66);
});
test('climate, mapped cover, altitude and moisture select appropriate plant families',()=>{
  assert.ok(arizona.sonoran&&!mallorca.sonoran&&!dk.sonoran);
  assert.ok(families(plantHabitat(C.scrub,arizona,{elevation:600})).includes('saguaro'));
  assert.ok(!families(plantHabitat(C.scrub,mallorca,{elevation:200})).includes('saguaro'));
  assert.ok(!families(plantHabitat(C.scrub,arizona,{elevation:2000})).includes('saguaro'));
  assert.ok(families(plantHabitat(C.wetland,dk)).includes('cattail'));
  assert.ok(!families(plantHabitat(C.saltmarsh,dk)).includes('cattail'));
  assert.ok(families(plantHabitat(C.urban,dk,{garden:true})).includes('flower'));
  assert.equal(plantHabitat(C.urban,dk),null);
  for(const cover of [C.farm,C.vineyard,C.water,C.ocean,C.asphalt,C.paving,C.snow,C.ice])assert.equal(plantHabitat(cover,dk,{shrub:true}),null);
  assert.equal(plantHabitat(C.wood,dk,{elevation:dk.limit+380}),null);
  const variants=new Set(Array.from({length:160},(_,i)=>plantVariant('saguaro',arizona,i*13,i*7).name));
  assert.ok(variants.size>0&&variants.size<=2);
  assert.deepEqual(choosePlant(C.scrub,mallorca,5,9,{shrub:true}),choosePlant(C.scrub,mallorca,5,9,{shrub:true}));
});
test('page resources are lazy and shared across batches; shader samples the independent array layer',async()=>{
  let reads=0;const lib=plantLibrary(async p=>{reads++;return mockDecode(p);});
  assert.deepEqual(lib.stats().pages,[]);const record=lib.get('common');
  assert.equal(record,lib.get('common'));assert.ok(await record.promise);assert.equal(reads,1);
  assert.equal(record.texture.image.depth,plantPages.common.entries.length);
  assert.deepEqual(lib.stats().pages,['common']);assert.equal(record.texture.magFilter,T.NearestFilter);
  const shader={uniforms:{},vertexShader:'#include <project_vertex>',fragmentShader:'#include <map_fragment>\n#include <alphatest_fragment>\n#include <normal_fragment_begin>'};
  record.material.onBeforeCompile(shader);assert.equal(shader.uniforms.uFloraArray.value,record.texture);
  assert.match(shader.fragmentShader,/texture\(uFloraArray/);assert.match(shader.fragmentShader,/discard/);assert.match(shader.vertexShader,/floraStart/);
  lib.dispose();assert.deepEqual(lib.stats().pages,[]);
});
test('scatter batches are bounded, avoid roads and buildings, only replace inferred small shrubs',async()=>{
  const root=new T.Group(),lib=plantLibrary(mockDecode);
  const grid={east:0,north:0,latitude:55.68,longitude:12.56,cover:new Uint8Array(65536).fill(C.scrub),buildingBounds:[[-350,-350,-300,-300]],clearRoad:x=>x< -12};
  const inferred=Array.from({length:12},(_,i)=>[-30-4*i,-40,30,1.3,2,true,false]);
  const tall=[-75,-75,30,4,2,true],mapped=[-80,-80,30,1.3,2,true,false,{mapped:true}];
  const result=run(buildFlora(root,grid,()=>30,[...inferred,tall,mapped],lib));
  assert.ok(result.count>0&&result.count<=plantTileLimit&&result.replacements.size>0);
  assert.ok(!inferred.some(p=>result.replaced(p)));await Promise.all(result.records.map(r=>r.promise));
  assert.ok(inferred.some(p=>result.replaced(p)));assert.ok(!result.replaced(tall)&&!result.replaced(mapped));
  for(const {mesh,sites} of result.batches){assert.equal(mesh.geometry.index.count,12);assert.equal(mesh.geometry.attributes.floraLayer.count,mesh.count);assert.ok(mesh.isInstancedMesh);for(const p of sites){assert.ok(p.x< -12);assert.ok(!(p.x>=-350&&p.x<=-300&&p.z>=-350&&p.z<=-300));}}
  result.activate();result.move(-230,-230);assert.ok(root.children.some(m=>m.visible));result.move(5000,5000);assert.ok(root.children.every(m=>!m.visible));
  const empty=run(buildFlora(new T.Group(),{...grid,cover:new Uint8Array(65536).fill(C.farm)},()=>30,[],lib));assert.equal(empty.count,0);
  for(const m of root.children){m.geometry.dispose();m.dispose();}lib.dispose();
});
test('crop tags choose the new textures without replacing fallow land or unknown allotments',()=>{
  for(const [tags,value] of [[{crop:'sugar_cane'},'sugarcane'],[{produce:'cabbage'},'cabbage'],[{crop:'grapes'},'vineyard'],[{landuse:'vineyard'},'vineyard'],[{crop:'fallow'},null],[{landuse:'allotments'},null],[{landuse:'allotments',crop:'maize'},'corn']])assert.equal(fieldCrop(tags,0,0),value);
  const grid={east:0,north:0,cover:new Uint8Array(65536).fill(C.vineyard)},root=new T.Group();
  agriculture(root,grid,()=>10);assert.ok(root.children.length&&root.children.every(m=>m.name==='Field vineyard'));
  for(const m of root.children){m.dispose();m.geometry.dispose();m.material.dispose();}
  const detail=readDetail([{type:'way',id:1,tags:{landuse:'farmland',crop:'sugar_cane'},geometry:[{lat:0,lon:0},{lat:0,lon:1},{lat:1,lon:1},{lat:0,lon:0}]}],{project:p=>p});
  assert.equal(detail.vegetation[0].t.crop,'sugar_cane');
});
