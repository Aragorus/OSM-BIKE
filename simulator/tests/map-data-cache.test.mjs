import test from 'node:test';
import assert from 'node:assert/strict';
import {MapDataCache,MapDataLoader,mapExpiry,mapProgressText,validMapBody} from '../public/map-data-cache.js';

class MemoryDisk{
  constructor(){this.entries=new Map();this.generation=0;}
  async open(){return {bytes:0,count:this.entries.size,generation:this.generation};}
  async read(key){return {entry:this.entries.get(key),generation:this.generation};}
  async write(key,value,limit,generation){if(generation===this.generation)this.entries.set(key,value);}
  async clear(){this.entries.clear();this.generation++;}
}
const metadata=()=>new Response(JSON.stringify({tiles:['https://tiles.openfreemap.org/planet/example/{z}/{x}/{y}.pbf']}),{headers:{'content-type':'application/json'}});
const jpeg=()=>new Response(Uint8Array.of(255,216,1,2,255,217),{headers:{'content-type':'image/jpeg'}});
const vector=()=>new Response(Uint8Array.of(26,1,0),{headers:{'content-type':'application/x-protobuf'}});
const terrain=()=>{const b=new Uint8Array(20);b.set([82,73,70,70,12,0,0,0,87,69,66,80]);return new Response(b,{headers:{'content-type':'image/webp'}});};

test('geographic source bytes persist across loader sessions with separate status counters',async()=>{
  const disk=new MemoryDisk(),sources={metadata,terrain,satellite:jpeg,osm:vector,detail:()=>new Response('{"elements":[]}')};
  let requests=0;
  const fetcher=async url=>{requests++;return sources[url]();};
  const first=new MapDataLoader(()=>{},new MapDataCache(disk),fetcher);
  for(const kind of Object.keys(sources))await first.fetch(kind,kind);
  assert.equal(requests,5);
  assert.equal(first.stats.osm.downloaded,3);
  assert.equal(first.stats.terrain.downloaded,1);
  assert.equal(first.stats.satellite.downloaded,1);
  const second=new MapDataLoader(()=>{},new MapDataCache(disk),fetcher);
  for(const kind of Object.keys(sources))assert.ok((await second.fetch(kind,kind)).ok);
  assert.equal(requests,5);
  assert.equal(mapProgressText(second.stats.osm),'3 cached');
  assert.equal(mapProgressText(second.stats.terrain),'1 cached');
  assert.equal(mapProgressText(second.stats.satellite),'1 cached');
  assert.equal(second.stats.osm.pending,0);
  await second.cache.clear();
  await second.fetch('osm','osm');
  assert.equal(requests,6);
});

test('freshness honors explicit provider cache directives and expires old geographic responses',async()=>{
  const disk=new MemoryDisk();
  let time=1000,requests=0;
  const cache=new MapDataCache(disk,()=>time);
  const loader=new MapDataLoader(()=>{},cache,async()=>{requests++;return new Response('{"elements":[]}',{headers:{'cache-control':'public, max-age=60'}});});
  await loader.fetch('detail','region');
  time+=59000;
  await loader.fetch('detail','region');
  assert.equal(requests,1);
  time+=2000;
  await loader.fetch('detail','region');
  assert.equal(requests,2);
  assert.equal(mapExpiry('terrain',new Headers({'cache-control':'no-store'}),time),time);
  assert.equal(mapExpiry('osm',new Headers({'cache-control':'max-age=90','age':'30'}),time),time+60000);
});

test('unavailable or invalid data never becomes a persistent cache hit',async()=>{
  const disk=new MemoryDisk(),cache=new MapDataCache(disk);
  const loader=new MapDataLoader(()=>{},cache,async url=>url==='404'?new Response(null,{status:404}):new Response('<html>error</html>'));
  await loader.fetch('satellite','404');
  await loader.fetch('osm','invalid');
  assert.equal(disk.entries.size,0);
  assert.equal(loader.stats.satellite.unavailable,1);
  assert.equal(loader.stats.satellite.pending,0);
  assert.equal(validMapBody('detail',new TextEncoder().encode('{"elements":[],"remark":"timeout"}').buffer),false);
  const offline=new MapDataLoader(()=>{},new MapDataCache({open:async()=>{throw Error('disabled');}}),async()=>jpeg());
  assert.ok((await offline.fetch('satellite','image')).ok);
  assert.equal(offline.cache.available,false);
});
