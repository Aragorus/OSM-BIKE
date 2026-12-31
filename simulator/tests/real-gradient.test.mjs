import test from 'node:test';
import assert from 'node:assert/strict';
import {GRADIENT_MULTIPLIER,RideGradient} from '../public/gradient.js';
import {RideSession} from '../public/ride-session.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {permittedRoadSegment} from '../public/road-policy.js';

test('full geometric gradient applies uphill, downhill and to recorded gain',()=>{
  assert.equal(GRADIENT_MULTIPLIER,1);
  const ride=new RideGradient();
  assert.equal(ride.update(.10,1),.10);
  ride.reset();
  assert.equal(ride.update(-.12,1),-.12);
  ride.reset();
  ride.update(0,1);
  assert.ok(ride.update(.10,1)>0&&ride.effective<.10,'existing gradient smoothing is retained');
  const session=new RideSession();
  session.start(0,100/M);
  session.move({x:0,y:100/M,z:0},{x:100/M,y:110/M,z:0},ride.multiplier);
  assert.ok(Math.abs(session.gain-10)<1e-8);
  assert.equal(permittedRoadSegment([0,0,0],[100,25,0]),true);
  assert.equal(permittedRoadSegment([0,0,0],[100,26,0]),false);
});
