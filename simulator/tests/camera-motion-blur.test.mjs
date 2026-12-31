import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js';
import {CameraMotionBlur} from '../public/camera-motion-blur.js';
import {renderSettings,readRenderSettings,saveRenderSettings,graphicsPreset} from '../public/render-settings.js';
import {Atmosphere} from '../public/atmosphere.js';

const camera=()=>new T.PerspectiveCamera(60,1,.1,1000);
const projected=(m,x,y,z)=>{const p=new T.Vector4(x,y,z,1).applyMatrix4(m);return [p.x/p.w,p.y/p.w];};

test('motion blur settings persist; opt-in and 0–100 intensity',()=>{
 let saved;const storage={getItem:()=>saved,setItem:(_,s)=>saved=s};
 assert.equal(renderSettings().motionBlur,false);
 assert.equal(renderSettings().motionBlurIntensity,50);
 assert.equal(graphicsPreset('low').motionBlur,false);
 for(const intensity of [0,25,50,100]){
  saveRenderSettings({motionBlur:true,motionBlurIntensity:intensity},storage);
  assert.equal(readRenderSettings(storage).motionBlur,true);
  assert.equal(readRenderSettings(storage).motionBlurIntensity,intensity);
 }
 assert.equal(renderSettings({motionBlurIntensity:200}).motionBlurIntensity,100);
 assert.equal(renderSettings({motionBlurIntensity:-5}).motionBlurIntensity,0);
});
test('camera reprojection produces depth-dependent streaks, with sky translation removed',()=>{
 const cam=camera(),motion=new CameraMotionBlur();cam.updateMatrixWorld();
 motion.update(cam,0,50,800,600);
 cam.position.x=1;cam.updateMatrixWorld();motion.update(cam,1000/30,50,800,600);
 assert.ok(Math.abs(motion.uniforms.motionExposure.value-.5)<1e-8);
 const near=projected(motion.uniforms.motionReprojection.value,0,0,.8)[0];
 const far=projected(motion.uniforms.motionReprojection.value,0,0,.99)[0];
 assert.ok(Math.abs(near)>Math.abs(far)*5);
 assert.ok(Math.abs(projected(motion.uniforms.motionSkyReprojection.value,0,0,1)[0])<1e-10);
 cam.rotation.y=.1;cam.updateMatrixWorld();motion.update(cam,2000/30,50,800,600);
 assert.ok(Math.abs(projected(motion.uniforms.motionSkyReprojection.value,0,0,1)[0])>.1);
});
test('fixed shutter duration, stationary, disabled, resize and camera cuts',()=>{
 const cam=camera(),motion=new CameraMotionBlur();cam.updateMatrixWorld();
 motion.update(cam,0,50,800,600,'ride');
 cam.position.x=.5;cam.updateMatrixWorld();motion.update(cam,1000/60,50,800,600,'ride');
 assert.ok(Math.abs(motion.uniforms.motionExposure.value-1)<1e-8);
 motion.update(cam,2000/60,50,800,600,'ride');assert.equal(motion.uniforms.motionExposure.value,0);
 cam.position.x=1;cam.updateMatrixWorld();motion.update(cam,50,100,800,600,'fly');assert.equal(motion.uniforms.motionExposure.value,0);
 cam.position.x=2;cam.updateMatrixWorld();motion.update(cam,67,100,800,600,'fly');assert.ok(motion.uniforms.motionExposure.value>0);
 motion.update(cam,84,0,800,600,'fly');assert.equal(motion.uniforms.motionExposure.value,0);
 cam.position.x=3;cam.updateMatrixWorld();motion.update(cam,101,100,800,600,'fly');assert.equal(motion.uniforms.motionExposure.value,0);
 cam.position.x=4;cam.updateMatrixWorld();motion.update(cam,118,100,1000,600,'fly');assert.equal(motion.uniforms.motionExposure.value,0);
 cam.position.x=5;cam.updateMatrixWorld();motion.update(cam,1000,100,1000,600,'fly');assert.equal(motion.uniforms.motionExposure.value,0);
});
test('blur renders the world only once and keeps disabled direct path',()=>{
 let draws=0,passes=0;
 const renderer={getRenderTarget:()=>null,setRenderTarget(){},capabilities:{maxSamples:4},getDrawingBufferSize:s=>s.set(32,32),render(){passes++;}};
 const effect=new Atmosphere(renderer,{hdr:false}),cam=camera();cam.updateMatrixWorld();
 const draw=(motionBlur,motionBlurIntensity,now)=>effect.render(cam,null,{motionBlur,motionBlurIntensity,filmGrain:0,antiAliasing:0,bloom:false},()=>draws++,null,null,{now});
 draw(false,50,0);assert.equal(passes,0);
 draw(true,50,30);assert.equal(passes,1);
 cam.position.x=.3;cam.updateMatrixWorld();draw(true,50,60);assert.equal(passes,2);
 assert.ok(effect.motionBlur.uniforms.motionExposure.value>0);
 draw(true,0,90);assert.equal(passes,2);assert.equal(draws,4);
 effect.dispose();
});
