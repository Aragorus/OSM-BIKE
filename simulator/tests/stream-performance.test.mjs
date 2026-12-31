import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {once} from 'node:events';
import {localFeatures,mergeBuildings} from '../public/osm-world.js';
import {roadMatch} from '../public/osm-detail.js';
import {infrastructureSender,buildInfrastructure} from '../public/osm-infrastructure-job.js';
import {streetQueue} from '../public/street-queue.js';
import {GpuProfiler} from '../public/gpu-profiler.js';

const house=(id,l,r,props={})=>({id,p:[[l,5],[r,5],[r,25],[l,25]],holes:[],bounds:[l,5,r,25],h:8,...props});
const node=(x,z,kind='bench')=>({node:true,p:[[x,z]],t:{amenity:kind}});
test('12m indexed merge respects type, negative coordinates, distance and source priority',()=>{
 const raw=node(-13,-10);
 const detail={features:[raw]};
 const data=localFeatures(detail,[node(-2,-10),node(-1,-10),node(-2,-10,'waste_basket')],0,0,100,[]);
 assert.deepEqual(data.props.map(p=>p.slice(0,3)),[['bench',-13,-10],['bench',-1,-10],['waste_basket',-2,-10]]);
});
test('nearest road can cross many cells, and path chainage remains global in reverse',()=>{
 const p=Array.from({length:41},(_,i)=>[i*10,10]);
 const detail={features:[node(40,40)],roads:new Map([[12,p]]),roadTags:new Map([[12,{sidewalk:'right'}]])};
 const w={id:120,a:[330,10],b:[320,10]};
 assert.deepEqual(roadMatch(detail,w),{station:70,spanLength:400,tags:{sidewalk:'left'}});
 const data=localFeatures(detail,[],100,100,100,[{a:[42,-500],b:[42,500]},w]);
 assert.equal(data.props[0][3],Math.PI/2);
});
test('duplicate footprints, ring orientation, source overlap and vertically distinct floors',()=>{
 const h=house(10,10,30),v={...h,id:11,p:[h.p[2],h.p[1],h.p[0],h.p[3],h.p[2]]};
 assert.equal(mergeBuildings([h,v],null,100,100,100).length,1);
 assert.equal(mergeBuildings([v],{buildings:[h]},100,100,100).length,1);
 const parts=[{...h,part:true},{...h,part:true,base:8,h:20}];
 assert.equal(mergeBuildings([v],{buildings:parts},100,100,100).length,2);
});
test('partial wings split the parent once, without erasing unoccupied portions across tile edge',()=>{
 const buildings=[house(1,60,130),house(2,80,110,{part:true})];
 const a=mergeBuildings([],{buildings},100,100,100),b=mergeBuildings([],{buildings},200,100,100);
 assert.deepEqual(a.map(h=>h.bounds[2]-h.bounds[0]).sort(),[20,20,30]);
 assert.equal(b.length,0);
});
test('worker reuses sources, evicts old data and agrees with the fallback',async()=>{
 const url=new URL('../public/street-worker.js',import.meta.url).href;
 const worker=new Worker(`const {parentPort}=require('node:worker_threads');global.self={postMessage:r=>parentPort.postMessage(r)};global.indexedDB=null;import('${url}').then(()=>parentPort.on('message',data=>self.onmessage({data})))`,{eval:true});
 const send=infrastructureSender();
 const detail={features:[node(5,5)],buildings:[house(1,20,30)],rail:()=>false};
 const tile={objects:[node(6,5),node(90,60)],ways:[]};
 const job={east:100,north:100,size:100,vectorHouses:[],sources:[detail,tile]};
 const c=new AbortController(),fallback=streetQueue(c.signal);
 try{
  for(let id=0;id<22;id++){
   const j=id<2||id===21?job:{...job,sources:[null,{...tile}]};
   const input=send(j);
   if(id===1)assert.equal(input.additions.length,0);
   if(id===21)assert.equal(input.additions.length,2);
   const response=once(worker,'message');
   worker.postMessage({id,input,infrastructure:true});
   const [msg]=await response;
   assert.equal(msg.error,undefined);
   assert.deepEqual(msg.result,buildInfrastructure(j));
  }
  assert.deepEqual(await fallback(job,true),buildInfrastructure(job));
  const pending=fallback(job,true);c.abort();await assert.rejects(pending,{name:'AbortError'});
 }finally{await worker.terminate();}
});
test('GPU timer never blocks or nests, discards invalid samples and restores shadows after errors',()=>{
 let active=false,ready=false,disjoint=false,deleted=0;
 const gl={QUERY_RESULT_AVAILABLE:1,QUERY_RESULT:2,isContextLost:()=>false,getExtension:()=>({TIME_ELAPSED_EXT:3}),getQuery:()=>null,
 getParameter:()=>disjoint,createQuery:()=>({}),beginQuery(){assert.ok(!active);active=true;},endQuery(){assert.ok(active);active=false;},
 getQueryParameter(q,k){if(k===1)return ready;assert.ok(ready);return 1e6;},deleteQuery(){deleted++;}};
 const original=()=>{},renderer={getContext:()=>gl,shadowMap:{render:original}},profiler=new GpuProfiler();
 const sample=()=>profiler.render(renderer,f=>f(),()=>renderer.shadowMap.render());
 sample();profiler.poll();assert.equal(profiler.report().samples,0);
 ready=true;profiler.poll();assert.equal(profiler.report().stats.total.meanMs,5);
 assert.equal(profiler.report().stats.shadows.meanMs,1);
 for(let i=0;i<6;i++)sample();
 disjoint=true;profiler.poll();assert.equal(deleted,10);assert.equal(profiler.report().discarded,1);
 profiler.frame=0;assert.throws(()=>profiler.render(renderer,f=>f(),()=>{throw Error('failed draw');}));
 assert.equal(renderer.shadowMap.render,original);assert.equal(active,false);
 let calls=0;new GpuProfiler().render({getContext:()=>({...gl,getExtension:()=>null})},f=>f(),()=>calls++);
 assert.equal(calls,1);
});
