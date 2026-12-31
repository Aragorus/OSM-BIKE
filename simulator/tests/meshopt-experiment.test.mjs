import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {optimizeMeshData} from '../public/meshopt-transform.js';
import {MeshoptExperiment,meshoptMode} from '../public/meshopt-experiment.js';
import {RideProfiler} from '../public/ride-profiler.js';
import {makeMeshoptSample,compareMeshoptSamples,readMeshoptComparison,COMPARISON_KEY,sampleConfigurationMatches} from '../public/meshopt-comparison.js';

const payload=g=>({attributes:Object.entries(g.attributes).map(([name,a])=>({name,itemSize:a.itemSize,array:a.array})),index:g.index?.array??null});
test('browser rides default to Meshoptimizer, explicit baseline stays off and Node creates no worker',()=>{
  assert.equal(meshoptMode(new URLSearchParams()),true);
  assert.equal(meshoptMode(new URLSearchParams('meshopt=1')),true);
  assert.equal(meshoptMode(new URLSearchParams('meshopt=0')),false);
  assert.equal(meshoptMode(null),false);
});
function triangles({attributes,index}){
  const count=index?.length??attributes[0].array.length/attributes[0].itemSize,values=[];
  const vertex=i=>attributes.map(a=>Array.from(new Uint8Array(a.array.buffer,a.array.byteOffset+i*a.itemSize*a.array.BYTES_PER_ELEMENT,a.itemSize*a.array.BYTES_PER_ELEMENT)).join(',')).join('|');
  for(let i=0;i<count;i+=3){const v=[0,1,2].map(j=>vertex(index?index[i+j]:i+j));values.push([v.join(';'),[v[1],v[2],v[0]].join(';'),[v[2],v[0],v[1]].join(';')].sort()[0]);}
  return values.sort();
}
function geometry(){
  const g=new T.PlaneGeometry(10,10,12,12).rotateX(-Math.PI/2);
  const n=g.getAttribute('position').count;g.setAttribute('procPart',new T.BufferAttribute(Uint8Array.from({length:n},(_,i)=>i%7),1));
  g.setAttribute('color',new T.BufferAttribute(Uint8Array.from({length:n*3},(_,i)=>i%251),3,true));return g;
}
test('indexed meshoptimizer preserves exact oriented triangles, all attribute streams and triangle count',async()=>{
  const g=geometry();const input=payload(g),expected=triangles(input),before=Array.from(input.index);
  const result=await optimizeMeshData(input);
  assert.deepEqual(triangles(result),expected);assert.deepEqual(Array.from(input.index),before);
  assert.equal(result.metrics.triangles,input.index.length/3);
  assert.ok(result.metrics.afterBytes<=result.metrics.beforeBytes);
  assert.ok(result.attributes.find(a=>a.name==='color').array instanceof Uint8Array);
});
test('non-indexed duplicated vertices are welded only when every attribute matches',async()=>{
  const g=geometry().toNonIndexed(),input=payload(g);const result=await optimizeMeshData(input);
  assert.deepEqual(triangles(result),triangles(input));
  assert.ok(result.metrics.afterVertices<result.metrics.beforeVertices/3);
  assert.ok(result.metrics.afterBytes<result.metrics.beforeBytes);
});
test('UV discontinuities and hard normals are preserved, even at coincident positions',async()=>{
  const g=new T.BoxGeometry(1,1,1,3,3,3).toNonIndexed();g.clearGroups();const input=payload(g),result=await optimizeMeshData(input);
  assert.deepEqual(triangles(result),triangles(input));
});
function workerFactory(){return {postMessage:async function({id,input}){try{const result=await optimizeMeshData(input);this.onmessage({data:{id,result}});}catch(e){this.onmessage({data:{id,error:e.message}});}},terminate(){}};}
const wait=async e=>{for(let i=0;i<200&&e.report().pending;i++)await new Promise(r=>setTimeout(r,5));assert.equal(e.report().pending,0);};
test('test mode changes geometry only after full result, preserving bounds and normalized attributes',async()=>{
  const e=new MeshoptExperiment({enabled:true,createWorker:workerFactory}),g=geometry().toNonIndexed();g.computeBoundingBox();const bounds=g.boundingBox.clone(),expected=triangles(payload(g));
  assert.ok(e.offer(g,'fixture'));assert.equal(g.index,null);assert.equal(e.offer(g,'fixture'),false);await wait(e);
  assert.equal(e.report().optimized,1);assert.equal(e.report().failed,0);assert.equal(g.getAttribute('color').normalized,true);assert.ok(g.boundingBox.equals(bounds));assert.deepEqual(triangles(payload(g)),expected);e.stop();
});
test('baseline does no worker initialization, dynamic and grouped geometry skipped, disposed geometry cancelled',async()=>{
  let created=0;const make=()=>{created++;return workerFactory();},off=new MeshoptExperiment({createWorker:make}),g=geometry();
  assert.equal(off.offer(g),false);assert.equal(created,0);
  const on=new MeshoptExperiment({enabled:true,createWorker:make}),dynamic=geometry();dynamic.getAttribute('position').setUsage(T.DynamicDrawUsage);assert.equal(on.offer(dynamic),false);
  const grouped=geometry();grouped.addGroup(0,grouped.index.count,0);assert.equal(on.offer(grouped),false);
  assert.ok(on.offer(g));g.dispose();await wait(on);assert.equal(on.report().cancelled,1);assert.equal(created,0);on.stop();
});
test('vertex data changing during a worker job prevents stale replacement',async()=>{
  let worker;const e=new MeshoptExperiment({enabled:true,createWorker:()=>worker={postMessage(message){this.message=message;},terminate(){}}}),g=geometry(),original=g.index;
  e.offer(g);await new Promise(r=>setTimeout(r,15));g.getAttribute('position').needsUpdate=true;
  const {id,input}=worker.message;worker.onmessage({data:{id,result:await optimizeMeshData(input)}});
  assert.equal(e.report().cancelled,1);assert.equal(g.index,original);e.stop();
});
test('profile sample includes actual CPU time and frame interval and can reset',()=>{
  let now=0;const profiler=new RideProfiler({enabled:true,now:()=>now});
  profiler.begin();now=4;profiler.end();now=16;profiler.begin();now=22;profiler.end();
  assert.deepEqual(profiler.report().frameCpu,{samples:2,meanMs:5,p50Ms:4,p95Ms:6,maxMs:6});
  assert.equal(profiler.report().frameInterval.meanMs,16);profiler.reset();assert.equal(profiler.report().frameCpu.samples,0);
});
test('comparison retains an entire 30-second 60 FPS sample instead of 600 rolling frames',()=>{
  let now=0;const profiler=new RideProfiler({enabled:true,now:()=>now,sampleLimit:3600});
  for(let i=0;i<1800;i++){now=i*1000/60;profiler.begin();now+=5;profiler.end();}
  const p=profiler.report();assert.equal(p.frameCpu.samples,1800);assert.equal(p.frameInterval.samples,1799);assert.ok(Math.abs(1000/p.frameInterval.meanMs-60)<1e-8);
});
function comparisonReport(enabled,interval=20,{optimized=enabled?10:0,pending=0,cap=60,camera='first person',ready=true,gpu=true}={}){
  return {graphics:{fps:cap,pbrEnabled:true},comparison:{ready,viewport:[1920,1080],map:'earth',route:'Tour',camera},meshoptimizer:{enabled,optimized,pending,failed:0,beforeBytes:enabled?10000:0,afterBytes:enabled?6000:0,workerMs:enabled?12:0,mainMs:enabled?3:0,error:null},frameInterval:{samples:1000,meanMs:interval,p95Ms:interval*1.5},frameCpu:{samples:1001,meanMs:interval/2},gpu:{supported:gpu,samples:gpu?150:0,stats:gpu?{total:{meanMs:interval/3}}:{}},render:{frameCalls:100,frameTriangles:10000}};
}
test('paired captures compare mean FPS and times, and preserve cumulative versus in-window optimization costs',()=>{
  const off=makeMeshoptSample(comparisonReport(false),comparisonReport(false),30.1),on=makeMeshoptSample(comparisonReport(true,16,{optimized:9}),comparisonReport(true,16),30.1);
  assert.equal(off.averages.fps,50);assert.equal(on.averages.fps,62.5);assert.equal(on.sampleJobs.optimized,1);
  const c=compareMeshoptSamples(off,on);assert.equal(c.matchedConfiguration,true);assert.equal(c.changes.fps,25);assert.equal(c.changes.cpuMs,-20);assert.equal(c.bufferSavingsPercent,40);assert.ok(c.warnings.some(w=>w.includes('warm-up')));
  const storage={getItem:k=>{assert.equal(k,COMPARISON_KEY);return JSON.stringify({off,on});}};
  assert.deepEqual(readMeshoptComparison(storage),{off,on});assert.deepEqual(readMeshoptComparison({getItem:()=>'{broken'}),{});
});
test('invalid, changed-camera and changed-graphics samples are discarded; unmatched runs and FPS cap flagged',()=>{
  const a=comparisonReport(false,1000/60),b=comparisonReport(true,1000/60,{gpu:false});
  assert.equal(makeMeshoptSample(a,a,10),null);assert.equal(makeMeshoptSample(a,comparisonReport(false,20,{ready:false}),30),null);
  assert.equal(makeMeshoptSample(a,comparisonReport(false,20,{camera:'third person'}),30),null);
  assert.equal(sampleConfigurationMatches(a,comparisonReport(false,20,{cap:30})),false);
  const off=makeMeshoptSample(a,a,30),on=makeMeshoptSample(b,b,30);assert.equal(on.averages.gpuMs,null);
  const c=compareMeshoptSamples(off,on);assert.equal(c.changes.gpuMs,null);assert.ok(c.warnings.some(w=>w.includes('FPS cap')));
  const other=comparisonReport(true,20,{camera:'third person'});assert.equal(compareMeshoptSamples(off,makeMeshoptSample(other,other,30)).matchedConfiguration,false);
});
