import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveTileInputs} from '../public/earth-stream.js?v=alpine-realism1';
import {elevationSource} from '../public/live-elevation.js';

test('required terrain and OSM complete without waiting indefinitely for optional imagery and detail',async()=>{
  const results=await resolveTileInputs([Promise.resolve('DEM'),Promise.resolve('vectors')],[new Promise(()=>{}),Promise.resolve('detail')],5);
  assert.deepEqual(results,['DEM','vectors',null,'detail']);
  const all=await resolveTileInputs([Promise.resolve('DEM'),Promise.resolve('vectors')],[Promise.resolve('imagery'),Promise.resolve('detail')],5);
  assert.deepEqual(all,['DEM','vectors','imagery','detail']);
  await assert.rejects(resolveTileInputs([Promise.reject(Error('no roads'))],[Promise.reject(Error('no imagery'))],5),/no roads/);
});
test('failed high detail elevations fall back to a real parent DEM and aborts propagate',async()=>{
  const load=elevationSource(async z=>{if(z===13)throw Error('temporary provider failure');return new Float32Array(512*512).fill(321);});
  assert.equal((await load(13,2,2))[0],321);
  const aborted=elevationSource(async()=>{throw new DOMException('cancelled','AbortError');});
  await assert.rejects(aborted(13,2,2),{name:'AbortError'});
});
