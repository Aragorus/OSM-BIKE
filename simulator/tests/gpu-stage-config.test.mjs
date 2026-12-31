import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gpuStageConfig,GpuStageRun,gpuWorkStopped,gpuLoadTestProfile} from '../public/gpu-stage-config.js';
test('isolated GPU stage toggles only the intended compute components',()=>{
  const expected=[[false,false,false],[true,false,false],[true,true,false],[true,true,true]];
  for(let stage=0;stage<4;stage++){const c=gpuStageConfig(new URLSearchParams(`gpuStage=${stage}`));assert.deepEqual([c.terrain,c.grass,c.trees],expected[stage]);}
  for(const [query,native,want] of [['',true,[false,false,false]],['gpuCompute=off&gpuStage=3',true,[false,false,false]],['gpuCompute=on&gpuTerrain=off&gpuGrass=off',true,[false,false,true]],['gpuStage=3',false,[false,false,false]]]){const c=gpuStageConfig(new URLSearchParams(query),native);assert.deepEqual([c.terrain,c.grass,c.trees],want);}
});
test('stage result requires completed frames and the requested compute activity',()=>{
  let t=0;const r=new GpuStageRun({stage:2,warmup:10,duration:20,now:()=>t});
  const snap={ready:true,generation:{terrainTiles:3,grassDispatches:8},trees:{dispatches:0}};
  assert.equal(r.tick(snap),null);t=10;r.tick(snap);r.completed();for(t=15;t<=25;t+=5)r.completed();t=30;assert.equal(r.tick(snap).status,'Passed');assert.equal(r.result.completedFps,200);assert.equal(r.result.completedFrames,4);assert.equal(r.result.windowFps,200);
  assert.equal(r.tick({fault:'late'}).status,'Passed');
  const noGrass=new GpuStageRun({stage:2,now:()=>t});assert.equal(noGrass.finish('Finished',{generation:{terrainTiles:2,grassDispatches:0}}).status,'Inconclusive');
});
test('fault and timeout stop the staged run without retry',()=>{let t=0;const r=new GpuStageRun({stage:0,timeout:10,now:()=>t});t=11;assert.equal(r.tick().status,'Timed out');const f=new GpuStageRun({stage:1});assert.equal(f.tick({fault:'device lost'}).status,'Failed');assert.equal(gpuWorkStopped({wowbikeGpuTestStopped:true}),true);assert.equal(gpuWorkStopped({wowbikeGpuFault:'lost'}),true);assert.equal(gpuWorkStopped({}),false);});
test('preparation and measured replay have separate time limits',()=>{let t=0;const r=new GpuStageRun({stage:0,warmup:10,timeout:100,now:()=>t});r.routeFrames=4;t=80;r.tick({ready:true});t=90;r.tick({ready:true});assert.equal(r.sampleStart,90);t=105;r.completed();assert.equal(r.tick({ready:true}),null);t=191;assert.equal(r.tick({ready:true}).fault,'Measurement time limit exceeded');});

test('explicit disabled stage components do not count as missing work, and unexpected work fails',()=>{
  const config=gpuStageConfig(new URLSearchParams('gpuStage=3&gpuGrass=off'));
  const r=new GpuStageRun({stage:3,config});r.frameTimes=[40,40,40];
  assert.equal(r.finish('Finished',{generation:{terrainTiles:8,grassDispatches:0},trees:{dispatches:102}}).status,'Passed');
  const b=new GpuStageRun({stage:0});b.frameTimes=[40,40,40];assert.equal(b.finish('Finished',{generation:{terrainTiles:8}}).status,'Failed');
});

test('load test 4 raises the intended load without modifying the baseline',()=>{
  const normal=gpuLoadTestProfile(new URLSearchParams());const test4=gpuLoadTestProfile(new URLSearchParams('gpuLoadTest=4'));
  assert.equal(test4.test,4);assert.equal(test4.graphics.renderDistance,1000);assert.equal(test4.graphics.loadDistance,1250);assert.equal(test4.graphics.resolution,1);assert.equal(test4.graphics.shadows,true);assert.equal(test4.graphics.shadowResolution,2048);
  for(const key of ['fps','vegetationAmount','vegetation','distantImageryRange','weather','lowSatelliteBlend'])assert.equal(test4.graphics[key],normal.graphics[key]);
  assert.equal(normal.graphics.shadows,false);assert.equal(normal.graphics.renderDistance,500);assert.equal(gpuLoadTestProfile(new URLSearchParams('gpuLoadTest=4'),false).test,null);
});
test('explicit WebGL benchmark uses CPU scenery and standard load profiles, ordinary WebGL rides are unchanged',()=>{
 const ordinary=gpuStageConfig(new URLSearchParams('renderer=webgl'),false);assert.equal(ordinary.stage,null);
 const c=gpuStageConfig(new URLSearchParams('renderer=webgl&webglBenchmark=1&gpuStage=3'),false);assert.deepEqual(c,{stage:0,terrain:false,grass:false,trees:false});
 const r=new GpuStageRun({stage:0,config:c,backend:'WebGL2',requireVegetation:true});r.frameTimes=[40,40,40];const report=r.finish('Finished',{sceneStats:{vegetation:{grass:{cards:2},procTrees:{forest:{trees:3}}}}});assert.equal(report.status,'Passed');assert.equal(report.renderer,'WebGL2');
 const empty=new GpuStageRun({stage:0,config:c,backend:'WebGL2',requireVegetation:true});empty.frameTimes=[40,40,40];assert.equal(empty.finish('Finished').status,'Inconclusive');
});
