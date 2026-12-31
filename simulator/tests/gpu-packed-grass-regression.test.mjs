import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {packedGrassGrid} from '../public/packed-grass-cover.js';
import {Cover as C} from '../public/earth-cover.js';
import {evictHighTreeAtlas} from '../public/tree-atlas-lifetime.js';
import {GpuStageRun} from '../public/gpu-stage-config.js';
test('packed grass preserves land class and does not activate live-only subsystems',()=>{
  const land=new Uint8Array(4096+2*128*128);
  land[0]=C.water;land[1]=C.wood;land[2]=C.urban;
  for(let i=4096;i<land.length;i+=2){land[i]=200;land[i+1]=12;}
  for(let j=0;j<2;j++)for(let i=6;i<8;i++)land[4096+2*(j*128+i)]=0;
  const grid={land,east:0,north:0};const original=land.slice();
  const grass=packedGrassGrid(grid,[{p:[[10,20],[13,25],[8,22]]}]);
  assert.equal(grid.cover,undefined);assert.deepEqual(grid.land,original);
  assert.equal(grass.cover.length,256*256);assert.equal(grass.cover[0],C.water);
  assert.equal(grass.cover[4],C.wood);assert.equal(grass.cover[8],C.urban);
  assert.equal(grass.cover[12],C.rock);assert.equal(grass.cover[16],0);
  assert.ok(Math.abs(grass.satellite.green[0]-200/255)<1e-6);
  assert.deepEqual(grass.buildingBounds,[[8,20,13,25]]);
  grid.blockGrass=()=>true;assert.equal(grass.blockGrass(),true);
  assert.equal(packedGrassGrid({land:null}),null);
  const live={cover:new Uint8Array(65536)};assert.equal(packedGrassGrid(live),live);
});
test('actual Sa Calobra PNOA tile produces permitted and suppressed grass cells',()=>{
  const land=new Uint8Array(readFileSync(new URL('../public/data/mallorca/0e72a0163e049666/scenery/38-47.pnoa.bin',import.meta.url)));
  const g=packedGrassGrid({land});assert.ok(g.cover.some(x=>x===0));assert.ok(g.cover.some(x=>x===C.rock));assert.equal(g.satellite.green.length,4096);
});
test('HD cache eviction releases both CPU and GPU material variants before the texture, not active or low-resolution materials',()=>{
  const disposed=[],obj=name=>({dispose:()=>disposed.push(name)});
  const r={highUsers:1,fullTexture:obj('texture'),materials:new Map([['managed/near/true',obj('cpu')],['managed/near/true/gpu',obj('gpu')],['managed/far/false/gpu',obj('low')]])};
  assert.equal(evictHighTreeAtlas(r),false);assert.equal(disposed.length,0);
  r.highUsers=0;assert.equal(evictHighTreeAtlas(r),true);assert.deepEqual(disposed,['cpu','gpu','texture']);assert.equal(r.fullTexture,null);assert.deepEqual([...r.materials.keys()],['managed/far/false/gpu']);
  assert.equal(evictHighTreeAtlas(r),false);
});
test('stage failure retains the original renderer stack for diagnosis',()=>{
  const r=new GpuStageRun({stage:3});const faultDetail={source:'renderer.render',stack:'TypeError: Invalid value used as weak map key\n at renderer'};
  assert.deepEqual(r.tick({fault:'Invalid value used as weak map key',faultDetail}).faultDetail,faultDetail);
});
