import test from 'node:test';
import assert from 'node:assert/strict';
import {asyncPipelineGroups,installAsyncStreamingPipelines,installAsyncVegetationPipelines} from '../public/gpu-streaming-pipelines.js';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const pending=[],rendered=[],drawnMaterials=[],objects=new Map(),storage=new WeakMap();
 const backend={isWebGPUBackend:true,device:{createRenderPipelineAsync(){}},get(p){if(!storage.has(p))storage.set(p,{});return storage.get(p);},
  createRenderPipeline(ro,work){const state=this.get(ro.pipeline);if(!work){state.pipeline={};return;}work.push(new Promise((resolve,reject)=>pending.push({resolve:()=>{state.pipeline={};resolve();},reject})));},
  draw(ro){assert.ok(this.get(ro.pipeline).pipeline,'never draw incomplete pipelines');rendered.push(ro.object.name);drawnMaterials.push(ro.material.name??'unnamed');}};
 const renderer={backend,_currentRenderBundle:null,_objects:{get(o,m){if(!objects.has(o))objects.set(o,new Map());const materials=objects.get(o);if(!materials.has(m))materials.set(m,{object:o,material:m,pipeline:null});return materials.get(m);}},_renderObjectDirect(o,m){const ro=this._objects.get(o,m);if(!ro.pipeline){ro.pipeline={};this.backend.createRenderPipeline(ro);}this.backend.draw(ro);}};
 const material={userData:{gpuTree:true}},tree=name=>({name,userData:{woodland:true}});return {renderer,backend,pending,rendered,drawnMaterials,material,tree};
}
test('new vegetation pipeline is budgeted and skipped while ready objects keep drawing',async()=>{
 const {renderer,backend,pending,rendered,material,tree}=fixture();const old=tree('existing'),a=tree('new A'),b=tree('new B');
 renderer._renderObjectDirect(old,material);const async=installAsyncVegetationPipelines(renderer,{maxNew:1,maxPending:1});async.beginFrame();assert.equal(renderer._handleObjectFunction,renderer._renderObjectDirect);
 renderer._handleObjectFunction(a,material);renderer._renderObjectDirect(b,material);renderer._renderObjectDirect(old,material);
 assert.deepEqual(rendered,['existing','existing']);assert.equal(pending.length,1);assert.equal(async.report().deferred,1);
 async.beginFrame();renderer._renderObjectDirect(b,material);renderer._renderObjectDirect(a,material);renderer._renderObjectDirect(old,material);assert.deepEqual(rendered,['existing','existing','existing']);
 pending[0].resolve();await flush();async.beginFrame();renderer._renderObjectDirect(a,material);renderer._renderObjectDirect(b,material);assert.equal(rendered.at(-1),'new A');assert.equal(pending.length,2);
 pending[1].resolve();await flush();async.beginFrame();renderer._renderObjectDirect(b,material);assert.equal(rendered.at(-1),'new B');assert.equal(async.report().completed,2);assert.equal(async.report().inFlight,0);
 const road={name:'road',userData:{}};renderer._renderObjectDirect(road,{userData:{}});assert.equal(rendered.at(-1),'road');assert.equal(pending.length,2);
});
test('asynchronous validation errors reach the fault handler rather than hanging',async()=>{
 const {renderer,pending,material,tree}=fixture();const faults=[];const async=installAsyncVegetationPipelines(renderer,{onError:error=>faults.push(error.message)});async.beginFrame();renderer._renderObjectDirect(tree('new'),material);pending[0].reject(new Error('validation'));await flush();assert.deepEqual(faults,['validation']);assert.equal(async.report().failed,1);assert.equal(async.report().inFlight,0);
});

test('terrain scope includes Stage 7 road and deck materials, but no trees',()=>{
 assert.deepEqual(asyncPipelineGroups('terrain'),['terrain','deck','horizon']);
 assert.deepEqual(asyncPipelineGroups('vegetation'),['trees']);
 assert.deepEqual(asyncPipelineGroups('1'),['terrain','deck','horizon','trees']);
 assert.deepEqual(asyncPipelineGroups(null),[]);
});
test('terrain and bridge geometry draw simplified previews during preparation, then use full materials',async()=>{
 const {renderer,pending,rendered,drawnMaterials}=fixture(),terrain={name:'full ground',userData:{gpuTerrain:true}},deck={name:'full deck',userData:{gpuDeck:true}},horizon={name:'full horizon',userData:{gpuHorizon:true}},preview={name:'lightweight preview',userData:{}},tree={name:'tree',userData:{gpuTree:true}};
 const existing={name:'existing tile',userData:{}},incoming={name:'incoming tile',userData:{}},bridge={name:'bridge',userData:{}},mountains={name:'mountains',userData:{}};
 renderer._renderObjectDirect(existing,terrain);
 const async=installAsyncStreamingPipelines(renderer,{groups:asyncPipelineGroups('terrain'),maxNew:1,maxPending:1,fallbackMaterial:()=>preview});
 async.beginFrame();renderer._renderObjectDirect(incoming,terrain);renderer._renderObjectDirect(bridge,deck);renderer._renderObjectDirect(existing,terrain);renderer._renderObjectDirect(mountains,horizon);
 assert.deepEqual(rendered,['existing tile','incoming tile','bridge','existing tile','mountains']);assert.deepEqual(drawnMaterials,['full ground','lightweight preview','lightweight preview','full ground','lightweight preview']);assert.equal(pending.length,1);
 pending[0].resolve();await flush();async.beginFrame();renderer._renderObjectDirect(incoming,terrain);renderer._renderObjectDirect(bridge,deck);assert.deepEqual(drawnMaterials.slice(-2),['full ground','lightweight preview']);
 pending[1].resolve();await flush();async.beginFrame();renderer._renderObjectDirect(bridge,deck);renderer._renderObjectDirect(mountains,horizon);assert.deepEqual(drawnMaterials.slice(-2),['full deck','lightweight preview']);
 pending[2].resolve();await flush();async.beginFrame();renderer._renderObjectDirect(mountains,horizon);assert.equal(drawnMaterials.at(-1),'full horizon');
 renderer._renderObjectDirect({name:'tree',userData:{woodland:true}},tree);assert.equal(drawnMaterials.at(-1),'tree');assert.equal(pending.length,3);
 const report=async.report();assert.equal(report.byGroup.terrain.started,1);assert.equal(report.byGroup.deck.completed,1);assert.equal(report.byGroup.horizon.completed,1);assert.ok(report.fallbackDraws>=3);
});
