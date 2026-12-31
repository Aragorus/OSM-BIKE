import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {snowMinHeight,snowEvidence} from '../public/snow-classification.js';
import {Cover,coverCode,rasterCover,mapCover,applySnowZones} from '../public/earth-cover.js?v=alpine-realism1';
import {detailQuery,streetscapeQuery} from '../public/osm-detail.js';
import {terrainMaterial} from '../public/dolomites-textures.js?v=alpine-realism1';
import {createHorizon} from '../public/dolomites-horizon.js?v=alpine-realism1';

test('elevation and latitude without actual snow evidence never create snow',()=>{
  for(const height of [0,2205,4500,8500]){
    for(const lat of [0,25,46,-46,70]){
      assert.equal(snowEvidence([.58,.51,.42],height,lat),0);
      assert.equal(snowEvidence([.91,.92,.95],height,lat,false),0);
      assert.equal(snowEvidence([1,1,1],height,lat),0);
    }
  }
  assert.equal(snowEvidence([.91,.92,.95],2200,15),0);
  assert.ok(snowEvidence([.91,.92,.95],3200,46)>.9);
  assert.ok(snowEvidence([.91,.92,.95],3200,-46)>.9);
  assert.ok(snowEvidence([.91,.92,.95],400,72)>.9);
  assert.equal(snowEvidence([.84,.77,.62],4500,25),0);
  assert.equal(snowEvidence([.32,.55,.81],4500,25),0);
  assert.ok(snowMinHeight(15)>snowMinHeight(46));
});
test('explicit glacier / snow field tags remain authoritative even under rock and scree',()=>{
  const ring=[[0,0],[0,16],[16,16],[16,0]];
  for(const code of [Cover.ice,Cover.snow]){
    for(const other of [Cover.rock,Cover.gravel,Cover.sand]){
      assert.equal(rasterCover([{rings:[ring],code},{rings:[ring],code:other}],16,16,1,16)[0],code);
    }
  }
  assert.equal(coverCode('landcover',{natural:'glacier'}),Cover.ice);
  assert.equal(coverCode('landcover',{natural:'snowfield'}),Cover.snow);
  assert.match(detailQuery('0,0,1,1'),/glacier\|snow\|snowfield/);
  assert.match(streetscapeQuery('0,0,1,1'),/glacier\|snow\|snowfield/);
});
test('near and far shaders share the evidence gate and do not infer snow on man-made ground or water',()=>{
  const textures={snowLatitude:30};
  const {material}=terrainMaterial(new T.MeshLambertMaterial(),textures,null,null,0,0,null,null,null,null,{latitude:46});
  const shader={...T.ShaderLib.lambert,uniforms:{}};material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uSnowMinHeight.value,snowMinHeight(46));
  assert.match(shader.fragmentShader,/evidence\*climate\*snowGround/);
  assert.match(shader.fragmentShader,/evidence=mix\(evidence,snowPhoto\(photo.rgb\),confidence\)/);
  assert.doesNotMatch(shader.fragmentShader,/snowline|2350\.,3000\./);
  assert.match(shader.fragmentShader,/kind==land_grass\|\|kind==land_meadow\)snowGround\+=weight/);
  const horizon=createHorizon({x:0,z:0,cols:65,rows:65,step:64,range:4000,heights:new Int16Array(65*65).fill(10000),latitude:46},{x:0,z:0},textures);
  const far={...T.ShaderLib.lambert,uniforms:{}};horizon.root.children[0].material.onBeforeCompile(far);
  assert.equal(far.uniforms.uSnowMinHeight.value,shader.uniforms.uSnowMinHeight.value);
  assert.match(far.fragmentShader,/climate\*vistaSnow\(mountain.xz\)/);
  horizon.dispose();material.dispose();
});

test('late mapped snow updates only material coverage, without rebuilding height data',()=>{
  const size=256,rect=(l,r)=>[[l,0],[l,256],[r,256],[r,0]];
  const grid={east:0,north:0,values:new Float32Array(4225).fill(3200)};
  mapCover(grid,[{code:Cover.rock,rings:[rect(0,256)]},{code:Cover.water,rings:[rect(0,50)]}],256,256,size,1);
  let uploads=0;grid.updateSnowMaterials=()=>uploads++;
  const heights=grid.values.slice();
  assert.ok(applySnowZones(grid,[{code:Cover.ice,rings:[rect(0,100)]}],256,256,size));
  assert.equal(uploads,1);
  assert.ok(grid.land.includes(Cover.water)&&grid.land.includes(Cover.ice)&&grid.land.includes(Cover.rock));
  assert.deepEqual(grid.values,heights);
});
