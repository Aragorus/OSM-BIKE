import test from 'node:test';
import assert from 'node:assert/strict';
import {streamWindows,worldStreamRadius,TERRAIN_CAMERA_FAR} from '../public/tile-window.js';
import {readRenderSettings,saveRenderSettings,renderSettings} from '../public/render-settings.js';
import {fogDistance,updateLinearFog} from '../public/stream-fog.js';
import {TexturePool} from '../public/texture-pool.js';
import {renderCommand} from '../public/render-commands.js';

const grid=map=>new Map(Array.from({length:15*15},(_,i)=>{const x=20+i%15,y=20+Math.floor(i/15);return [x+'/'+y,{mapId:map,x,y}];}));
test('all four continents stream 81 textured terrain tiles, prioritizing the rider and retaining scenery limits',()=>{
 for(const map of [0,1,530,571]){
  const index=grid(map),a=streamWindows(index,{x:27,y:27});
  assert.equal(a.ground.length,81);assert.deepEqual(a.textures,a.ground);assert.equal(a.scenery.length,25);
  assert.equal(a.textures[0],index.get('27/27'));assert.ok(a.ground.every(t=>t.mapId===map));
  const b=streamWindows(index,{x:28,y:27});
  assert.equal(b.textures.filter(t=>a.textures.includes(t)).length,72,'reused full-quality tiles when crossing a boundary');
  assert.equal(new Set(b.textures).size,81);
 }
});
test('map edges exclude unavailable tiles while smaller distance settings remain available',()=>{
 const index=grid(571),edge=streamWindows(index,{x:20,y:20});assert.equal(edge.textures.length,25);
 const near=streamWindows(index,{x:27,y:27},1);assert.equal(near.textures.length,9);assert.equal(near.ground.length,25);
 assert.equal(streamWindows(index,{x:27,y:27},2).textures.length,25);
});
test('saved settings migrate once to 9x9 while later explicit smaller selections persist',()=>{
 let saved=JSON.stringify({graphicsVersion:4,drawDistance:1,fps:30});
 const storage={getItem:()=>saved,setItem:(key,value)=>saved=value};
 assert.equal(readRenderSettings(storage).drawDistance,4);assert.equal(renderSettings().drawDistance,4);
 saveRenderSettings({drawDistance:2},storage);assert.equal(readRenderSettings(storage).drawDistance,2);
 assert.equal(JSON.parse(saved).graphicsVersion,7);assert.equal(renderCommand('/drawdistance 9x9').radius,4);
});
test('distant terrain is visible through extended distance fog, with missing edges still capped',()=>{
 const tiles=streamWindows(grid(530),{x:27,y:27}).ground,center=(31.5-27)*(1600/3);
 const limit=fogDistance(tiles,{x:center,z:center},{x:0,z:0},75,16/9,worldStreamRadius(4),true);
 assert.ok(limit>2000);assert.ok(TERRAIN_CAMERA_FAR>limit);
 const near={near:100,far:300},extended={...near},profiles=[{end:500,startFactor:.5,weight:1}];
 updateLinearFog(near,limit,20,profiles,true,1);updateLinearFog(extended,limit,20,profiles,true,4);
 assert.ok(extended.far>near.far*3);assert.ok(extended.far<=limit);
 const hole=tiles.filter(t=>!(t.x===28&&t.y===27));
 assert.ok(fogDistance(hole,{x:center,z:center},{x:0,z:0},75,16/9,worldStreamRadius(4),true)<300);
});
test('texture residency can exceed the old 96-layer limit without evicting live tiles',()=>{
 const pool=new TexturePool(255),ids=Array.from({length:205},(_,i)=>i+1),release=pool.acquire(ids);
 assert.ok(pool.canAcquire([206,207]));assert.equal(pool.entries.size,205);
 assert.equal(pool.canAcquire(Array.from({length:60},(_,i)=>300+i)),false);
 const before=pool.indices.get(1);const releaseMore=pool.acquire([206,207]);assert.equal(pool.indices.get(1),before);
 releaseMore();release();assert.ok(pool.canAcquire(Array.from({length:255},(_,i)=>300+i)));
});
