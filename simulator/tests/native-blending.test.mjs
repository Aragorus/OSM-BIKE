import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../public/vendor/three.module.js';
import {configureNativeBlend,nativeBlendMode} from '../public/native-blending.js';
import {DirectionalFog} from '../public/directional-fog.js';
test('M2 and WMO additive and modulation enums select their authored blend factors',()=>{
 for(const [type,raw,mode,src,dst] of [['m2',3,10,THREE.OneFactor,THREE.OneFactor],['m2',4,3,THREE.SrcAlphaFactor,THREE.OneFactor],['m2',5,4,THREE.DstColorFactor,THREE.ZeroFactor],['m2',6,5,THREE.DstColorFactor,THREE.SrcColorFactor],['wmo',3,3,THREE.SrcAlphaFactor,THREE.OneFactor],['wmo',4,4,THREE.DstColorFactor,THREE.ZeroFactor],['wmo',5,5,THREE.DstColorFactor,THREE.SrcColorFactor],['wmo',10,10,THREE.OneFactor,THREE.OneFactor]]){
  const material=configureNativeBlend(new THREE.MeshBasicMaterial(),{blend:raw},{type});
  assert.equal(nativeBlendMode({blend:raw},type),mode);assert.equal(material.blending,THREE.CustomBlending);assert.equal(material.blendSrc,src);assert.equal(material.blendDst,dst);assert.equal(material.depthWrite,false);assert.equal(material.depthTest,true);assert.equal(material.alphaTest,0);
 }
});
test('foliage cutouts keep depth while glow and darkening cards never become solid cutouts',()=>{
 for(const blend of [1,2]){const m=configureNativeBlend(new THREE.MeshBasicMaterial(),{blend},{vegetation:true});assert.equal(m.transparent,false);assert.equal(m.depthWrite,true);assert.equal(m.alphaTest,.4);}
 for(const blend of [3,4,5,6]){const m=configureNativeBlend(new THREE.MeshBasicMaterial(),{blend},{vegetation:true});assert.equal(m.transparent,true);assert.equal(m.depthWrite,false);assert.equal(m.alphaTest,0);}
 const opaque=configureNativeBlend(new THREE.MeshBasicMaterial(),{blend:0});assert.equal(opaque.transparent,false);assert.equal(opaque.depthWrite,true);
});
test('effect fog tends to blend-neutral output so fog cannot reveal rectangular card backgrounds',()=>{
 const fog=new DirectionalFog({renderBufferDirect(){}},new THREE.PerspectiveCamera(),new THREE.Scene(),{});
 for(const [blend,neutral]of [[3,0],[5,1],[6,.5]]){const m=configureNativeBlend(new THREE.MeshBasicMaterial(),{blend});fog.bind(m);const shader={vertexShader:'#include <common>\n#include <fog_vertex>',fragmentShader:'#include <common>\n#include <fog_fragment>',uniforms:{}};m.onBeforeCompile(shader);assert.ok(shader.fragmentShader.includes('vec3 directionalFogColor=vec3('+neutral.toFixed(1)+')'));assert.ok(m.customProgramCacheKey().includes('native-neutral-'+neutral));}
});

test('native tree sidedness keeps Storm Peaks branch shells culled and explicit double-sided foliage visible',()=>{for(const blend of[0,1,2]){const one=configureNativeBlend(new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),{flags:0,blend},{vegetation:true});assert.equal(one.side,THREE.FrontSide);const two=configureNativeBlend(new THREE.MeshBasicMaterial(),{flags:4,blend},{vegetation:true});assert.equal(two.side,THREE.DoubleSide);}const wmo=configureNativeBlend(new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),{flags:0,blend:1},{type:'wmo'});assert.equal(wmo.side,THREE.DoubleSide);});
