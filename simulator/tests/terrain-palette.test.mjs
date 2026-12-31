import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {reliefColour,reliefPaletteGLSL,ChunkDetailFade} from '../public/terrain-palette.js?v=alpine-realism1';
import {terrainMaterial} from '../public/dolomites-textures.js?v=alpine-realism1';
test('horizon and detailed terrain share a muted linear palette',()=>{
  const base=reliefColour(0,0,false);
  assert.deepEqual(base.toArray(),new T.Color('#4f673a').toArray());
  assert.deepEqual(reliefColour(2200,.7,false).toArray(),new T.Color('#958f88').toArray());
  assert.deepEqual(reliefColour(10,0,true).toArray(),new T.Color('#ab9c69').toArray());
  assert.ok(reliefPaletteGLSL.includes(base.r.toFixed(7)));
  const {material,detailVisibility}=terrainMaterial(new T.MeshStandardMaterial(),{},null,null);
  const shader={...T.ShaderLib.standard,uniforms:{}};
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uChunkDetail,detailVisibility);
  assert.ok(shader.fragmentShader.includes('mix(sharedColour,materialColor,chunkDetail)'));
  assert.ok(shader.fragmentShader.includes('reliefPalette(vDoloHeight,steep,uIsland)'));
  assert.ok(shader.fragmentShader.includes('step(chunkNoise,uChunkDetail)'));
  assert.ok(shader.fragmentShader.includes('rockSurfaceNormal(-vViewPosition*.9144,normal,rockDH,rockBumpStrength)'));
  assert.equal(shader.uniforms.uGroundRelief.value,1);
  assert.ok(shader.fragmentShader.includes('rockSurfaceNormal(-vViewPosition*.9144,normal,groundDH,groundBumpStrength)'));
  assert.ok(shader.fragmentShader.includes('1.-smoothstep(18.,60.,distanceM)'));
  assert.ok(shader.fragmentShader.includes('naturalPath?road.a*slabWeight:isTrack?road.a*(rutWeight+slabWeight):road.a'));
  assert.ok(shader.fragmentShader.includes('(1.-rockGround)*(1.-snowOnRock)*(1.-bedGround)'));

  assert.ok(shader.fragmentShader.includes('rockPhotoDetail,exposedDetail*valid*closeRock'));
  assert.ok(shader.fragmentShader.includes('(1.-reliefRoad)'));
  assert.ok(shader.fragmentShader.includes('rockSurfaceNormal(-vViewPosition*.9144,normal,wearDH,wearBumpStrength)'));
  assert.equal((shader.fragmentShader.match(/vec4 alpineSample\(/g)||[]).length,1);
  assert.equal((shader.fragmentShader.match(/vec3 alpineCover\(/g)||[]).length,1);
  // Two mutually exclusive paths share the rock routine: the outer relief
  // exits before the full terrain material path.
  assert.equal((shader.fragmentShader.match(/karst\(point,n,uDoloLand,/g)||[]).length,2);
  const radialExit=shader.fragmentShader.indexOf('if(rangeM>=uRenderMetres)return radialReliefColour');
  assert.ok(radialExit>0&&radialExit<shader.fragmentShader.indexOf('bool pbrActive=false'));
  assert.equal((shader.fragmentShader.match(/woodlandSample\(point,n,distanceM\)/g)||[]).length,1);
  material.dispose();
});
test('chunk detail fade starts immediately, reaches midpoint at 5s and completes after 10s',()=>{
  const fade=new ChunkDetailFade();
  assert.equal(fade.uniform.value,0);
  fade.update(5);assert.equal(fade.uniform.value,.5);
  fade.update(5);assert.equal(fade.uniform.value,1);
  fade.update(1);assert.equal(fade.uniform.value,1);
  assert.equal(new ChunkDetailFade(0).uniform.value,1);
});
