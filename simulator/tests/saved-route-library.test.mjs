import test from 'node:test';
import assert from 'node:assert/strict';
import {SavedCyclingPlans,RouteMenuPreferences,recordedTrack,SAVED_PLANS_KEY} from '../public/saved-cycling-plans.js';
import {earthFrame,trackRoute,lengthOf} from '../public/earth-track.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {Routes} from '../public/routes.js';
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};};
const coords=[[55.69,12.56,20],[55.6904,12.5603,23],[55.691,12.561,null]];
const origin=coords[0].slice(0,2);

test('previously saved planner routes remain compatible and replay the exact geometry',()=>{
 const s=storage();s.setItem(SAVED_PLANS_KEY,JSON.stringify([{id:'old',coords,title:'Old plan',metres:lengthOf(coords),waypoints:[coords[0],coords[2]].map(p=>p.slice(0,2)),preference:'balanced'}]));
 const entry=new SavedCyclingPlans(s).load('old');assert.equal(entry.kind,'planned');assert.deepEqual(entry.coords,coords);assert.equal(entry.routingProvider,'BRouter');
 const route=trackRoute(entry,earthFrame(origin));assert.equal(route.points.length,3);assert.equal(route.title,'Old plan');assert.ok(Math.abs(route.points[0][1])<1e-8);assert.ok(Math.abs(route.points[0][3])<1e-8);
});
test('plan, imported GPX, and completed ride persist in same catalog; deleting removes only that entry',async()=>{
 const s=storage(),store=new SavedCyclingPlans(s),plan=store.save({coords},[coords[0],coords[2]].map(p=>p.slice(0,2)),'balanced','Planner');
 const gpx=store.saveTrack({coords,title:'GPX'});assert.equal(gpx.kind,'gpx');assert.equal(gpx.routingProvider,undefined);
 const frame=earthFrame(origin),points=coords.map((p,i)=>{const [x,z]=frame.project(p);return [i,x/M,(p[2]??0)/M,z/M,0];});
 const rec=await Routes.prototype.saveRide.call({saved:store},{id:'recording',location:'earth',earthOrigin:origin,points},'Recorded');
 assert.equal(rec.kind,'recording');assert.equal(rec.coords.length,3);rec.coords.forEach((p,i)=>{assert.ok(Math.abs(p[0]-coords[i][0])<1e-8);assert.ok(Math.abs(p[1]-coords[i][1])<1e-8);});
 const again=new SavedCyclingPlans(s);assert.deepEqual(again.load(gpx.id).coords,coords);assert.equal(again.list().length,3);assert.equal(again.load(plan.id).title,'Planner');
 again.remove(gpx.id);assert.throws(()=>again.load(gpx.id),/not found/);assert.equal(again.list().length,2);
});
test('built-in and shared removal preferences persist separately and are reversible',()=>{
 const s=storage(),prefs=new RouteMenuPreferences(s);prefs.hide('preset:mallorca');prefs.hide('preset:dolomites');prefs.hide('shared:example');
 const reopened=new RouteMenuPreferences(s);assert.equal(reopened.hidden().size,3);reopened.restore('preset:');assert.deepEqual([...reopened.hidden()],['shared:example']);reopened.restore('shared:');assert.equal(reopened.hidden().size,0);
});
test('legacy rides preserve relative samples; transport and missing GPS frames fail safely',async()=>{
 const store=new SavedCyclingPlans(storage()),points=[[0,0,10,0,0],[1,12,10,2,0],[1.8,20,10,4,0]];
 const rec=await Routes.prototype.saveRide.call({saved:store},{id:'legacy',location:'dolomites',points},'Legacy');
 assert.equal(rec.kind,'legacy');assert.deepEqual(store.load('legacy').points,points);assert.ok(rec.metres>1);
 assert.throws(()=>recordedTrack({usedTransport:true},()=>origin),/dock transfer/);assert.throws(()=>recordedTrack({points}),/GPS frame/);
});
test('a storage quota failure does not report a saved route',()=>{
 const s=storage();s.setItem=()=>{throw Error('quota');};assert.throws(()=>new SavedCyclingPlans(s).saveTrack({coords},'GPX'),/Export GPX instead/);
});
