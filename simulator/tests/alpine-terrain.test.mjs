import test from 'node:test';
import assert from 'node:assert/strict';
import {alpineClimate,alpineTurf,alpineGrassSurvival,alpineTurfPatch} from '../public/alpine-terrain.js?v=alpine-realism1';
import {hillside} from '../public/hillside.js?v=alpine-realism1';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
test('alpine turf transitions gradually at Stelvio elevations without affecting lowlands',()=>{
  assert.equal(alpineTurf(46,800),0);
  assert.equal(alpineTurf(15,2700),0);
  assert.ok(alpineTurf(46,1900)>0&&alpineTurf(46,1900)<1);
  assert.equal(alpineTurf(46,2600),1);
  assert.ok(alpineGrassSurvival(46,2700)>.6);
  assert.ok(alpineGrassSurvival(46,3100)<.1);
  assert.equal(alpineGrassSurvival(46,3300),0);
  assert.equal(alpineClimate(46),1);
  assert.notEqual(alpineTurfPatch(0,0),alpineTurfPatch(15,15));
});
test('embedded alpine outcrops are bounded, deterministic and exclude roads and tunnels',()=>{
  const span=487.68, grid={east:span/M,north:span/M,latitude:46,longitude:10.4,
    cover:new Uint8Array(256*256).fill(C.meadow),land:new Uint8Array(4096).fill(C.meadow),
    clearTunnel:(x,z,r=0)=>Math.abs(z-140)>8+r};
  const roads=[[0,span/2/M,span/M,span/2/M,7/M]];
  const generate=y=>hillside(grid,grid.land,roads,[],[],()=>y,false,[]);
  const rocks=generate(2600);
  assert.ok(rocks.length>8&&rocks.length<=80);
  assert.deepEqual(rocks,generate(2600));
  for(const [x,y,z,a,r,h] of rocks){
    assert.ok(Math.abs(z-span/2)>3.5+1.6*r+.5);
    assert.ok(Math.abs(z-140)>8+1.6*r+.5);
    assert.ok(r>=.3&&r<=1.4);
  }
  assert.equal(generate(1200).length,0);
});
