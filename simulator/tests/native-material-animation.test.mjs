import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../public/vendor/three.module.js';
import {decodeTask} from '../public/asset-decode-tasks.js';
import {bindWaterfallMaterial,updateWaterfallMaterial,parseWaterfallMaterials} from '../public/native-waterfall.js';
function fixture(){
 const m=new ArrayBuffer(1024),v=new DataView(m);v.setUint32(60,3,true);v.setUint32(64,304,true);for(let i=0;i<3;i++){v.setFloat32(304+i*48,i===1?1:0,true);v.setFloat32(312+i*48,i===2?1:0,true);v.setFloat32(332+i*48,1,true);}
 v.setUint32(128,1,true);v.setUint32(132,448,true);v.setUint32(96,1,true);v.setUint32(100,500,true);v.setUint32(20,1,true);v.setUint32(24,560,true);v.setUint32(560,2000,true);
 v.setUint16(500,1,true);v.setUint16(502,0,true);v.setUint32(504,1,true);v.setUint32(508,600,true);v.setUint32(512,1,true);v.setUint32(516,608,true);v.setUint32(600,2,true);v.setUint32(604,616,true);v.setUint32(608,2,true);v.setUint32(612,624,true);v.setUint32(620,2000,true);v.setFloat32(640,1,true);v.setUint32(152,1,true);v.setUint32(156,660,true);
 const model=new ArrayBuffer(1032),header=new DataView(model);new Uint8Array(model).set(new TextEncoder().encode('MD21'));header.setUint32(4,1024,true);new Uint8Array(model,8).set(new Uint8Array(m));
 const skin=new ArrayBuffer(132),s=new DataView(skin);s.setUint32(0,0x4e494b53,true);for(const [p,n]of [[4,3],[8,48],[12,3],[16,54],[28,1],[32,60],[36,1],[40,108]])s.setUint32(p,n,true);for(let i=0;i<3;i++){s.setUint16(48+i*2,i,true);s.setUint16(54+i*2,i,true);}s.setUint16(70,3,true);s.setInt16(116,-1,true);s.setUint16(122,1,true);s.setUint16(128,65535,true);
 return{model,skin};
}
test('ordinary scenery decodes and plays native looping UV tracks without a waterfall flag',async()=>{
 const {model,skin}=fixture(),data=await decodeTask('m2',[model,skin,{}]);assert.equal(data.materialAnimations.length,1);assert.equal(data.secondaryUvs.length,6);
 const material=new THREE.MeshBasicMaterial();const state=bindWaterfallMaterial(material,data.materialAnimations[0]);updateWaterfallMaterial(material,0);assert.equal(state.first.value.elements[7],0);updateWaterfallMaterial(material,1);assert.ok(Math.abs(state.first.value.elements[7]-.5)<1e-6);updateWaterfallMaterial(material,2.5);assert.ok(Math.abs(state.first.value.elements[7]-.25)<1e-6);
});
test('unsupported generic effect layers retain static geometry instead of rejecting an entire model',async()=>{
 const {model,skin}=fixture();new DataView(skin).setUint16(122,3,true);const data=await decodeTask('m2',[model,skin,{}]);assert.equal(data.batches.length,1);assert.equal(data.materialAnimations,undefined);assert.throws(()=>parseWaterfallMaterials(model,skin,data.batches),/Unsupported/);
});
