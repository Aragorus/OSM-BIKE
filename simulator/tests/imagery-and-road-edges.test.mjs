import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RoadMaterialMask} from '../public/road-material-mask.js';
import {packRoadMaterial,LandTexture as L} from '../public/local-ground.js?v=alpine-realism1';
import {earthFrame} from '../public/earth-track.js';
import {regionalOverviewPlan} from '../public/relief-overview.js';
import {shrubBalance} from '../public/plant-sprite-placement.js?v=alpine-realism1';

test('adjacent asphalt and sidewalk only produce actual surface IDs at antialiased edges',()=>{
  const m=new RoadMaterialMask(32,2,1),coverage=new Uint8Array(32*32*4).fill(255);
  m.polygon([[[0,0],[28,0],[28,28],[0,28]]],L.slabs);
  m.segment(1,5,26,23,5,L.asphalt,2);
  const ids=m.resolve(coverage);
  assert.ok(ids.includes(packRoadMaterial(L.asphalt,2)));
  assert.ok(ids.includes(packRoadMaterial(L.slabs)));
  assert.ok([...ids].every(id=>[packRoadMaterial(L.asphalt,2),packRoadMaterial(L.slabs)].includes(id)));
  m.clear();m.polygon([[[0,0],[28,0],[28,28],[0,28]],[[10,10],[18,10],[18,18],[10,18]]],L.slabs);
  assert.equal(m.ids[16*32+16],0);
});
test('regional distant overview is limited to 2048px and bounded tile count',()=>{
  for(const coords of [[34.15,-118.15],[55.7,12.5],[48.8,2.4]]){
    const plan=regionalOverviewPlan(earthFrame(coords),0,0);
    assert.ok(plan.width*plan.pixels<=2048&&plan.height*plan.pixels<=2048);
    assert.ok(plan.jobs.length<=49);
    assert.ok(plan.grid.span/plan.pixels<25);
  }
});
test('yellow and exceptionally green shrub textures are moderated without changing geometry',()=>{
  const warm=shrubBalance([119,84,35]),green=shrubBalance([40,98,25]);
  assert.ok(warm[0]<warm[1]);assert.ok(green[0]>green[1]);
  assert.deepEqual(shrubBalance(null),[1,1,1]);
  assert.ok([...warm,...green].every(x=>x>=.6&&x<1.8));
});

test('asphalt and its wear code stay on top of intersecting gravel and pavement regardless of draw order',()=>{
 const m=new RoadMaterialMask(32,0,1);m.segment(2,16,30,16,6,L.asphalt,2);m.segment(16,2,16,30,6,L.gravel);m.polygon([[[12,12],[20,12],[20,20],[12,20]]],L.slabs);
 assert.equal(m.ids[16*32+16],packRoadMaterial(L.asphalt,2));assert.equal(m.ids[3*32+16],packRoadMaterial(L.gravel));
 m.clear();m.segment(16,2,16,30,6,L.gravel);m.segment(2,16,30,16,6,L.asphalt,1);assert.equal(m.ids[16*32+16],packRoadMaterial(L.asphalt,1));
});
