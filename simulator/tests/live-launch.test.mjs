import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MapDataLoader,mapProgressText} from '../public/map-data-cache.js';
import {loadWaterDefaults} from '../public/water-settings.js';

// Exercise the actual browser launch handler with controlled provider responses.
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const handler=app.slice(app.indexOf('async function loadPendingLaunch(){'),app.indexOf('\nfunction queueRideLaunch()'));
function harness({route=null,fail=false}={}){
 const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,{hidden:true,textContent:''});return elements.get(id);};
 const request={lat:36.7,lon:-4.4},launch={location:'earth',route};
 const result={selected:0,cleanup:0,rendered:0,readTour:0};
 const map={route:{points:[]},spawn:[0,0,0,0],textures:{dispose(){}}};
 const context={pendingLaunch:launch,autoJoinPending:true,launchEpoch:1,START_LOCATIONS:[{id:'earth',mapId:8}],DOLOMITES_ID:8,benchmarkEnabled:false,stageActive:false,stageStartupFault:null,
 document:{documentElement:{hasAttribute:()=>true}},earthController:null,$,MapDataLoader,mapProgressText,rideParams:new URLSearchParams(),
 readTour:async()=>{result.readTour++;return request;},liveMap:async(req,signal,loader)=>{
  assert.ok(loader instanceof MapDataLoader);assert.ok(signal instanceof AbortSignal);
  assert.equal(req,route?.earth??request);loader.stats.osm.requested=1;loader.stats.osm.cached=1;loader.emit();
  if(fail)throw Error('Provider unavailable');return map;
 },attachTour(){},earthTextures:null,earthPosition:null,geolocate:()=>({}),navigation:null,EarthNavigation:class{},tiles:new Map(),
 selectStart:(id,spawn)=>{assert.equal(id,'earth');assert.equal(spawn,map.spawn);result.selected++;},
 routes:{render(){result.rendered++;}},console:{error(){}},returnToMenu:show=>{assert.equal(show,false);result.cleanup++;},failedLaunch:null};
 const run=new Function(...Object.keys(context),handler+'\nreturn async()=>{await loadPendingLaunch();return failedLaunch;}')(...Object.values(context));
 return {run,result,$,launch};
}

test('map position launch initializes data loader and selects streamed world',async()=>{
 const h=harness({route:{earth:{lat:39.8,lon:2.8}}});
 assert.equal(await h.run(),null);assert.equal(h.result.selected,1);assert.equal(h.result.cleanup,0);
 assert.equal(h.$('map-loading-osm').textContent,'1 cached');assert.equal(h.$('map-load-details').hidden,false);
});
test('built-in route launch initializes data loader and reads the route',async()=>{
 const h=harness({route:{preset:true}});await h.run();assert.equal(h.result.readTour,1);assert.equal(h.result.selected,1);
});
test('provider failure remains on loading screen and preserves the same start for retry',async()=>{
 const h=harness({route:{earth:{lat:39.8,lon:2.8}},fail:true});assert.equal(await h.run(),h.launch);
 assert.equal(h.result.cleanup,1);assert.equal(h.result.selected,0);assert.equal(h.$('loading-status').textContent,'Provider unavailable');
 assert.equal(h.$('ride-loading').hidden,false);assert.equal(h.$('retry-world-load').hidden,false);
});
test('bundled water defaults placeholder does not override player settings',async()=>{
 const data=readFileSync(new URL('../public/data/water-defaults.json',import.meta.url),'utf8');
 assert.equal(await loadWaterDefaults({fetch:async()=>new Response(data),storage:{setItem(){assert.fail('Must not overwrite local settings');}}}),false);
});

