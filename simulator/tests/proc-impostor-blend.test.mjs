import test from 'node:test';
import assert from 'node:assert/strict';
import {procImpostorBlend,procBlendSample} from '../public/proc-impostor-blend.js';
import {procDirections} from '../public/proctree-catalog.js';

const direction=(a,e)=>[Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)];
const weights=(a,e)=>{
 const r=procImpostorBlend(direction(a,e)),all=Array(15).fill(0);
 r.layers.forEach((v,i)=>all[v]=r.weights[i]);return all;
};

test('each of the 13 existing impostor capture directions has an exact sample',()=>{
 procDirections.forEach((dir,i)=>{
   const {layers,weights}=procImpostorBlend(dir);
   assert.ok(weights[layers.indexOf(i+2)]>1-1e-9);
 });
});

test('spherical triangles reconstruct the view direction and need at most three samples',()=>{
 for(let a=0;a<Math.PI*2;a+=.061)for(let e=0;e<=Math.PI/2;e+=.043){
   const d=direction(a,e),{layers,weights}=procImpostorBlend(d);
   assert.ok(Math.abs(weights.reduce((a,b)=>a+b,0)-1)<1e-10);
   assert.ok(weights.every(w=>w>=0&&w<=1));
   assert.ok(layers.every(v=>Number.isInteger(v)&&v>=2&&v<=14));
   if(e===0)assert.ok(weights.filter(w=>w>1e-9).length<=2);
   const p=[0,0,0];layers.forEach((layer,i)=>procDirections[layer-2].forEach((v,j)=>p[j]+=v*weights[i]));
   const n=Math.hypot(...p);
   assert.ok(d.every((v,i)=>Math.abs(v-p[i]/n)<1e-8));
 }
});

test('view weights stay continuous across azimuth seams and elevation triangle edges',()=>{
 const eps=1e-6;
 for(const a of [0,Math.PI/4,Math.PI/2,Math.PI,Math.PI*1.5,Math.PI*2]){
  for(const e of [0,.28,.7,1.3,Math.PI/2]){
   const left=weights(a-eps,e),right=weights(a+eps,e);
   assert.ok(left.every((w,i)=>Math.abs(w-right[i])<1e-5));
  }
 }
 for(const a of [.13,.4,.7,1.19,2.4,4.7,5.9]){
  const x=Math.abs(Math.sin(a)),z=Math.abs(Math.cos(a));
  for(const edge of [Math.atan(Math.abs(z-x)),Math.atan(x+z)]){
   const lo=weights(a,edge-eps),hi=weights(a,edge+eps);
   assert.ok(lo.every((w,i)=>Math.abs(w-hi[i])<1e-5));
  }
 }
});

test('lower hemisphere uses the horizontal ring; depth and colour share interpolated coverage',()=>{
 for(const a of [0,.6,1.5,3.8,6]){
  const below=weights(a,-.6),level=weights(a,0);
  assert.ok(below.every((w,i)=>Math.abs(w-level[i])<1e-8));
 }
 for(const depth of [false,true]){
   const s=procBlendSample(depth);
   assert.match(s,/procViewSample\(vProcUV0/);
   assert.match(s,/procViewSample\(vProcUV1/);
   assert.match(s,/procViewSample\(vProcUV2/);
   assert.match(s,/dFdx\(vProcUV0\)/);
   assert.match(s,/procTex.rgb\/=max/);
 }
});
