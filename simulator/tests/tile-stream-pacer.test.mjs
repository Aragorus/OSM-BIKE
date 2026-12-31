import test from 'node:test';
import assert from 'node:assert/strict';
import {TileStreamPacer} from '../public/tile-stream-pacer.js';
const setup=()=>{let time=0;const p=new TileStreamPacer({now:()=>time});return {p,advance:ms=>{time+=ms;}};};
test('one shared slot for terrain, scenery and texture; startup has no cooldown',()=>{
 const {p}=setup();const terrain=p.tryStart('terrain','1/2');assert.ok(terrain);
 assert.equal(p.tryStart('scenery','1/2'),null);assert.equal(p.tryStart('texture','1/2',{urgent:true}),null);
 assert.equal(p.finish(terrain),true);const scenery=p.tryStart('scenery','1/2');assert.ok(scenery);
 assert.equal(p.finish(scenery),true);assert.ok(p.tryStart('texture','1/2'));
 assert.equal(p.report().peakActive,1);
});
test('live cooldown and bounded pressure deferral; current tile can bypass cooldown',()=>{
 const {p,advance}=setup();p.setStartup(false);const first=p.tryStart('terrain','a');p.finish(first);
 assert.equal(p.tryStart('scenery','a'),null);const urgent=p.tryStart('terrain','b',{urgent:true});assert.ok(urgent);p.finish(urgent);
 advance(100);p.observeFrame({cpuMs:30,targetMs:1000/60,frameAt:100});
 assert.equal(p.tryStart('scenery','a'),null);advance(899);assert.equal(p.tryStart('scenery','a'),null);
 advance(1);const forced=p.tryStart('scenery','a');assert.ok(forced);assert.equal(p.report().forced,1);p.finish(forced);
 assert.ok(p.report().gapMs>90&&p.report().gapMs<=650);
});
test('stale completions after resetting a ride cannot release a new job',()=>{
 const {p}=setup();const old=p.tryStart('terrain','a');p.reset();const current=p.tryStart('terrain','b');
 assert.equal(p.finish(old),false);assert.equal(p.active,current);assert.equal(p.finish(current),true);
});
test('queue feedback never blocks frame, at most one sample is pending, old samples ignored',async()=>{
 const {p,advance}=setup();let done,calls=0;const queue={onSubmittedWorkDone(){calls++;return new Promise(resolve=>{done=resolve;});}};
 const frame=()=>p.observeFrame({cpuMs:2,targetMs:1000/60,frameAt:0,queue});
 frame();advance(200);frame();assert.equal(calls,1);assert.ok(p.pressure()>1);
 done();await Promise.resolve();assert.equal(p.report().queueMs,200);
 advance(500);frame();assert.equal(calls,2);p.reset();done();await Promise.resolve();assert.equal(p.report().queueMs,0);
});
