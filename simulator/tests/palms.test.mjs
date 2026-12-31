import test from 'node:test';
import assert from 'node:assert/strict';
import {Group} from '../public/vendor/three.module.js';
import {palmChance,palmSites,addPalms} from '../public/palms.js';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';

const coast=latitude=>{
  const land=new Uint8Array(4096).fill(C.grass),cover=new Uint8Array(65536).fill(C.grass);
  land.fill(C.ocean,0,64*12);cover.fill(C.ocean,0,256*48);
  return {latitude,longitude:2.7,east:0,north:0,land,cover,satellite:{green:new Float32Array(4096).fill(.53)}};
};
test('palms favour low tropical and warm coastal ground, excluding cold or unsuitable habitats',()=>{
  const odds=(lat,y,kind=C.grass)=>palmChance(lat,y,kind,.53,true,false);
  assert.ok(odds(12,30)>odds(39,30)&&odds(39,30)>0);
  assert.equal(odds(39,280),0);
  assert.equal(odds(-54,5),0);
  assert.equal(odds(7,1500),0);
  assert.equal(palmChance(24,18,C.soil,.06,false,false),0);
  assert.ok(palmChance(24,18,C.soil,.06,false,true)>0);
  for(const kind of [C.snow,C.rock,C.sand,C.water,C.asphalt,C.farm,C.vineyard,C.orchard])assert.equal(odds(10,5,kind),0);
});
test('palm groups repeat, stay out of roads and buildings and have finite geometry',()=>{
  for(const lat of [39.8,-15]){
    const grid=coast(lat),height=()=>12,group=new Group();
    const sites=palmSites(grid,height);
    assert.ok(sites.length>0&&sites.length<40);
    assert.deepEqual(palmSites(grid,height),sites);
    assert.ok(sites.every(p=>p.z< -94&&p.h>=7&&p.tropical===(lat<0)));
    assert.equal(addPalms(group,grid,height,[]),sites.length);
    for(const mesh of group.children){
      assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
      assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
      assert.ok(mesh.receiveShadow&&mesh.userData.shadowCategory==='tree');
    }
    grid.clearRoad=()=>false;
    assert.equal(palmSites(grid,height).length,0);
    grid.clearRoad=()=>true;grid.buildingBounds=[[-500,-500,0,0]];
    assert.equal(palmSites(grid,height).length,0);
  }
});
