import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bakeSpecies,bakeSpeciesMeshes,compactTreeAsset} from '../scripts/proctree-runtime-bake.mjs';
import {procSpecies} from '../public/proctree-catalog.js';
import {decodeProcModels} from '../public/proctree-vegetation.js?v=alpine-realism1';
import {readdirSync,statSync} from 'node:fs';

test('runtime bakes only requested species, retaining the detailed LOD and 13 views for trees',()=>{
 for(const name of ['English Oak','Mediterranean Olive','African Baobab','Mountain Birch','Kohekohe','Common Hazel','Common Juniper']){
  const s=procSpecies.find(s=>s.name===name),a=bakeSpecies(name);
  assert.equal(a.rgba.byteLength,128*128*4*15);
  assert.ok(a.radius>0&&a.width>0);
  assert.deepEqual(a.triangles,s.triangles.slice(0,1),name);
  const bytes=new Uint8Array(a.rgba);
  for(let i=2;i<15;i++)assert.ok(bytes.subarray(i*65536,(i+1)*65536).some((b,j)=>j%4===3&&b===255),name+' view '+i);
  if(a.model){const models=decodeProcModels(a.model);for(const [i,m] of models.entries()){
   assert.equal(m.index.count/3,a.triangles[i]);assert.ok(m.boundingBox.min.y>=-.08&&m.boundingBox.max.y<=1.15&&m.boundingBox.max.y>=.8,name);m.dispose();
  }}else assert.equal(s.triangles.length,0);
 }
 assert.throws(()=>bakeSpecies('not a plant'),/Unknown/);
});
test('baking is deterministic and independent from the archived files',()=>{
 const a=bakeSpecies('English Oak'),b=bakeSpecies('English Oak');
 assert.deepEqual(a,b);
 assert.ok(readdirSync(new URL('../public/assets/proctree/',import.meta.url)).every(n=>!/[.](png|bin)$/.test(n)));
 assert.ok(statSync(new URL('../public/proctree-bake-worker.js',import.meta.url)).size<4*1024*1024);
});

test('three true seeded tree variants give distinct, repeatable models and matching impostors',()=>{
 const assets=[0,1,2].map(v=>bakeSpecies('Mediterranean Olive',v));
 for(const asset of assets){
  assert.equal(asset.triangles.length,1);assert.equal(asset.rgba.byteLength,128*128*4*15);
  assert.equal(decodeProcModels(asset.model).length,1);
 }
 for(let i=1;i<assets.length;i++){
  assert.notDeepEqual(assets[i].model,assets[0].model);assert.notDeepEqual(assets[i].rgba,assets[0].rgba);
 }
 assert.deepEqual(assets[2],bakeSpecies('Mediterranean Olive',2));
 assert.throws(()=>bakeSpecies('Mediterranean Olive',3),/variant/);
 // An old base cache entry can retain its original first mesh and atlas.
 const model=assets[0].model,header=new DataView(model),n=header.getUint32(4,true),indices=header.getUint32(8,true);
 const old=new ArrayBuffer(28+3*(model.byteLength-12)),h=new DataView(old);h.setUint32(0,3,true);
 for(let i=0;i<3;i++){h.setUint32(4+i*8,n,true);h.setUint32(8+i*8,indices,true);new Uint8Array(old,28+i*(model.byteLength-12)).set(new Uint8Array(model,12));}
 const restored=compactTreeAsset({...assets[0],model:old,triangles:Array(3).fill(assets[0].triangles[0])});
 assert.deepEqual(restored,assets[0]);
});

test('desktop impostors are re-rasterized at 512 pixels with all views, unchanged geometry and valid alpha',()=>{
 const low=bakeSpecies('Mediterranean Olive',0,128),high=bakeSpecies('Mediterranean Olive',0,512);
 assert.equal(high.size,512);assert.equal(high.rgba.byteLength,512*512*4*15);
 assert.deepEqual(high.model,low.model);assert.deepEqual(high.triangles,low.triangles);
 const a=new Uint8Array(low.rgba),b=new Uint8Array(high.rgba);
 for(let layer=2;layer<15;layer++){
  let differences=0,opaque=0,transparent=0;
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
   const h=b[4*(layer*512*512+y*512+x)+3],l=a[4*(layer*128*128+(y>>2)*128+(x>>2))+3];
   if(h!==l)differences++;
   if(h===255)opaque++;else if(h===0)transparent++;
  }
  assert.ok(differences>10&&opaque>0&&transparent>0,'view '+layer);
 }
});

test('new geometry packs have three selectable detail levels for both trees and shrubs without rebaking atlas',()=>{
 for(const name of ['English Oak','Rosemary','Common Hazel']){
  const a=bakeSpeciesMeshes(name,1);assert.equal(a.meshVersion,1);assert.equal(a.triangles.length,3);assert.ok(a.triangles[0]>a.triangles[1]&&a.triangles[1]>a.triangles[2],name+': '+a.triangles);
  assert.equal(a.rgba,undefined);const models=decodeProcModels(a.model);assert.equal(models.length,3);
  for(const [i,m] of models.entries()){assert.equal(m.index.count/3,a.triangles[i]);assert.ok(m.boundingBox.max.y>.7);m.dispose();}
 }
 const fresh=bakeSpecies('Common Hazel',0,128,true);assert.equal(fresh.rgba.byteLength,128*128*4*15);assert.deepEqual(fresh.model,bakeSpeciesMeshes('Common Hazel').model);
});
