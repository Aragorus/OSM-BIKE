import test from 'node:test';
import assert from 'node:assert/strict';
import {regionalPalette,ridingSky} from '../public/earth-sky.js';
import {ClassicSky} from '../public/sky.js';
import {Scene,DirectionalLight,HemisphereLight} from '../public/vendor/three.module.js';

test('Earth sky varies continuously with coast, altitude and region',()=>{
  const sea=regionalPalette(39.8,2.7,30,.3,1),peak=regionalPalette(39.8,2.7,2500,.3,1);
  assert.ok(peak.zenith.b<sea.zenith.b);
  assert.ok(regionalPalette(59,5,30,.6,1).density>sea.density);
  assert.equal(ridingSky(null,new Map(),0,0,0),null);
  const tiles=new Map([['31/32',{data:{grid:{hasOcean:true}}}],['32/32',{data:{grid:{}}}]]);
  const sample=x=>ridingSky(()=>[39.8,2.7],tiles,x,-230,30);
  assert.ok(Math.abs(sample(-.001).density-sample(.001).density)<.00001);
  assert.ok(sample(245).density>sample(-245).density);
});
test('sky tint leaves celestial directions, night and non-Earth scenes intact',()=>{
  const sky=new ClassicSky(new Scene()),sun=new DirectionalLight(),ambient=new HemisphereLight();
  const apply=(minute,region)=>{
    sky.applyLocation(0,0,0,sun,ambient,minute,true,region);
    return [sky.uniforms.uSunDirection.value.toArray(),sky.targetBands[0].toArray()];
  };
  const palette=regionalPalette(40,2,0,.4,1);
  const noon=apply(720,null),tinted=apply(720,palette);
  assert.deepEqual(tinted[0],noon[0]);assert.notDeepEqual(tinted[1],noon[1]);
  assert.deepEqual(apply(720,null),noon);
  assert.deepEqual(apply(0,palette),apply(0,null));
  sky.dispose();
});
