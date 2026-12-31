import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {woodlandLibrary} from '../public/woodland.js?v=nvidia-bark-1';
import {SceneryShadows} from '../public/scenery-shadows.js?v=forest2';
import {createScenery} from '../public/dolomites-scenery.js?v=alpine-realism1';
import {decodeGrid} from '../public/dolomites-grid.js';
import {detailHeights} from '../public/terrain-detail.js';
import {earthFrame} from '../public/earth-track.js';
import {reliefAxis,VIEW_RANGE} from '../public/relief-overview.js';
import {createHorizon} from '../public/dolomites-horizon.js?v=alpine-realism1';
import {rideWindow,preloadSources,tileDistanceSquared,MAX_SCENERY_RADIUS} from '../public/osm-distance.js';
import {readRenderSettings,saveRenderSettings,graphicsPreset} from '../public/render-settings.js';
import {flyCommand,flyStep} from '../public/fly-controls.js';
import {WorldChat} from '../public/chat.js';

test('both tree draws receive shadows, with one silhouette casting at each distance',()=>{
 const scene=new T.Scene(),group=new T.Group(),lib=woodlandLibrary(),shadows=new SceneryShadows(scene);
 scene.add(group);group.scale.setScalar(1/.9144);
 const move=lib.populate(group,[[0,0,0,11,3]],{east:0,north:0});
 const [near,far]=group.children;
 assert.ok(near.receiveShadow&&far.receiveShadow&&far.userData.treeSprite);
 for(const d of [90,130,175,235]){
   move(0,d);
   const p=shadows.select(group.children,new T.Vector3(0,0,d/.9144),600);
   assert.equal(p.length,1);assert.equal(p[0].count,1);
   assert.ok(shadows.proxies.has(d<160?near:far));
   if(d>160)assert.equal(p[0].customDepthMaterial.map,far.material.map);
 }
 for(const mesh of [near,far]){
   const shader={...T.ShaderLib.lambert,uniforms:{}};
   mesh.material.onBeforeCompile(shader);
   assert.match(shader.fragmentShader,mesh===near?/pattern < vLeaves.x/:/pattern >= vLeaves.x/);
 }
 shadows.dispose();lib.dispose();
});

test('outer tiles contain only sprites and transfer to the inner scene once',()=>{
 const scene=createScenery({x:0,z:0},{foliage:new T.Texture()});
 const file={x:34,y:32},grid=decodeGrid(new Float32Array(4225).fill(50).buffer,34,32);
 grid.land=new Uint8Array(4096);
 const scenery={trees:[[-1150,-9,10,3]],houses:[]};
 const tiles=new Map([['34/32',{file,data:{grid,scenery},segments:[]}]]);
 scene.sync([],tiles,4,[file]);
 assert.equal(scene.counts.error,0);assert.equal(scene.root.children.length,1);
 const group=scene.root.children[0];
 assert.ok(group.children.length&&group.children.every(o=>o.userData.treeSprite));
 scene.sync([file],tiles,4,[file]);assert.equal(scene.counts.error,0);
 assert.equal(scene.root.children.length,1);assert.ok(!group.parent);
 scene.sync([],tiles,2,[]);assert.equal(scene.root.children.length,0);scene.dispose();
});

test('finer relief preserves the coarse perimeter and replaces only the centre blocks',async()=>{
 const step=60.96,axis=reliefAxis(step),heights=new Int16Array(513**2).fill(40);
 const raster=new Float32Array(512**2).fill(70);
 const detail=await detailHeights(earthFrame([39,3]),async()=>raster,new AbortController().signal,0,0,step,heights);
 assert.equal(detail[128*257+128],70);
 for(let i=0;i<257;i++)for(const j of [i,256*257+i,i*257,i*257+256])assert.equal(detail[j],10);
 const h=createHorizon({axis,step,cols:513,rows:513,x:-axis[256],z:-axis[256],range:VIEW_RANGE,detail,heights},{x:0,z:0},{});
 const mesh=()=>h.root.getObjectByName('Mountain relief 3/3').geometry;
 assert.equal(mesh().attributes.position.count,129**2);
 const n=mesh().index.count;
 const grid=decodeGrid(new Float32Array(4225).fill(50).buffer,32,32);
 h.setTile(grid);h.update(0,0);assert.ok(mesh().index.count<n);
 h.setTile(grid,false);h.update(0,0);assert.equal(mesh().index.count,n);h.dispose();
});

test('custom metres persist and separate source prefetch from visible tiles',async()=>{
 let saved;
 const storage={getItem:()=>saved,setItem:(_,s)=>saved=s};
 saveRenderSettings({renderDistance:1437,loadDistance:3197},storage);
 assert.equal(readRenderSettings(storage).renderDistance,1437);
 assert.equal(readRenderSettings(storage).loadDistance,3197);
 assert.equal(saveRenderSettings({renderDistance:2390,loadDistance:500},storage).loadDistance,2390);
 assert.equal(graphicsPreset('medium').renderDistance,1950);
 const index=new Map();
 for(let x=24;x<40;x++)for(let y=24;y<40;y++)index.set(x+'/'+y,{x,y});
 const near=rideWindow(index,0,0,800),far=rideWindow(index,0,0,2580);
 assert.ok(near.ground.length<far.ground.length);assert.ok(far.scenery.length<=25);assert.ok(far.scenery.every(t=>tileDistanceSquared(t,0,0)<=MAX_SCENERY_RADIUS**2));
 const calls=[],controller=new AbortController();
 const preload=preloadSources([[earthFrame([39,3]).tiles(14),key=>calls.push(key),48]],controller.signal);
 preload(0,0,3100);preload(0,0,3100);await new Promise(r=>setImmediate(r));
 assert.equal(calls.length,1);controller.abort();preload(0,0,3100);await Promise.resolve();assert.equal(calls.length,1);
});
test('5000 m selects the full terrain disc, caps preload, and preserves the close scenery window',()=>{
 let saved;const storage={getItem:()=>saved,setItem:(_,s)=>saved=s};
 saveRenderSettings({renderDistance:5000,loadDistance:300,distantImageryRange:30000},storage);
 const settings=readRenderSettings(storage);
 assert.equal(settings.renderDistance,5000);assert.equal(settings.loadDistance,5000);assert.equal(settings.drawDistance,11);assert.equal(settings.distantImageryRange,30000);
 assert.equal(saveRenderSettings({renderDistance:9000,loadDistance:9000},storage).renderDistance,5000);
 const index=new Map();for(let x=19;x<=45;x++)for(let y=19;y<=45;y++)index.set(x+'/'+y,{x,y});
 const near=rideWindow(index,0,0,2900),far=rideWindow(index,0,0,5000);
 assert.ok(far.ground.length>near.ground.length*2);assert.ok(far.scenery.length<=25);assert.ok(far.scenery.every(t=>tileDistanceSquared(t,0,0)<=MAX_SCENERY_RADIUS**2));
 assert.ok(far.ground.includes(index.get('42/32')));assert.ok(!far.ground.includes(index.get('43/32')));
 assert.deepEqual(far.ground,far.textures);
});

test('fly on/off intercept chat before networking and preserve vertical controls',async()=>{
 const changes=[];
 const chat={active:true,input:{},status:{},close(){},onCommand:m=>flyCommand(m,v=>changes.push(v))};
 for(const text of ['fly on',' FLY off ','/fly ON','fly off']){
   chat.input.value=text;await WorldChat.prototype.send.call(chat);assert.equal(chat.outgoing,null);
 }
 assert.deepEqual(changes,[true,false,true,false]);assert.equal(flyCommand('fly on a plane'),false);
 assert.equal(flyStep(1,0,0,0,1,1,30).dy,30);assert.equal(flyStep(1,0,0,0,-1,1,30).dy,-30);
});


test('impostors-only fallback keeps nearby trees and understory as visible sprites',()=>{
 const scene=new T.Scene(),group=new T.Group(),lib=woodlandLibrary();
 scene.add(group);
 const points=[[0,0,0,11,3],[-3,0,0,2,2],[-5,0,0,1.8,5],[-8,0,0,1.5,8]];
 const grid={east:0,north:0,latitude:38,longitude:3};
 const move=lib.populate(group,points,grid,false,true,true);
 move(0,0);
 assert.ok(group.children.every(m=>m.userData.treeSprite&&m.geometry.index.count===6));
 assert.ok(group.children.filter(m=>m.visible).reduce((n,m)=>n+m.count,0)>=2);
 const near=group.children.find(m=>m.visible);
 const shader={...T.ShaderLib.lambert,uniforms:{}};near.material.onBeforeCompile(shader);
 assert.match(shader.fragmentShader,/false/);
 lib.dispose();
});

test('discs include all intersecting tiles but not square corners, even between tile centres',()=>{
 const span=1600/3*.9144,index=new Map();
 for(let x=15;x<=48;x++)for(let y=15;y<=48;y++)index.set(x+'/'+y,{x,y});
 const d2=(t,x,z)=>{
  const left=(31-t.x)*span,right=left+span,bottom=(31-t.y)*span,top=bottom+span;
  return (x-Math.max(left,Math.min(x,right)))**2+(z-Math.max(bottom,Math.min(z,top)))**2;
 };
 for(const [x,z] of [[0,0],[span/2,span/2],[123.4,-432.1],[-1000.2,742.9]])for(const radius of [250,800,1950,5000]){
  const win=rideWindow(index,x,z,radius);
  assert.deepEqual(new Set(win.ground),new Set([...index.values()].filter(t=>d2(t,x,z)<=radius**2+1e-8)));
  const expected=[...index.values()].filter(t=>d2(t,x,z)<=Math.min(radius,MAX_SCENERY_RADIUS)**2+1e-8);
  assert.ok(expected.length<=25);
  assert.deepEqual(new Set(win.scenery),new Set(expected));
 }
});
