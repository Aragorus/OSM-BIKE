import test from 'node:test';
import assert from 'node:assert/strict';
import {Group} from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {prepareRoof,roofPlan} from '../public/roof-plan.js';
import {structuredRoof} from '../public/roof-surfaces.js';
import {roofField,buildBuildingBatch} from '../public/osm-buildings.js';
import {buildingAttributes,readDetail} from '../public/osm-detail.js';
import {infrastructureSender,infrastructureReceiver} from '../public/osm-infrastructure-job.js';
import {buildingMask,resolveTileInputs} from '../public/earth-stream.js?v=alpine-realism1';
import {roadDetails} from '../public/road-details.js';
import {earthFrame} from '../public/earth-track.js';
import {streetQueue} from '../public/street-queue.js';
import {MapDataLoader} from '../public/map-data-cache.js';

const rectangle=[[0,0],[40,0],[40,24],[0,24]];
const court=[[10,8],[30,8],[30,16],[10,16]];
const elbow=[[0,0],[20,0],[20,10],[10,10],[10,20],[0,20]];
const area=([a,b,c])=>Math.abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))/2;
test('hipped roofs follow wings and interior courts, mansard slope breaks preserve projected area',()=>{
  for(const [p,holes,expected] of [[elbow,[],300],[rectangle,[court],800]]){
    for(const roofShape of ['hipped','mansard','gabled']){
      const h=prepareRoof({p,holes,h:13,roofHeight:3,roofShape});
      assert.ok(h.roofPlan);
      const shape=structuredRoof(h,roofField(p,h),10);
      assert.ok(shape,roofShape);
      const {roof}=shape;
      assert.ok(Math.abs(roof.reduce((s,t)=>s+area(t),0)-expected)<.001);
      assert.equal(Math.max(...roof.flat().map(p=>p[2])),13);
      if(holes.length)for(const tri of roof){
        const [x,z]=[0,1].map(k=>tri.reduce((sum,p)=>sum+p[k],0)/3);
        assert.ok(!(x>10&&x<30&&z>8&&z<16));
      }
      if(roofShape==='mansard')assert.ok(roof.flat().some(p=>Math.abs(p[2]-12.205)<.001));
    }
  }
});
test('roof pitch uses measured run, explicit heights override pitch, caps respect polygon eaves',()=>{
  const params=buildingAttributes({height:'14','roof:angle':'45','roof:shape':'hipped'});
  const h=prepareRoof({...params,p:elbow});
  assert.ok(Math.abs(roofField(h.p,h).rise-5)<1e-6);
  assert.equal(roofField(h.p,{...h,roofHeight:2}).rise,2);
  assert.equal(roofField(rectangle,{holes:[court]}).shape,'flat');
  for(const shape of ['pyramidal','dome','onion']){
    const h={p:rectangle,roofShape:shape,roofHeight:4,h:12};
    const cap=structuredRoof(h,roofField(h.p,h),8);
    assert.equal(Math.max(...cap.roof.flat().map(p=>p[2])),12);
  }
  assert.ok(!roofPlan({p:[[1,1],[1,1],[1,1]],roofShape:'hipped'}));
  assert.ok(!roofPlan({p:Array(100).fill([0,1]),roofShape:'hipped'}));
});
test('late worker output matches a warm tile, replacing the basic roof and keeping surveyed trees',async()=>{
  const p=elbow,vector={id:100,osmId:10,p,kind:'apartments',h:8,bounds:[0,0,20,20]};
  const raw=readDetail([
    {type:'way',id:10,tags:{building:'apartments',height:'12','roof:shape':'hipped','roof:height':'3'},geometry:[...p,p[0]].map(([lat,lon])=>({lat,lon}))},
    {type:'way',id:18,tags:{natural:'tree_row'},geometry:[{lat:30,lon:2},{lat:30,lon:20}]},
    {type:'node',id:20,tags:{natural:'tree',height:'17'},lat:30,lon:2},
    {type:'way',id:24,tags:{barrier:'hedge'},geometry:[{lat:40,lon:0},{lat:40,lon:20}]}
  ],{project:p=>p});
  const send=infrastructureSender(),receive=infrastructureReceiver();
  const tile={ways:[],objects:[]};
  const run=(source,upgrade=false)=>receive(structuredClone(send({sources:[source,tile],east:60,north:60,size:80,vectorHouses:[vector],heightSamples:[],upgrade})));
  let finish;
  const delayed=new Promise(resolve=>{finish=resolve;});
  const [,detail]=await resolveTileInputs([tile],[delayed],1);
  assert.equal(detail,null);
  const initial=run(detail);
  assert.equal(initial.houses.length,1);
  assert.ok(!initial.houses[0].roofPlan);
  finish(raw);
  const late=run(await delayed,true),warm=run(raw);
  assert.deepEqual(late.houses,warm.houses);
  assert.deepEqual(late.trees,warm.local.trees);
  assert.equal(late.trees.filter(([x,z])=>x===30&&z===2).length,1);
  assert.ok(late.trees.some(t=>t[2]===17&&t[6].surveyed));
  assert.ok(late.lines.some(l=>l[0]==='hedge'));
  assert.equal(late.houses.length,1);
  assert.ok(late.houses[0].roofPlan);
  const root=new Group(),batch=buildBuildingBatch(root,late.houses,()=>0);
  assert.equal(batch.next().done,false);
  assert.equal(root.children.length,0);
  for(const _ of batch){}
  assert.equal(root.children.length,1);
  const points=root.children[0].geometry.attributes.position;
  assert.ok(points.array.every(Number.isFinite));
  assert.equal(Math.max(...Array.from({length:points.count},(_,i)=>points.getY(i))),12);
  const occupied=buildingMask([{...vector,p:rectangle,bounds:[0,0,40,24],holes:[court]}]);
  assert.ok(occupied(1,1));assert.ok(!occupied(20,10));
});
test('OSM XML and partial responses are never saved, cached regional detail survives a global outage',async()=>{
  const origin=[55.6863221,12.5670176],frame=earthFrame(origin);
  const memory=new Map(),urls=[];
  const cache={read:async(k,url)=>({entry:memory.get(url),url}),save:async(ticket,k,r,data)=>memory.set(ticket.url,{data})};
  const loader=new MapDataLoader(()=>{},cache,async url=>{
    urls.push(url);
    return new Response(url.includes('private.coffee')?'<osm><remark>error</remark></osm>':JSON.stringify({elements:[{type:'node',id:2,lat:origin[0],lon:origin[1],tags:{natural:'tree'}}]}));
  });
  const control=new AbortController(),solve=streetQueue(control.signal);
  const start=()=>roadDetails(frame,control.signal,loader,undefined,bytes=>solve({bytes,origin},'decode'));
  const load=start(),[a,b]=await Promise.all([load(0,0),load(200,100)]);
  assert.equal(a,b);assert.equal(a.status.focused,true);assert.equal(a.status.trees,1);
  assert.equal(memory.size,1);assert.equal(urls.length,2);
  assert.equal(loader.stats.osm.unavailable,1);
  assert.equal((await start()(0,0)).status.trees,1);
  assert.equal(urls.length,2);
  await load(1100,0);assert.equal(urls.length,3);assert.ok(urls[2].includes('dresel'));
  await assert.rejects(solve({bytes:new TextEncoder().encode('{"elements":[],"remark":"timeout"}'),origin},'decode'),/timeout/);
  control.abort();
});

import {createScenery} from '../public/dolomites-scenery.js?v=alpine-realism1';
test('the scene swaps batches once, preserves the tile and ignores an evicted job',async t=>{
  // Exercise the real scenery update without a WebGL context or image downloads.
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:404}));
  t.mock.method(console,'warn',()=>{});
  const origin={x:0,z:0},sc=createScenery(origin,{island:false});
  t.after(()=>sc.dispose());
  const grid={cover:new Uint8Array(65536),land:new Uint8Array(4096),east:0,north:0,values:new Float32Array(20000),latitude:55,longitude:12,buildingBounds:[],vegetationZones:[]};
  const house={id:1,p:[[-30,-20],[-10,-20],[-10,-5],[-30,-5]],h:9,bounds:[-30,-20,-10,-5],kind:'house'};
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  async function load(){
    let finish;
    const late=new Promise(resolve=>{finish=resolve;});
    const data={houses:[house],trees:[],palms:[],entrances:[],props:[],objects:[],lines:[],refine:()=>late};
    const file={x:32,y:32},tile={file,segments:[],data:{grid,scenery:data}};
    sc.sync([file],new Map([['32/32',tile]]));
    await tick();
    assert.equal(sc.counts.error,0);
    return {data,finish:()=>finish({...data,houses:[prepareRoof({...house,h:14,roofHeight:4,roofShape:'hipped',explicitHeight:true})],vegetation:[],status:{source:'test'}})};
  }
  const first=await load(),group=sc.root.children[0],old=group.children[0];
  let released=0;
  old.geometry.addEventListener('dispose',()=>released++);
  first.finish();await tick();
  assert.equal(group.children[0],old);
  for(let i=0;i<8;i++)sc.update(origin,.016);
  assert.equal(sc.root.children[0],group);
  assert.equal(group.children.length,1);
  assert.notEqual(group.children[0],old);
  assert.equal(released,1);
  assert.equal(first.data.houses[0].h,14);
  assert.equal(sc.counts.detailed,1);
  assert.equal(sc.counts.buildings,1);
  sc.sync([],new Map());
  const other=await load();
  sc.sync([],new Map());
  other.finish();await tick();sc.update(origin,.016);
  assert.equal(sc.root.children.length,0);
  assert.equal(sc.counts.buildings,0);
  assert.equal(other.data.houses[0].h,9);
});

import {bindClearance} from '../public/live-roads.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
test('narrow pavements admit surveyed street trees while keeping the road and random verge clear',()=>{
  const grid={east:0,north:0};
  bindClearance(grid,[[0,0,20/M,0,6/M]]);
  assert.equal(grid.clearRoad(-5,-4),false);
  assert.equal(grid.clearRoad(-5,-4,.2),true);
  assert.equal(grid.clearRoad(-5,-2,.2),false);
});
test('roof direction follows the downhill bearing, barrel roofs and gambrels retain their changes of slope',()=>{
  const tilted=roofField(rectangle,buildingAttributes({'roof:shape':'skillion','roof:direction':'E','roof:height':'3'}));
  assert.ok(Math.abs(tilted.height([0,0]))<1e-10);
  assert.ok(Math.abs(tilted.height([40,0])-3)<1e-10);
  assert.equal(roofField(rectangle,{roofShape:'round'}).cuts.length,7);
  assert.equal(roofField(rectangle,{roofShape:'gambrel'}).cuts.length,3);
});
