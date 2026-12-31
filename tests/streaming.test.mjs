import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareTile, SIDE, SEGMENTS, TILE_BYTES, makeIndices} from '../src/terrain.mjs';
import {TileStreamer} from '../src/streaming.mjs';

function finish(s,job=s.nextRequest()){
  assert.ok(job);
  assert.ok(s.complete(job,{...prepareTile(job.tx,job.tz),id:job.id}));
  return job;
}
test('neighboring tiles share both edge and apron samples, including negative coordinates',()=>{
  const a=prepareTile(-1,-2),b=prepareTile(0,-2),c=prepareTile(-1,-1);
  for(let i=0;i<SIDE;i++){
    for(let j=0;j<3;j++){
      assert.equal(a.heights[i*SIDE+SEGMENTS+j],b.heights[i*SIDE+j]);
      assert.equal(a.heights[(SEGMENTS+j)*SIDE+i],c.heights[j*SIDE+i]);
    }
  }
});
test('shared grid indices fit the vertex range and have expected count',()=>{
  const i=makeIndices();
  assert.equal(i.length,SEGMENTS**2*6);
  assert.equal(Math.max(...i),(SEGMENTS+1)**2-1);
});
test('center tile first, concurrency bounded, duplicates excluded',()=>{
  const s=new TileStreamer({radius:1,capacity:10,maxInFlight:1});
  s.setView(0,0,0);
  const job=s.nextRequest();
  assert.deepEqual([job.tx,job.tz],[0,0]);
  assert.equal(s.nextRequest(),null);
  finish(s,job);
  const next=s.nextRequest();
  assert.notDeepEqual([next.tx,next.tz],[0,0]);
});
test('priority uploads respect budget and residency remains unique',()=>{
  const s=new TileStreamer({radius:1,capacity:9,maxInFlight:2,uploadBudget:TILE_BYTES*2});
  s.setView(0,0,0);
  for(let i=0;i<9;i++)finish(s);
  const slots=[];
  const u=s.upload((slot)=>slots.push(slot));
  assert.equal(u.bytes,TILE_BYTES*2);
  assert.equal(s.resident.size,2);
  while(s.ready.size)s.upload(slot=>slots.push(slot));
  assert.equal(new Set(slots).size,9);
  assert.equal(s.coverage,9);
});
test('stale worker result after rapid travel is discarded',()=>{
  const s=new TileStreamer({radius:1,capacity:9});s.setView(0,0,0);
  const job=s.nextRequest();
  s.setView(19200,19200,0);
  assert.equal(s.complete(job,{...prepareTile(job.tx,job.tz),id:job.id}),false);
  assert.equal(s.ready.size,0);
  assert.equal(s.staleResults,1);
});
test('moving windows preserve overlap, reuse slots, and never exceed capacity',()=>{
  const s=new TileStreamer({radius:1,capacity:9,uploadBudget:TILE_BYTES*3});
  for(let center=-3;center<5;center++){
    s.setView(center*192,0,0);
    let job;while((job=s.nextRequest()))finish(s,job);
    let guard=0;while(s.ready.size&&guard++<10)s.upload(()=>{});
    assert.equal(s.coverage,9);
    assert.equal(s.resident.size,9);
    assert.equal(new Set([...s.resident.values()].map(v=>v.slot)).size,9);
  }
});
