import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {assetFadeClock} from '../public/asset-fade.js?v=0.1.0-alpha.3-outland';
import {retainImagery,pendingImagery,terrainLightGLSL} from '../public/terrain-colour.js';
import {terrainMaterial} from '../public/dolomites-textures.js?v=alpine-realism1';

function surface(grid){
  const photo=new T.DataTexture(new Uint8Array(66*66*4),66,66);
  const {material}=terrainMaterial(new T.MeshLambertMaterial(),{},null,photo,0,0,null,null,pendingImagery(grid));
  const shader={...T.ShaderLib.lambert,uniforms:{}};
  material.onBeforeCompile(shader);
  return {material,photo,shader};
}
test('late imagery fades on the existing surface and skips a disposed copy',async()=>{
  let finish;
  const grid={satellite:null};
  retainImagery(grid,new Promise(resolve=>{finish=resolve;}));
  const job=pendingImagery(grid);
  assert.deepEqual(structuredClone(grid),{satellite:null});
  const ready=surface(grid),gone=surface(grid);
  gone.material.dispose();
  const data={rgb:new Uint8Array(66*66*4).fill(100)};
  const old=assetFadeClock.value;
  try{
    assetFadeClock.value=123;
    finish(data);await job;
    assert.equal(pendingImagery(grid),undefined);
    assert.equal(grid.satellite,data);
    assert.equal(ready.photo.image.data,data.rgb);
    assert.equal(ready.photo.version,1);
    assert.equal(gone.photo.version,0);
    assert.equal(ready.shader.uniforms.uPhotoStart.value,123);
    assert.equal(ready.shader.uniforms.uTerrainClock,assetFadeClock);
    assert.ok(ready.shader.fragmentShader.includes(terrainLightGLSL));
  }finally{assetFadeClock.value=old;ready.material.dispose();}
});
test('failed imagery leaves the fallback unchanged',async()=>{
  const grid={satellite:null};
  retainImagery(grid,Promise.reject(Error('timeout')));
  const tile=surface(grid);
  await pendingImagery(grid);
  assert.equal(tile.photo.version,0);
  assert.equal(grid.satellite,null);
  assert.equal(pendingImagery(grid),undefined);
  tile.material.dispose();
});
test('water polygons use the wet sand layer for terrain without a second blue surface',()=>{
  const {material,shader}=surface({});
  const source=shader.fragmentShader;
  assert.ok(source.includes('bool bed=kind==land_ocean||kind==land_water||kind==land_pool;'));
  assert.ok(source.includes('kind==land_sand||kind==land_dune||bed'));
  assert.ok(source.includes('float wet=bed?1.:'));
  assert.ok(!source.includes('vec3(.025,.145,.165)'));
  material.dispose();
});
