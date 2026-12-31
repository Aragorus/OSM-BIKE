import test from 'node:test';
import assert from 'node:assert/strict';
import {terrainRoadTexture,NATURAL_PATH_MATERIAL,TRACK_MATERIAL,LandTexture as L,packRoadMaterial,unpackRoadMaterial} from '../public/local-ground.js?v=alpine-realism1';
import {buildingDesign,buildingIdentity} from '../public/building-generator.js';
import {localFacadeColours,localRoofColours,buildingColours} from '../public/building-colours.js';
test('natural paths have a synthetic material, preserving explicit gravel, asphalt and farm tracks',()=>{
 const id=(kind,attrs={},sub='footway',cls='path')=>terrainRoadTexture(kind,attrs,cls,sub);
 assert.equal(id('gravel'),NATURAL_PATH_MATERIAL);
 for(const surface of ['grass','sand','earth','ground','unpaved'])assert.equal(id('dirt',{surface}),NATURAL_PATH_MATERIAL);
 assert.equal(id('gravel',{surface:'gravel'}),L.gravel);
 assert.equal(id('gravel',{surface:'fine_gravel'}),L.fineGravel);
 assert.equal(id('road',{surface:'asphalt'}),L.asphalt);
 assert.equal(id('road',{},'cycleway'),L.asphalt);
 assert.equal(id('dirt',{surface:'grass'},undefined,'track'),TRACK_MATERIAL);
 assert.equal(unpackRoadMaterial(packRoadMaterial(NATURAL_PATH_MATERIAL)).id,NATURAL_PATH_MATERIAL);
});
test('Skagen has a mix of stable domestic plaster and masonry, with neighbour contrast',()=>{
 const grid={latitude:57.728054,longitude:10.602371,elevation:9,relief:2};
 const rect=i=>[[i*12,0],[i*12+10,0],[i*12+10,8],[i*12,8]];
 const houses=Array.from({length:24},(_,i)=>{const h={id:0,p:rect(i),h:6,kind:'house'};return {...h,design:buildingDesign(h,grid,{landUse:'residential'})};});
 assert.equal(new Set(houses.map(buildingIdentity)).size,24);
 assert.ok(houses.some(h=>h.design.wall==='brick')&&houses.some(h=>h.design.wall==='plaster'));
 assert.ok(new Set(houses.map(h=>buildingColours(h,grid).wall)).size>15);
 // Force identical base colour proposals and verify they no longer repeat.
 const repeated=houses.map(h=>({...h,design:{...h.design,wallColour:'#d5b66e'}}));
 const colours=localFacadeColours(repeated,grid),reordered=localFacadeColours([...repeated].reverse(),grid);
 for(let i=1;i<repeated.length;i++)assert.notEqual(colours.get(repeated[i]),colours.get(repeated[i-1]));
 for(const h of repeated)assert.equal(colours.get(h),reordered.get(h));
 const tagged={...repeated[0],wallColor:'#afbcde'};assert.equal(localFacadeColours([tagged,...repeated.slice(1)],grid).get(tagged),'#afbcde');
});

test('Spanish residential streets vary material family, pitch and neighbouring roof colours',()=>{
 const env={latitude:39.5,longitude:-.7,elevation:40,relief:2};
 const houses=Array.from({length:28},(_,i)=>{const h={id:i+100,p:[[i*10,0],[i*10+9,0],[i*10+9,8],[i*10,8]],kind:'house',h:7};return {...h,design:buildingDesign(h,env,{landUse:'residential'})};});
 assert.ok(new Set(houses.map(h=>h.design.wall)).size>=2);
 assert.ok(new Set(houses.map(h=>h.design.pitch)).size>=20);
 const roof=localRoofColours(houses,env);
 for(let i=1;i<houses.length;i++)assert.notEqual(roof.get(houses[i]),roof.get(houses[i-1]));
 const tagged={...houses[0],roofColor:'#abc123'};assert.equal(localRoofColours([tagged,...houses.slice(1)],env).get(tagged),'#abc123');
});

import {bindClearance} from '../public/live-roads.js';
import {grassTrackProfile,grassyTrailCover} from '../public/terrain-wear.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {Cover as C} from '../public/earth-cover.js';
test('grass singletrack only clears the worn strip, not the transparent shoulders',()=>{
 const grid={east:0,north:0};
 const row=Object.assign([0,5/M,30/M,5/M,2.4/M,1,0,0,0,1],{roadClass:'path',subclass:'footway',surface:'grass',attrs:{surface:'grass'}});
 bindClearance(grid,[row]);
 assert.ok(grassyTrailCover(C.grass));assert.ok(!grassyTrailCover(C.sand));
 for(let x=-28;x<-.5;x+=.5){
  assert.equal(grid.clearGrassRoad(x,-5,.15,C.grass),false);
  for(const z of [-5-.85,-5+.85]){
   assert.equal(grid.clearGrassRoad(x,z,.15,C.grass),true);
   assert.equal(grid.clearGrassRoad(x,z,.15,C.sand),false);
   assert.equal(grid.clearRoad(x,z,.15),false);
  }
 }
 row.attrs.surface='gravel';row.surface='gravel';
 assert.equal(grid.clearGrassRoad(-10,-5+.85,.15,C.grass),false);
});
test('singletrack varies its width and centre gently without splitting into wheel ruts',()=>{
 const profiles=Array.from({length:200},(_,i)=>grassTrackProfile(i*.17,5,2.4));
 assert.ok(Math.max(...profiles.map(p=>p.half))<=.54);
 assert.ok(Math.min(...profiles.map(p=>p.half))>=.31);
 assert.ok(Math.max(...profiles.map(p=>Math.abs(p.offset)))<=.10);
 assert.ok(Math.max(...profiles.map(p=>p.half))-Math.min(...profiles.map(p=>p.half))>.12);
 for(const width of [.6,1,1.8])for(let x=0;x<30;x+=.5){const p=grassTrackProfile(x,1,width);assert.ok(Math.abs(p.offset)+p.half<width*.55);}
});
