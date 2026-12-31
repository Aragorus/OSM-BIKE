import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {SunShadows} from '../public/sun-shadows.js';
import {renderSettings,readRenderSettings,saveRenderSettings,graphicsPreset} from '../public/render-settings.js';
import {bakeSpecies,bakeSpeciesDepth} from '../scripts/proctree-runtime-bake.mjs';

test('TreeGen is the default, with explicit classic selection still supported',()=>{
 assert.equal(renderSettings({}).shadowMode,'treegen');
 assert.equal(renderSettings({shadowMode:'classic'}).shadowMode,'classic');
 assert.equal(renderSettings({shadowMode:'invalid'}).shadowMode,'treegen');
 let value;const store={setItem(k,v){value=v;},getItem(){return value;}};
 saveRenderSettings({shadowMode:'treegen'},store);
 assert.equal(readRenderSettings(store).shadowMode,'treegen');
});
test('single PCF sun map uses stable proxies, excludes grass and retires unused cascade maps',()=>{
 const scene=new T.Scene(),light=new T.DirectionalLight(),renderer={shadowMap:{}};
 scene.add(light);
 const tree=new T.Mesh(new T.BoxGeometry(2,8,2),new T.MeshLambertMaterial());tree.userData.shadowCategory='tree';tree.position.y=4;
 const grass=new T.Mesh(new T.BoxGeometry(.4,1,.4),new T.MeshLambertMaterial());grass.userData.shadowCategory='grass';
 let useDepth=0;tree.userData.procTreeGenShadowDepth=()=>{useDepth++;return new T.MeshDepthMaterial();};
 scene.add(tree,grass);let roots=[];
 const shadows=new SunShadows(scene,renderer,light,dynamic=>dynamic?{dynamicRoots:roots}:{casters:[tree,grass],receivers:[tree,grass],dynamicRoots:roots});
 shadows.setFrameRate(30);shadows.setRealTime(true);
 const p=new T.Vector3(),sun=new T.Vector3(0,1,0);
 shadows.update(0,p,sun);const oldMap={disposed:false,dispose(){this.disposed=true;}};shadows.farLight.shadow.map=oldMap;
 assert.equal(shadows.setMode('treegen'),true);assert.equal(renderer.shadowMap.type,T.PCFShadowMap);assert.equal(oldMap.disposed,true);
 assert.equal(scene.children.filter(n=>n.isDirectionalLight&&n.castShadow).length,1);
 shadows.update(1,p,sun);assert.equal(shadows.casters.size,1);assert.equal(useDepth,1);assert.ok(grass.receiveShadow);
 const original=[...shadows.casters][0];light.shadow.needsUpdate=false;shadows.update(201,p,sun);assert.equal(light.shadow.needsUpdate,false);
 shadows.invalidateScenery();shadows.update(1001,p,sun);assert.equal([...shadows.casters][0],original);assert.equal(light.shadow.needsUpdate,false);
 const rider=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshLambertMaterial());scene.add(rider);roots=[rider];
 shadows.update(1201,p,sun);assert.ok(light.shadow.needsUpdate);shadows.selectPass(0);assert.ok(rider.castShadow&&original.castShadow);
 light.shadow.needsUpdate=false;shadows.update(1235,p,sun);assert.equal(light.shadow.needsUpdate,false);
 shadows.update(1401,p,sun);assert.equal(light.shadow.needsUpdate,false,'stationary caster does not redraw');
 rider.position.x=2;shadows.update(1601,p,sun);assert.equal(light.shadow.needsUpdate,true,'moving caster redraws');
 light.shadow.needsUpdate=false;
 shadows.update(1801,p,new T.Vector3(.05,1,0));assert.equal(light.shadow.needsUpdate,true,'sun catches up despite moving shadow refreshes');
 light.shadow.needsUpdate=false;shadows.update(2001,p,new T.Vector3(.1,1,0));assert.equal(light.shadow.needsUpdate,false,'real-time sun cadence');
 shadows.update(2801,p,new T.Vector3(.1,1,0));assert.equal(light.shadow.needsUpdate,true,'sun updates after interval');
 assert.equal(shadows.stats().sunMaps,1);
 shadows.setEnabled(false);assert.equal(light.shadow.intensity,0);assert.ok(grass.receiveShadow);
 shadows.setEnabled(true);shadows.update(2900,p,sun);
 assert.equal(shadows.setMode('classic'),true);assert.equal(renderer.shadowMap.type,T.BasicShadowMap);assert.equal(scene.children.filter(n=>n.isDirectionalLight&&n.castShadow).length,4);
 shadows.update(3000,p,sun);assert.equal(shadows.casters.size,2);shadows.dispose();
});
test('depth atlas is deterministic, bounded, and matches every 128px colour silhouette',()=>{
 const a=bakeSpecies('English Oak',0,128),depth=new Uint8Array(a.shadowDepth),rgba=new Uint8Array(a.rgba);
 assert.equal(depth.length,128*128*15);assert.deepEqual(a.shadowDepth,bakeSpeciesDepth('English Oak',0));
 assert.ok(depth.subarray(0,2*128*128).every(v=>v===0));
 let min=255,max=0;
 for(let i=2*128*128;i<depth.length;i++){
  assert.equal(Boolean(depth[i]),Boolean(rgba[i*4+3]));
  if(depth[i]){min=Math.min(min,depth[i]);max=Math.max(max,depth[i]);}
 }
 assert.ok(max-min>60);
});

test('new installation and migrated settings default to 60 FPS, full resolution and TreeGen shadows',()=>{
 const expected={fps:60,resolution:1,shadows:true,shadowMode:'treegen'};let saved=JSON.stringify({graphicsVersion:6,performanceVersion:1,fps:25,resolution:.5,shadows:false,shadowMode:'classic',renderDistance:500});const store={getItem:()=>saved,setItem:(key,value)=>saved=value};
 for(const source of [renderSettings(),graphicsPreset('medium'),readRenderSettings(store)])for(const [k,v] of Object.entries(expected))assert.equal(source[k],v,k);
 assert.equal(readRenderSettings(store).renderDistance,500);saveRenderSettings({fps:30,resolution:.75,shadows:false,shadowMode:'classic'},store);assert.equal(readRenderSettings(store).fps,30);assert.equal(readRenderSettings(store).resolution,.75);assert.equal(readRenderSettings(store).shadows,false);assert.equal(readRenderSettings(store).shadowMode,'classic');
});
