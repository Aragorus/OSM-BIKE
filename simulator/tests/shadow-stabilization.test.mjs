import test from 'node:test';
import assert from 'node:assert/strict';
import {stabilizedShadowCenter} from '../public/shadow-stabilization.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
test('shadow center remains on the same texel for small movements',()=>{
  const dir={x:1,y:0,z:0};
  const a=stabilizedShadowCenter({x:0,y:0,z:0},dir,50,100);
  const b=stabilizedShadowCenter({x:.1,y:.1,z:.1},dir,50,100);
  assert.ok(distance(a,b)<1e-8);
  const c=stabilizedShadowCenter({x:0,y:0,z:1.1},dir,50,100);
  assert.ok(Math.abs(distance(a,c)-1)<1e-8);
});
test('overhead and zero directions remain finite',()=>{
  const p={x:12,y:4,z:9};
  for(const d of [{x:0,y:1,z:0},{x:0,y:0,z:0}]){
    assert.ok(Object.values(stabilizedShadowCenter(p,d,50,512)).every(Number.isFinite));
  }
});
