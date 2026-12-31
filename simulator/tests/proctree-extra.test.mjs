import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {extraCatalog} from '../public/proctree-extra-catalog.js';
import {extraById,extraVariant,cropRecipe} from '../public/proctree-extra-plan.js?v=alpine-realism1';
import {plantProfile} from '../public/plant-sprite-plan.js?v=alpine-realism1';
import {plantLibrary} from '../public/plant-sprite-assets.js';
import {buildFlora} from '../public/plant-sprite-placement.js?v=alpine-realism1';
import {buildAgriculture,cropDescriptorAt} from '../public/osm-agriculture.js';
import {decodeProcModels} from '../public/proctree-vegetation.js?v=alpine-realism1';
import {bakeExtra} from '../scripts/proctree-runtime-bake.mjs';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';
const dk={...plantProfile({latitude:55.7,longitude:12.5}),procPlants:true};
function run(g){let s;do{s=g.next();}while(!s.done);return s.value;}
test('all additional asset recipes carry stable unique IDs and tags; geography and habitats gate placement',()=>{
 assert.equal(extraCatalog.length,804);assert.equal(extraById.size,804);
 for(const a of extraCatalog){assert.ok(a.name&&a.kind&&a.tags.length&&a.habitats.length);}
 const choose=(f,c,ctx={})=>extraVariant(f,dk,10,20,{cover:c,...ctx});
 assert.equal(choose('debris',C.wood).spec.kind,'debris');
 assert.equal(choose('fungus',C.wood).spec.kind,'fungus');
 assert.equal(choose('shore',C.sand),null);
 assert.equal(choose('shore',C.sand,{coastal:true}).spec.kind,'shore');
 assert.equal(choose('saguaro',C.scrub),null);
 assert.equal(choose('epiphyte',C.wood),null);
 assert.deepEqual(choose('flower',C.meadow),choose('flower',C.meadow));
 for(const [tag,name] of [['barley','Barley'],['maize','Maize'],['coffee','Arabica Coffee'],['sugar_cane','Sugarcane'],['potatoes','Potato'],['grapes','Grapevine'],['rice','Rice']])assert.equal(cropRecipe({crop:tag},'vegetables').name,name);
});
test('new baker produces independently generated small cards, dense crop strips and simplified solid models',()=>{
 for(const [name,mode] of [['Oxeye Daisy','panel'],['Bread Wheat','crop-bundle'],['Maize','crop-bundle'],['Cabbage','crop-plant'],['Potato','crop-plant'],['Fallen Oak Log','prop'],['Granite Boulder','prop'],['Scallop Shells','prop'],['Staghorn Coral','panel'],['Giant Kelp','panel']]){
  const a=bakeExtra(name,mode);
  assert.ok(a.width>0);assert.equal(a.rgba.byteLength,(a.mode==='prop'?2:1)*128*128*4);
  assert.ok(new Uint8Array(a.rgba).some((b,i)=>i%4===3&&b===255),name);
  if(mode==='crop-bundle'){const b=new Uint8Array(a.rgba);for(let y=0;y<128;y++)for(const x of [0,1,2,3,124,125,126,127])assert.equal(b[(y*128+x)*4+3],0);}
  if(a.model){const [g]=decodeProcModels(a.model);assert.ok(g.index.count/3<=6000);assert.ok(g.boundingBox.min.y>=-.08&&g.boundingBox.max.y>=.8);g.dispose();}
 }
});
test('streamed extra flora and field batches receive shared generated textures and respect map exclusions',async()=>{
 const worker={generate:async({name,mode})=>({asset:bakeExtra(name,mode),source:'generated'}),dispose(){}};
 const lib=plantLibrary(async p=>({data:new Uint8Array(4*p.entries.length),width:1,height:1,depth:p.entries.length}),{worker});
 const grid={east:0,north:0,latitude:55.7,longitude:12.5,cover:new Uint8Array(65536).fill(C.wood),clearRoad:x=>x< -12,clearTunnel:(x,z)=>z< -14,buildingBounds:[[-350,-350,-300,-300]]};
 const root=new T.Group();
 globalThis.document={};let result;
 try{result=run(buildFlora(root,grid,()=>30,[],lib));}finally{delete globalThis.document;}
 assert.ok(result.records.some(r=>r.dynamic));assert.ok(result.records.some(r=>r.mode==='prop'));
 await Promise.all(result.records.map(r=>r.promise));
 result.activate();result.move(-230,-230);
 assert.ok(result.batches.some(b=>b.record.mode==='prop'&&b.record.ready&&b.mesh.visible));
 for(const {sites,mesh,record} of result.batches){
  assert.ok(mesh.isInstancedMesh);
  for(const [i,p] of sites.entries()){
   assert.ok(p.x< -12&&p.z< -14);assert.ok(!(p.x>=-350&&p.x<=-300&&p.z>=-350&&p.z<=-300));
   if(record.mode==='prop'&&record.ready&&record.spec.kind==='rock'){
    const matrix=new T.Matrix4();mesh.getMatrixAt(i,matrix);
    const bounds=record.geometry.boundingBox;
    const midpoint=new T.Vector3(0,(bounds.min.y+bounds.max.y)*.5,0).applyMatrix4(matrix);
    assert.ok(Math.abs(midpoint.y-p.y)<.001,'baked rock halfway below the terrain');
   }
  }
 }
 const field={...grid,cover:new Uint8Array(65536).fill(C.farm),fields:[{bounds:[-500,-500,0,0],rings:[[[-500,-500],[0,-500],[0,0],[-500,0],[-500,-500]]],t:{crop:'barley'}}]};
 assert.equal(cropDescriptorAt(field,-200,-200,C.farm).spec.name,'Barley');
 const crops=new T.Group();run(buildAgriculture(crops,field,()=>30,true,lib));
 const record=lib.getCrop(cropRecipe({crop:'barley'},'wheat'),'bundle');assert.equal(record.mode,'crop-bundle');assert.ok(await record.promise);
 assert.ok(crops.children.length&&crops.children.every(m=>m.userData.cropSpecies==='Barley'&&m.material.map===record.texture));
 const cabbage=cropRecipe({crop:'cabbage'},'cabbage'),single=lib.getCrop(cabbage,true);
 assert.equal(single.mode,'crop-plant');assert.equal(single,lib.getCrop(cabbage,true));
 const strip=lib.getCrop(cabbage);assert.notEqual(single,strip);
 assert.ok(await single.promise);assert.ok(single.texture.isDataTexture);assert.ok(await strip.promise);

 for(const mesh of [...root.children,...crops.children]){mesh.dispose();if(!mesh.userData.woodland)mesh.geometry.dispose();}
 lib.dispose();
});
