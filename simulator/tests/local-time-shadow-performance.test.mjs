import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {earthSolarState} from '../public/world-clock.js';
import {SunShadows,REAL_NEAR_SUN_MS,REAL_FAR_SUN_MS} from '../public/sun-shadows.js';
import {renderSettings,graphicsPreset} from '../public/render-settings.js';
import {BikeLightControl} from '../public/bike-lights.js';
import {downsampleProcAtlas} from '../public/proctree-vegetation.js?v=alpine-realism1';

test('Earth sun follows actual time, longitude, seasons and hemisphere',()=>{
 const summer=new Date('2026-06-21T12:00:00Z'),winter=new Date('2026-12-21T12:00:00Z');
 const north=earthSolarState(55,0,summer),cold=earthSolarState(55,0,winter);
 assert.ok(north.direction[1]>.8&&cold.direction[1]<.3);
 assert.ok(earthSolarState(-55,0,winter).direction[1]>.8);
 assert.ok(north.direction[2]<0&&earthSolarState(-55,0,winter).direction[2]>0);
 const east=earthSolarState(0,90,summer),west=earthSolarState(0,-90,summer);
 assert.ok(Math.abs((east.minute-west.minute)-720)<1);
 assert.ok(east.direction[0]>.8&&west.direction[0]<-.8);
 const next=earthSolarState(55,0,new Date(+summer+60000));
 assert.ok(Math.abs(next.minute-north.minute-1)<.01);
 assert.ok(Math.abs(Math.hypot(...north.direction)-1)<1e-8);
 assert.ok(earthSolarState(80,0,winter).night);
 assert.ok(!earthSolarState(80,0,new Date('2026-06-21T00:00:00Z')).night);
 assert.equal(renderSettings({}).localTime,true);
 assert.equal(graphicsPreset('low',{localTime:true}).localTime,true);
 assert.equal(graphicsPreset('high',{localTime:false}).localTime,false);
 const bike=new BikeLightControl();assert.equal(bike.enabled(720,true,true),true);
 assert.equal(bike.enabled(0,true,false),false);
});
test('late scenery batches at most once per second without resetting static maps',()=>{
 const scene=new T.Scene(),light=new T.DirectionalLight(),renderer={shadowMap:{}};
 let selections=0;const ground=new T.Mesh(new T.PlaneGeometry(),new T.MeshBasicMaterial());
 const shadows=new SunShadows(scene,renderer,light,dynamic=>{if(!dynamic)selections++;return {casters:[],receivers:[ground],dynamicRoots:[]};});
 shadows.setRealTime(true);shadows.setFrameRate(30);
 const p=new T.Vector3(),sun=new T.Vector3(0,1,0);
 shadows.update(0,p,sun);assert.equal(selections,1);assert.equal(ground.receiveShadow,true);
 assert.equal(shadows.nextNearSun,REAL_NEAR_SUN_MS);assert.equal(shadows.nextFarSun,REAL_FAR_SUN_MS);
 light.shadow.needsUpdate=false;shadows.farLight.shadow.needsUpdate=false;
 for(let now=100;now<1000;now+=100){shadows.invalidateScenery();shadows.update(now,p,sun);}
 assert.equal(selections,1);assert.equal(light.shadow.needsUpdate,false);
 shadows.update(1000,p,sun);assert.equal(selections,2);assert.equal(light.shadow.needsUpdate,false);
 shadows.update(2000,p,sun);assert.equal(selections,2);
 // No-op setters and toggling preserve receiver/material bindings and maps.
 const depthMap={disposed:false,dispose(){this.disposed=true;}};light.shadow.map=depthMap;
 shadows.setEnabled(true);shadows.setFrequency(30);shadows.setSetting('resolution',2048);
 assert.equal(shadows.dirty,false);assert.equal(light.shadow.map,depthMap);
 shadows.setEnabled(false);assert.equal(ground.receiveShadow,true);assert.equal(light.shadow.intensity,0);
 assert.equal(depthMap.disposed,false);shadows.setEnabled(true);shadows.update(2100,p,sun);
 assert.equal(selections,3);assert.equal(ground.receiveShadow,true);assert.equal(depthMap.disposed,false);
 shadows.dispose();assert.equal(depthMap.disposed,true);
});
test('far arrays allocate actual 128px layers and preserve averaged alpha',()=>{
 const size=256,depth=15,rgba=new Uint8Array(size*size*4*depth);
 rgba.fill(100);rgba[3]=0;rgba[7]=0;
 const low=downsampleProcAtlas({size,rgba:rgba.buffer});
 assert.equal(low.size,128);assert.equal(low.rgba.byteLength,128*128*4*depth);
 assert.equal(new Uint8Array(low.rgba)[3],50);
});
