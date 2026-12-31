import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {benchmarkMap,benchmarkPose,benchmarkFrames,SUITE_STAGES,suiteUrl,suiteProfiles,matchedPair} from '../public/gpu-benchmark-route.js';
import {GpuStageRun} from '../public/gpu-stage-config.js';
import {worldTile} from '../public/tile-window.js';
const data=JSON.parse(readFileSync(new URL('../public/data/mallorca/gpu-benchmark-route.json',import.meta.url)));
const map=JSON.parse(readFileSync(new URL('../public/data/mallorca/index.json',import.meta.url)));
test('supplied GPX reproduces a complete covered descent',()=>{
 const index=new Map(map.tiles.map(t=>[t.x+'/'+t.y,{...t,revision:map.revision}]));
 const m=benchmarkMap({...map,index},data);assert.equal(m.route.points.length,56);
 assert.ok(Math.abs(data.metres-1040.85)<.02);assert.ok(Math.abs(data.descentMetres-73.75)<.01);
 let last=-1;for(let i=0;i<benchmarkFrames(data);i++){const p=benchmarkPose(data,i),t=worldTile(p.x,p.z);assert.ok(index.has(t.x+'/'+t.y));assert.ok(p.s>last);last=p.s;assert.ok(Math.abs(p.yaw)<=.8);assert.ok(Object.values(p).every(Number.isFinite));}
 const first=benchmarkPose(data,0),end=benchmarkPose(data,benchmarkFrames(data)-1);
 assert.equal(first.s,0);assert.equal(end.s,data.metres);assert.deepEqual([end.x,end.y,end.z],data.points.at(-1).slice(1,4));assert.deepEqual(benchmarkPose(data,100),benchmarkPose(data,100));
 assert.throws(()=>benchmarkMap({...map,index},{...data,revision:'stale'}));
});
test('route completion uses the same fixed frame count even if slow',()=>{
 let t=0;const r=new GpuStageRun({stage:0,warmup:10,duration:20,timeout:1000,now:()=>t});r.routeFrames=4;
 const ready={ready:true};r.tick(ready);t=10;r.pending=true;r.tick(ready);assert.equal(r.sampleStart,null);
 r.pending=false;r.tick(ready);for(t=40;t<=100;t+=20){r.completed();if(r.frameCount<4)assert.equal(r.tick(ready),null);}
 assert.equal(r.routeComplete,true);assert.equal(r.tick(ready).status,'Passed');assert.equal(r.result.completedFrames,4);
});
test('renderer suites visit matched profiles sequentially',()=>{assert.equal(SUITE_STAGES.length,7);assert.match(suiteUrl(4),/gpuStage=3&gpuLoadTest=4&gpuSuite=4/);assert.deepEqual(suiteProfiles('webgl').map(p=>p.id),['gl0','gl4']);assert.deepEqual(suiteProfiles('renderers').map(p=>p.id),['gl0','gpu3','gl4','gpu4']);assert.match(suiteUrl(2,'renderers'),/gpuStage=0&gpuLoadTest=4&renderer=webgl&webglBenchmark=1&gpuSuite=2&gpuSuiteMode=renderers/);assert.equal(suiteProfiles('webgpu').length,5);});
test('renderer comparison rejects differences in settings, frames, or vegetation',()=>{
 const r={status:'Passed',renderer:'WebGL2',windowFps:20,completedFrames:1563,viewport:[960,515],settings:{resolution:.5,shadows:false},route:{...data,expectedFrames:1563,completedMetres:data.metres,poseHz:25,speedKmh:60,panDegrees:46},sceneCoverage:{grass:true,trees:true}};
 const gpu={...r,renderer:'WebGPU',windowFps:22};assert.ok(Math.abs(matchedPair(r,gpu).change-10)<1e-7);
 assert.equal(matchedPair(r,{...gpu,viewport:[960,490]}).ok,false);assert.equal(matchedPair(r,{...gpu,completedFrames:1562}).ok,false);assert.equal(matchedPair(r,{...gpu,settings:{...gpu.settings,shadows:true}}).ok,false);assert.equal(matchedPair(r,{...gpu,sceneCoverage:{grass:false,trees:true}}).ok,false);
 const high={...r,settings:{resolution:1,shadows:true},sceneStats:{shadows:{enabled:true}}};assert.equal(matchedPair(high,{...high,renderer:'WebGPU',sceneStats:{shadows:{enabled:false}}}).ok,false);assert.equal(matchedPair(high,{...high,renderer:'WebGPU'}).ok,true);
});
