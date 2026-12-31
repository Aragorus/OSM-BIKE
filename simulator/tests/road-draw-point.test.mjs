import test from 'node:test';
import assert from 'node:assert/strict';
import {roadDrawPoint} from '../public/road-draw-point.js';
import {drawManagedRoad} from '../public/road-workbench.js';
import {readRoadDocument,roadDocument} from '../public/road-edits.js';
test('new expansion roads can start without an existing network and retain terrain elevations',async()=>{
 for(const mapId of [530,571]){
  const pack={tileAt:()=>true,groundHeight:async(x,z)=>120+x*.01};
  const a=await roadDrawPoint(0,0,{pack}),b=await roadDrawPoint(30,0,{pack});
  const points=drawManagedRoad([a,b]),saved=readRoadDocument(roadDocument([{id:'new-road',mapId,points}])).roads[0];
  assert.equal(saved.mapId,mapId);assert.deepEqual(saved.points[0],a);assert.deepEqual(saved.points.at(-1),b);
  assert.ok(saved.points.every(p=>p[1]>=120));
 }
});
test('anchored drawing stays available and snapped elevations take precedence',async()=>{
 await assert.rejects(roadDrawPoint(0,0,{requireAnchor:true}),/existing road/);
 const hit={point:[1,87,2]};assert.deepEqual(await roadDrawPoint(0,0,{hit,requireAnchor:true,pack:{groundHeight:()=>{throw Error('unused');}}}),hit.point);
});
test('unsupported terrain, holes and failed downloads do not create sea-level roads',async()=>{
 await assert.rejects(roadDrawPoint(0,0,{pack:{tileAt:()=>false}}),/mainland/);
 await assert.rejects(roadDrawPoint(0,0,{pack:{tileAt:()=>true,groundHeight:async()=>null}}),/solid terrain/);
 await assert.rejects(roadDrawPoint(0,0,{pack:{tileAt:()=>true,groundHeight:async()=>{throw Error('offline');}}}),/offline/);
});
