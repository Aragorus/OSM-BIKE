import test from 'node:test';
import assert from 'node:assert/strict';
import {routeURL,decodeRoute,CyclingDraft,fetchCyclingRoute} from '../public/earth-router.js';
import {earthFrame,trackRoute} from '../public/earth-track.js';
import {packStorefrontAtlases} from '../public/storefronts.js';
import {mergeBuildings} from '../public/osm-footprints.js';
import {buildingAttributes,readDetail} from '../public/osm-detail.js';
import {detailedBuildings} from '../public/osm-buildings.js';
import {localFeatures} from '../public/osm-world.js';
import {buildInfrastructure} from '../public/osm-infrastructure-job.js';
import {barrierStyle,roadside} from '../public/mallorca-roadside.js?v=alpine-realism1';
import {Group} from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import clip from '../public/vendor/polygon-clipping.js';

const pins=[[55.69,12.55],[55.693,12.557],[55.695,12.56]];
const geo={type:'FeatureCollection',features:[{geometry:{type:'LineString',coordinates:[[12.55,55.69,12],[12.553,55.691,15],[12.557,55.693,18],[12.56,55.695,14]]}}]};
test('route profiles send ordered waypoints and routed geometry feeds the cycling track',async()=>{
 for(const [mode,profile] of [['balanced','trekking'],['paved','fastbike'],['trails','mtb']]){
  const url=new URL(routeURL(pins,mode));
  assert.equal(url.searchParams.get('profile'),profile);
  assert.equal(url.searchParams.get('lonlats'),'12.5500000,55.6900000|12.5570000,55.6930000|12.5600000,55.6950000');
  assert.equal(url.searchParams.get('profile:allow_ferries'),'0');
  const result=await fetchCyclingRoute(pins,mode,new AbortController().signal,async()=>({ok:true,json:async()=>geo}));
  assert.deepEqual(result.coords[1],[55.691,12.553,15]);
  assert.ok(result.metres>600);
  assert.equal(trackRoute(result,earthFrame(pins[0])).points.length,4);
 }
 assert.throws(()=>decodeRoute(geo,[[0,0],pins[2]],'paved'),/endpoint/);
 assert.throws(()=>routeURL([pins[0]],'balanced'),/waypoints/);
});
test('editing a route cancels stale calculations; undo reuses cached results',async()=>{
 let resolve,signal,calls=0;
 const draft=new CyclingDraft((p,m,s)=>{calls++;signal=s;return new Promise(r=>resolve=r);});
 draft.add(pins[0]);draft.add(pins[1]);
 const pending=draft.calculate();
 draft.add(pins[2]);assert.equal(signal.aborted,true);
 resolve('stale');assert.equal(await pending,null);assert.equal(draft.result,null);
 const ready=draft.calculate();resolve(decodeRoute(geo,pins,'balanced'));await ready;
 draft.preference('trails');draft.preference('balanced');
 assert.equal((await draft.calculate()).coords.length,4);
 assert.equal(calls,2);
});
test('dense shop atlas pages retain every native-resolution cell without overlap',()=>{
 const items=Array.from({length:192},(_,i)=>({w:116+i%11*63,h:i%2?208:152}));
 const pages=packStorefrontAtlases(items);
 assert.ok(pages.length>1);
 assert.equal(pages.reduce((s,p)=>s+p.items.length,0),items.length);
 for(const p of pages){
  assert.ok(p.width<=1024&&p.height<=1024);
  for(const a of p.items){
   assert.ok(a.left-4+a.w<=p.width&&a.top-4+a.h<=p.height);
   for(const b of p.items)if(a!==b)assert.ok(a.left+a.w<=b.left||b.left+b.w<=a.left||a.top+a.h<=b.top||b.top+b.h<=a.top);
  }
 }
});
const rect=(l,b,r,t)=>[[l,b],[r,b],[r,t],[l,t]];
const house=(id,l,b,r,t,extra={})=>({id,p:rect(l,b,r,t),bounds:[l,b,r,t],...extra});
test('partially overlapping raw/vector buildings are cut to non-overlapping footprints',()=>{
 const raw=house(123,10,10,32,28,{h:12,explicitHeight:true}),vector=house(70,23,17,45,38,{h:10});
 const output=mergeBuildings([vector],{buildings:[raw]},100,100,100);
 assert.equal(output.length,2);
 assert.deepEqual(clip.intersection(...output.map(h=>[h.p,...(h.holes??[])])),[]);
 assert.ok(output.some(h=>h.id===70&&h.bounds[2]===45));
 assert.deepEqual(raw.p,rect(10,10,32,28));
});
test('mapped upper residential part retains its height and trims a duplicated lower shell',()=>{
 const lower=house(1,0,0,16,12,{h:15,levels:5});
 const upper=house(2,0,0,16,12,buildingAttributes({'building:part':'yes','building:use':'residential','building:levels':'5','building:min_level':'1'}));
 const result=mergeBuildings([],{buildings:[lower,upper]},100,100,100);
 assert.equal(result.length,2);
 assert.equal(result.find(h=>h.id===1).h,3);
 assert.equal(result.find(h=>h.id===2).base,3);
});
test('residential window geometry is excluded even when an upper floor intersects the storefront',()=>{
 const root=new Group();
 const h=house(1,0,0,12,12,{h:10,levels:5,flat:true,shops:[{edge:0,x:6,width:8,style:'retail',name:'Test shop'}]});
 detailedBuildings(root,[h],()=>0);
 const pos=root.children[0].geometry.attributes.position;
 const upper=[],lower=[];
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
  if(x>2&&x<10&&z<-.035&&z>-.12){
   if(y<3)lower.push(y);else upper.push(y);
  }
 }
 assert.equal(lower.length,0);
 assert.ok(upper.length>0);
});
test('fence and wall materials use tagged construction, then land use',()=>{
 assert.equal(barrierStyle('fence',{material:'iron'},false),'iron');
 assert.equal(barrierStyle('fence',{fenceType:'split_rail'},true),'woodRail');
 assert.equal(barrierStyle('fence',{fenceType:'board'},true),'woodWall');
 assert.equal(barrierStyle('fence',{fenceType:'chain_link'},true),'wire');
 assert.equal(barrierStyle('wall',{material:'wood'},true),'woodWall');
 assert.equal(barrierStyle('wall',{wall:'brick'},false),'brick');
 assert.equal(barrierStyle('wall',{wall:'dry_stone'},true),'stone');
 assert.equal(barrierStyle('fence',{},true),'iron');
 assert.equal(barrierStyle('fence',{},false),'woodRail');
});
test('late raw tags replace provisional barrier styles; wood and brick render as distinct batches',()=>{
 const frame={project:p=>p};
 const geometry=[[2,2],[20,2]].map(([lat,lon])=>({lat,lon}));
 const detail=readDetail([{type:'way',id:101,tags:{barrier:'fence',material:'wood',fence_type:'board',height:'1.8',width:'0.12',colour:'brown'},geometry}],frame);
 const tile={objects:[{id:1011,t:{barrier:'fence'},p:[[2,2],[20,2]]}],ways:[]};
 const result=buildInfrastructure({sources:[detail,tile],east:30,north:30,size:30,upgrade:true,vectorHouses:[]});
 assert.equal(result.roadside.lines.length,1);
 const meta=result.roadside.lines[0][6];
 assert.equal(meta.fenceType,'board');assert.equal(meta.colour,'#79573e');assert.equal(meta.width,.12);
 const root=new Group(),grid={east:30,north:30};
 roadside(root,{lines:[...result.roadside.lines,['wall',2,5,20,5,1.3,{wall:'brick'}]]},(x,z)=>x*.03,[],grid);
 assert.ok(root.children.some(m=>m.name==='Brick walls'));
 assert.ok(root.children.some(m=>m.name==='Wooden privacy walls'));
 const count=type=>{const q=new Group();roadside(q,{lines:[['fence',2,2,20,2,1.2,{fenceType:type}]]},()=>0,[],grid);return q.children[0].geometry.attributes.position.count;};
 assert.ok(count('railing')>count('split_rail'));
});


import {SavedCyclingPlans,plannedRouteGPX,SAVED_PLANS_KEY} from '../public/saved-cycling-plans.js';
test('planned route can be named, persisted, reopened with exact routed geometry and exported',()=>{
 const cache=new Map(),storage={getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v)};
 const result=decodeRoute(geo,pins,'trails'),saved=new SavedCyclingPlans(storage);
 const entry=saved.save(result,pins,'trails','My <forest> & ride');
 assert.ok(cache.has(SAVED_PLANS_KEY));
 const reopened=new SavedCyclingPlans(storage).load(entry.id);
 assert.deepEqual(reopened.coords,result.coords);assert.deepEqual(reopened.waypoints,pins);
 assert.equal(reopened.preference,'trails');
 const draft=new CyclingDraft(()=>{throw Error('Network must not be used when reopening');});
 draft.restore(reopened);
 assert.equal(draft.result.title,'My <forest> & ride');
 assert.deepEqual(draft.result.coords,result.coords);
 const xml=plannedRouteGPX(draft.result);
 assert.match(xml,/My &lt;forest&gt; &amp; ride/);
 assert.equal((xml.match(/<trkpt /g)||[]).length,result.coords.length);
 assert.match(xml,/<ele>15.00<\/ele>/);
 draft.undo();assert.equal(draft.result,null);
 saved.remove(entry.id);assert.equal(saved.list().length,0);
});
test('failed route storage still allows portable GPX export',()=>{
 const saved=new SavedCyclingPlans({getItem:()=>null,setItem:()=>{throw Error('quota');}});
 const result=decodeRoute(geo,pins,'balanced');
 assert.throws(()=>saved.save(result,pins,'balanced','Test'),/Export GPX instead/);
 assert.match(plannedRouteGPX(result),/version="1.1"/);
});
