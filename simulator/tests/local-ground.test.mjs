import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {materialFiles,LandTexture as L,roadTexture,terrainRoadTexture,NATURAL_PATH_MATERIAL,TRACK_MATERIAL,twoTrack,repeatMetres,groundReliefMetres,asphaltOverlays,roadWearLevel,packRoadMaterial,unpackRoadMaterial,packDeckMaterial,unpackDeckMaterial} from '../public/local-ground.js?v=alpine-realism1';
import {buildAgriculture,encodeFieldMaterials,cropAt} from '../public/osm-agriculture.js';
import {markingPixels} from '../public/dolomites-roads.js?v=alpine-realism1';
import {Cover} from '../public/earth-cover.js?v=alpine-realism1';

test('all 33 local materials have stable array indices and a compact atlas',()=>{
  assert.equal(materialFiles.length,33);assert.equal(new Set(Object.values(L)).size,33);assert.equal(repeatMetres.length,33);
  const png=readFileSync(new URL('../public/assets/ground/materials-v2.png',import.meta.url));
  assert.equal(png.readUInt32BE(16),2048);assert.equal(png.readUInt32BE(20),1280);assert.ok(png.length<2_500_000);assert.equal(png[25],6);assert.equal(asphaltOverlays.length,2);assert.equal(materialFiles[L.asphalt],'Road Textures/good asphalt.png');
  for(const name of ['corn-strip-v1.png','wheat-v1.png']){
    const sprite=readFileSync(new URL('../public/assets/plants/'+name,import.meta.url));assert.equal(sprite[25],6,'RGBA sprite');
  }
});
test('surface tags resolve to specific texture while tracks are only inferred when appropriate',()=>{
  for(const [surface,id] of [['brick',L.brick],['sett',L.setts],['cobblestone',L.cobble],['cobblestone:flattened',L.regularCobble],['paving_stones',L.interlock],['concrete:plates',L.concreteRoad],['grass_paver',L.grassPaver],['fine_gravel',L.fineGravel],['mud',L.mud],['woodchips',L.chips]])assert.equal(roadTexture('road',{surface}),id);
  assert.equal(roadTexture('concrete',{},'footway'),L.slabs);assert.equal(roadTexture('gravel',{surface:'gravel',smoothness:'bad'}),L.chunkyGravel);
  assert.equal(roadTexture('dirt',{surface:'dirt',tracktype:'grade3'},'track'),TRACK_MATERIAL);
  assert.equal(twoTrack({surface:'asphalt',tracktype:'grade3'},'track'),false);
  assert.equal(twoTrack({surface:'dirt'},'path'),false);
  const row=Object.assign([20,20,50,45,3.8,1,0,20,20,1],{attrs:{surface:'dirt',tracktype:'grade3'},roadClass:'track',paint:'none'});
  assert.ok(markingPixels([row])?.some((v,i)=>i%4===3&&v===230),'unpainted track has usable lateral distance field');
});
test('corn uses jittered individual bundles, elevations and bounded distance culling',()=>{
  const grid={east:0,north:0,cover:new Uint8Array(256**2).fill(Cover.farm),clearRoad:x=>x<-20,
    fields:[{bounds:[-500,-500,0,0],rings:[[[-500,-500],[0,-500],[0,0],[-500,0]]],t:{crop:'maize'}}]};
  const root=new T.Group(),it=buildAgriculture(root,grid,()=>12);
  let step,yields=0;do{step=it.next();yields++;}while(!step.done);
  assert.ok(yields>112&&root.children.length<=36&&root.children.length>0);
  for(const mesh of root.children){assert.equal(mesh.name,'Field corn');assert.equal(mesh.geometry.index.count,12);assert.equal(mesh.geometry.attributes.cropPlane.count,8);assert.ok(mesh.count<=8192);assert.ok(mesh.boundingBox.max.y>14);assert.ok(mesh.boundingBox.max.x<-16);}
  assert.ok(root.children.reduce((sum,m)=>sum+m.count*2,0)<226000);
  step.value(10000,10000);assert.ok(root.children.every(mesh=>!mesh.visible));
  step.value(-100,-100);assert.ok(root.children.some(mesh=>mesh.visible));
  const bytes=new Uint8Array(258*258*2);for(let i=0;i<bytes.length;i+=2)bytes[i]=Cover.farm;
  encodeFieldMaterials(grid,bytes,258,2);assert.equal(bytes[2*(258*128+128)+1],1);
  grid.vegetationZones=[{...grid.fields[0],t:{crop:'wheat'}}];assert.equal(cropAt(grid,-200,-200),'wheat');
  encodeFieldMaterials(grid,bytes,258,2);assert.equal(bytes[2*(258*128+128)+1],2);
});

test('asphalt wear respects mapped condition and preserves material IDs',()=>{
 for(const [attrs,wear] of [[{},0],[{smoothness:'excellent'},3],[{smoothness:'good'},3],[{smoothness:'intermediate'},4],[{condition:'fair'},4],[{condition:'good',smoothness:'bad'},3],[{condition:'poor',smoothness:'good'},1],[{smoothness:'bad'},1],[{condition:'poor'},1],[{smoothness:'very_bad'},2],[{'surface:condition':'horrible'},2]]){
   assert.equal(roadWearLevel(attrs),wear);assert.equal(roadWearLevel(attrs,L.gravel),0);
   assert.deepEqual(unpackRoadMaterial(packRoadMaterial(L.asphalt,wear)),{id:L.asphalt,wear});
 }
 for(let id=0;id<=TRACK_MATERIAL;id++)assert.deepEqual(unpackRoadMaterial(packRoadMaterial(id)),{id,wear:0});
});

test('road hierarchy is only a fallback, and new condition codes never alias bridge or tunnel flags',()=>{
 assert.equal(roadWearLevel({},L.asphalt,'motorway'),5);
 assert.equal(roadWearLevel({},L.asphalt,'secondary'),5);
 assert.equal(roadWearLevel({},L.asphalt,'minor'),0);
 assert.equal(roadWearLevel({smoothness:'bad'},L.asphalt,'motorway'),1);
 assert.equal(roadWearLevel({smoothness:'good'},L.asphalt,'residential'),3);
 assert.equal(roadWearLevel({},L.gravel,'motorway'),0);
 for(let wear=0;wear<=5;wear++){
   assert.ok(packRoadMaterial(L.asphalt,wear)<256);
   for(const tunnel of [false,true])assert.deepEqual(unpackDeckMaterial(packDeckMaterial(L.asphalt,wear,tunnel)),{id:L.asphalt,wear,tunnel});
 }
});

test('gravel variants all repeat twice as often at the new smaller scale',()=>{
  assert.equal(materialFiles[L.gravel],'Road Textures/less chunky gravel.png');
  assert.equal(repeatMetres[L.gravel],.75);
  assert.equal(repeatMetres[L.fineGravel],1.5);
  assert.equal(repeatMetres[L.chunkyGravel],1.5);
  assert.equal(repeatMetres[L.stonyGravel],2);
});

test('sidewalk concrete has half the repeat dimensions of the former 3m material, road slabs unchanged',()=>{
 assert.equal(repeatMetres[L.slabs],1.5);
 assert.equal(repeatMetres[L.concreteRoad],6);
});

test('visual ground relief has a bounded, material-specific profile without extra texture layers',()=>{
 assert.equal(groundReliefMetres.length,materialFiles.length);
 assert.ok(groundReliefMetres.every(m=>m>=0&&m<=.06));
 assert.ok(groundReliefMetres[L.chunkyGravel]>groundReliefMetres[L.gravel]);
 assert.ok(groundReliefMetres[L.gravel]>groundReliefMetres[L.fineGravel]);
 assert.ok(groundReliefMetres[L.grass]>groundReliefMetres[L.asphalt]);
 assert.ok(groundReliefMetres[L.mud]<groundReliefMetres[L.grass]);
 assert.equal(groundReliefMetres[L.limestone],0); // existing rock relief
 assert.equal(groundReliefMetres[L.rock],0);
});


test('farm and bicycle wear fields follow the same route geometry but use independent codes and widths',()=>{
 const make=(w,attrs,roadClass,subclass)=>Object.assign([20,20,20,80,w/.9144,1,0,20,20,1],{attrs,roadClass,subclass,paint:'none',surface:attrs.surface??'gravel'});
 const farm=make(3.8,{tracktype:'grade5'},'track');
 const cycle=make(2.4,{surface:'sand'},'path','cycleway');
 assert.equal(roadTexture('gravel',farm.attrs,'track'),TRACK_MATERIAL);
 assert.equal(terrainRoadTexture('sand',cycle.attrs,'path','cycleway'),NATURAL_PATH_MATERIAL);
 assert.equal(terrainRoadTexture('grass',{surface:'grass'},'cycleway'),NATURAL_PATH_MATERIAL);
 assert.equal(terrainRoadTexture('road',{},'cycleway'),L.asphalt);
 const farmField=markingPixels([farm]),cycleField=markingPixels([cycle]);
 assert.ok(farmField.some((v,i)=>i%4===3&&v===230));
 assert.ok(cycleField.some((v,i)=>i%4===3&&v===204&&cycleField[i-1]===12));
 assert.ok(!cycleField.some((v,i)=>i%4===3&&(v===230||v===255)));
 assert.equal(markingPixels([{...cycle,bridge:true}]),null);
 assert.equal(markingPixels([{...cycle,tunnel:true}]),null);
});
