import test from 'node:test';
import assert from 'node:assert/strict';
import {trialProfileData,trialProgress} from '../public/trial-profile.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
test('TT profile follows route elevation and exposes clamped remaining distance',()=>{
 const segment={distance:100,points:[[0,0,0],[50,20,0],[100,10,0]]};
 const data=trialProfileData(segment);assert.deepEqual(data.samples,[[0,0],[50*M,20*M],[100*M,10*M]]);
 assert.equal(trialProfileData(segment),data);assert.deepEqual(trialProgress(segment,25),{fraction:.25,remaining:75});
 assert.deepEqual(trialProgress(segment,200),{fraction:1,remaining:0});assert.deepEqual(trialProgress(segment,-1),{fraction:0,remaining:100});
});
test('long and flat TT profiles stay bounded and retain their finish point',()=>{
 const segment={points:Array.from({length:12000},(_,i)=>[i,5,0])},data=trialProfileData(segment);
 assert.ok(data.samples.length<=501);assert.ok(Math.abs(data.samples.at(-1)[0]-11999*M)<1e-6);assert.equal(data.minimum,data.maximum);
 assert.equal(trialProgress({points:[]},0).remaining,0);
});
