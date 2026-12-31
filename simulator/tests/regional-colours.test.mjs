import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js';
import {grassWindow,groundGrassSampler,grassDistances} from '../public/ground-grass.js?v=alpine-realism1';
import {architectureRegion,buildingColours,roofPhoto} from '../public/building-colours.js';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';
import {TILE_SIZE} from '../public/adt.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';

test('grass picks ground texture chroma and extends the native and fallback range',()=>{
  const size=32,depth=8,data=new Uint8Array(size*size*4*depth);
  for(let k=0;k<data.length;k+=4)data.set(k<size*size*4*3?[45,135,35,255]:[162,98,45,255],k);
  const texture=new T.DataArrayTexture(data,size,size,depth);
  const grid={east:0,north:0,land:new Uint8Array(4096).fill(C.grass),cover:new Uint8Array(65536).fill(C.grass)};
  const sample=groundGrassSampler({terrain:texture},grid);
  const grass=sample(.5,.5,C.grass,new T.Color()),heath=sample(.5,.5,C.heath,new T.Color());
  assert.ok(grass.g>grass.r&&heath.r>grass.r);
  const group=new T.Group(),move=grassWindow(group,grid,()=>4,false,{terrain:texture},true);
  move(-200,-200);
  assert.deepEqual(grassDistances.referenceBand,[60,84]);
  assert.ok(move.streamSites.some(s=>Math.hypot(s.x+200,s.z+200)>80));
  const matrix=new T.Matrix4(),v=new T.Vector3();
  let far=false;
  for(const mesh of group.children)for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix);v.setFromMatrixPosition(matrix);
    if(Math.hypot(v.x+200,v.z+200)>100)far=true;
  }
  assert.ok(far);
  texture.dispose();
});
test('architectural regions provide stable varied palettes and explicit OSM wins',()=>{
  for(const [lat,lon,region] of [[39.7,3,'mallorca'],[46.4,11.7,'alpine'],[37.9,23.7,'greece'],[55.7,12.6,'denmark'],[53.5,10,'northGermany'],[36.7,-4.4,'iberia']]){
    assert.equal(architectureRegion(lat,lon),region);
    const grid={latitude:lat,longitude:lon};
    const houses=Array.from({length:60},(_,i)=>buildingColours({id:10*i},grid));
    assert.ok(new Set(houses.map(x=>x.wall)).size>=4);
    assert.ok(new Set(houses.map(x=>x.roof)).size>=4);
    assert.deepEqual(houses[10],buildingColours({id:100},grid));
    assert.equal(buildingColours({id:12,wallColor:'#123456',wallMaterial:'brick',roofColor:'#abcdef'},grid).wall,'#123456');
    assert.equal(buildingColours({id:12,roofMaterial:'slate'},grid).roof,'#49545e');
  }
});
test('only large uncontaminated roof interiors use satellite colour',()=>{
  const data=new Uint8Array(66*66*4);
  for(let i=0;i<data.length;i+=4)data.set([164,81,44,1],i);
  const span=TILE_SIZE*M,grid={east:TILE_SIZE,north:TILE_SIZE,latitude:39.7,longitude:3,satellite:{rgb:data,resolution:15}};
  const rect=(l,r)=>[[l,l],[r,l],[r,r],[l,r]];
  const big={id:100,p:rect(50,150)},small={id:100,p:rect(60,70)};
  assert.deepEqual(roofPhoto(big,grid),[164,81,44]);assert.equal(roofPhoto(small,grid),null);
  assert.notEqual(buildingColours(big,grid).roof,buildingColours(small,grid).roof);
  assert.equal(buildingColours({...big,roofColor:'#123abc'},grid).roof,'#123abc');
});
