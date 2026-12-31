import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {treeVariation,jitterTreeRow} from '../public/tree-variation.js';
import {localFeatures} from '../public/osm-world.js';
import {procTreeLibrary} from '../public/proctree-vegetation.js?v=alpine-realism1';
import {bakeSpecies} from '../scripts/proctree-runtime-bake.mjs';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';
import {SceneryShadows,vegetationShadowSource} from '../public/scenery-shadows.js';
import {SunShadows,sunProjectionDue} from '../public/sun-shadows.js';
import {rideLoadingState,vegetationLoadingState} from '../public/loading-state.js';

test('tree size, yaw and variant are reproducible and independent; known heights remain unchanged',()=>{
 const variations=Array.from({length:24},(_,i)=>treeVariation(i*7,20));
 assert.equal(new Set(variations.map(v=>v.variant)).size,3);
 assert.equal(new Set(variations.map(v=>v.yaw)).size,24);
 assert.ok(Math.max(...variations.map(v=>v.heightFactor))-Math.min(...variations.map(v=>v.heightFactor))>.2);
 assert.deepEqual(treeVariation(-30,20),treeVariation(-30,20));
 assert.equal(treeVariation(10,20,{heightKnown:true,crown:5}).heightFactor,1);
 assert.equal(treeVariation(10,20,{heightKnown:true,crown:5}).widthFactor,1);
});
test('inferred avenue rows vary positions but preserve a surveyed tree and tile ownership',()=>{
 const row={id:1,node:false,t:{natural:'tree_row','tree:spacing':'8'},p:[[0,10],[80,10]]};
 const tree={id:2,node:true,t:{natural:'tree',height:'12'},p:[[16,10]]};
 const detail={features:[row,tree]};
 const left=localFeatures(detail,[],40,20,40,[]).trees,right=localFeatures(detail,[],80,20,40,[]).trees;
 const all=[...left,...right],mapped=all.filter(p=>p[6].surveyed);
 assert.deepEqual(mapped.map(p=>p.slice(0,3)),[[16,10,12]]);
 assert.ok(all.some(p=>p[1]!==10)&&all.every(p=>Math.abs(p[1]-10)<=.5));
 assert.equal(new Set(all.map(p=>p.slice(0,2).join(','))).size,all.length);
 assert.deepEqual(left,localFeatures(detail,[],40,20,40,[]).trees);
 const offset=jitterTreeRow(32,10,0,8);assert.ok(Math.abs(offset[0]-32)<1.2);
});
test('startup tile bakes base first, then independent variants without removing its trees',async()=>{
 const tasks=[],ready=[];
 const fallback={populate(){return ()=>{};}};
 const workerClient={async generate(spec){tasks.push(spec.variant);return {asset:bakeSpecies(spec.name,spec.variant,512),source:'generated'};},dispose(){}};
 globalThis.document={};const lib=procTreeLibrary(fallback,{workerClient,onReady:key=>ready.push(key)});delete globalThis.document;
 const grid={east:0,north:0,latitude:38,longitude:3,cover:new Uint8Array(256**2).fill(C.wood)};
 const points=Array.from({length:20},(_,i)=>[-10-i,-12,0,6,3,false,false,{species:'Mediterranean Olive',heightKnown:true,mapped:true}]);
 const root=new T.Group();
 let update=lib.populate(root,points,grid,false,true);
 const wait=async n=>{for(let i=0;i<200&&ready.length<n;i++)await new Promise(r=>setTimeout(r,5));assert.ok(ready.length>=n);};
 assert.equal(update.bakes.size,3);await wait(1);assert.equal(tasks[0],0);
 update=lib.populate(root,points,grid,false,true);update(-10,-12);
 assert.ok(root.children.some(m=>m.visible));assert.ok(root.children.every(m=>m.userData.treeSprite));
 assert.ok([...update.bakes.values()].some(i=>lib.bakeStatus(i).status!=='ready'));
 await wait(3);
 for(const m of [...root.children]){root.remove(m);m.dispose();}
 update=lib.populate(root,points,grid);update(-10,-12);
 assert.ok([...update.bakes.values()].every(i=>lib.bakeStatus(i).status==='ready'));
 assert.equal(new Set(root.children.map(m=>m.name.match(/ v(\d)/)[1])).size,3);
 assert.ok(root.children.every(m=>!m.name.includes('LOD 1')&&!m.name.includes('LOD 2')));
 const detailed=root.children.filter(m=>m.visible&&!m.userData.treeSprite);
 assert.ok(detailed.length&&detailed.every(m=>m.geometry.index.count>6));
 const nearScene=new T.Scene();nearScene.add(root);const nearShadows=new SceneryShadows(nearScene,{includeGrass:true});
 const nearProxies=nearShadows.select(root.children,new T.Vector3(-10,0,-12),600);
 assert.equal(nearProxies.reduce((n,m)=>n+m.count,0),points.length);
 assert.ok(nearProxies.every(m=>m.geometry.index.count===6));
 const textureWidth=m=>{const shader={...T.ShaderLib.lambert,uniforms:{}};m.material.onBeforeCompile(shader);return shader.uniforms.uProcTex.value.image.width;};
 assert.ok(detailed.every(m=>textureWidth(m)===512));
 nearShadows.dispose();
 update(180,-12);const sprites=root.children.filter(m=>m.visible);
 assert.ok(sprites.length&&sprites.every(m=>m.name.includes('impostor')&&m.userData.treeSprite&&vegetationShadowSource(m)));
 const scene=new T.Scene();scene.add(root);const shadows=new SceneryShadows(scene);
 const proxies=shadows.select(sprites,new T.Vector3(180,0,-12),600);
 assert.ok(proxies.length&&proxies.reduce((n,m)=>n+m.count,0)===points.length);
 for(const proxy of proxies){
  const depth=proxy.customDepthMaterial,shader={vertexShader:T.ShaderLib.depth.vertexShader,fragmentShader:T.ShaderLib.depth.fragmentShader,uniforms:{}};
  depth.onBeforeCompile(shader);
  assert.ok(depth.alphaTest>0&&depth.side===T.DoubleSide);
  assert.match(shader.vertexShader,/viewDir/);assert.match(shader.fragmentShader,/sampler2DArray/);assert.match(shader.fragmentShader,/-0.75/);
  assert.ok(shader.uniforms.uProcTex.value.image.depth===15);assert.equal(shader.uniforms.uProcTex.value.image.width,128);assert.equal(proxy.geometry.index.count,6);
 }
 shadows.dispose();
 update(500,500);assert.ok(root.children.filter(m=>m.visible).every(m=>textureWidth(m)===128));assert.ok(root.children.filter(m=>m.visible).every(m=>m.name.includes('impostor')));
 const beforeTrim=lib.stats().textureBytes;lib.trim(performance.now()+25000);
 assert.ok(lib.stats().textureBytes<beforeTrim/10);
 update(-10,-12);assert.ok(root.children.filter(m=>m.visible).every(m=>textureWidth(m)===512));
 const matrices=root=>root.children.filter(m=>m.visible).flatMap(m=>Array.from({length:m.count},(_,i)=>Array.from(m.instanceMatrix.array.slice(i*16,i*16+16)).join(','))).sort();
 const before=matrices(root);
 for(const m of [...root.children]){root.remove(m);m.dispose();}
 const impostors=lib.populate(root,points,grid,false,true);impostors(-10,-12);
 assert.ok(root.children.every(m=>m.userData.treeSprite&&m.geometry.index.count===6));
 assert.deepEqual(matrices(root),before);assert.equal(before.length,points.length);
 assert.ok(root.children.filter(m=>m.visible).every(m=>textureWidth(m)===512));
 assert.equal(new Set(root.children.map(m=>m.name.match(/ v(\d)/)[1])).size,3);
 const onlyShadows=new SceneryShadows(scene,{includeGrass:true});
 assert.equal(onlyShadows.select(root.children,new T.Vector3(-10,0,-12),600).reduce((n,m)=>n+m.count,0),points.length);
 onlyShadows.dispose();
 for(const m of [...root.children]){root.remove(m);m.dispose();}
 update=lib.populate(root,points,grid);update(-10,-12);
 assert.deepEqual(matrices(root),before);assert.ok(root.children.some(m=>m.visible&&m.userData.woodlandNear));
 assert.deepEqual(tasks,[0,1,2]);for(const m of root.children)m.dispose();lib.dispose();
});
test('moving solar direction redraws cached near/far projections at short cadences without reselection',()=>{
 const scene=new T.Scene(),light=new T.DirectionalLight(),renderer={shadowMap:{}};
 let selections=0;const shadows=new SunShadows(scene,renderer,light,dynamic=>{if(!dynamic)selections++;return {casters:[],receivers:[],dynamicRoots:[]};});
 shadows.setFrameRate(30);
 const p=new T.Vector3(),near=shadows.mapDirection,far=shadows.farDirection,oldNear=new T.Vector3(),oldFar=new T.Vector3();
 let nearUpdates=0,farUpdates=0;
 for(let f=0;f<=30;f++){
  const t=f/30,angle=1.48+t*.002,dir=new T.Vector3(Math.sin(angle),Math.cos(angle),0);
  shadows.update(t*1000,p,dir);
  if(!oldNear.equals(near)){oldNear.copy(near);nearUpdates++;}
  if(!oldFar.equals(far)){oldFar.copy(far);farUpdates++;}
 }
 assert.ok(nearUpdates>=13&&nearUpdates<=16);assert.ok(farUpdates>=5&&farUpdates<=7);
 assert.equal(selections,2);
 assert.equal(sunProjectionDue(100,0,new T.Vector3(.0001,Math.sqrt(1-.0001**2),0),new T.Vector3(0,1,0),.1),false);
 const nearDir=near.clone();shadows.update(1100,p,new T.Vector3(Math.sin(1.482),Math.cos(1.482),0));assert.ok(near.distanceTo(nearDir)<.00015);
 shadows.dispose();
});
test('loading progress separates cached, baking, queued and fallback vegetation and gates automatic launch',()=>{
 const items=[{kind:'tree',name:'Olive',variant:0,status:'ready',source:'cache'},{kind:'tree',name:'Olive',variant:1,status:'baking'},{kind:'crop',name:'Wheat',status:'queued'},{kind:'shrub',name:'Heather',status:'failed'},{kind:'grass',name:'Fescue',status:'ready',source:'geometry'}];
 const state=vegetationLoadingState({planned:true,items});
 assert.equal(state.total,5);assert.equal(state.ready,2);assert.equal(state.cached,1);assert.equal(state.failed,1);assert.equal(state.queued,1);assert.deepEqual(state.baking,['Olive (variant 2)']);
 const ready={terrain:true,textures:true,bike:true,placements:true,detail:true};
 assert.equal(rideLoadingState({...ready,vegetation:state}).complete,false);
 assert.equal(rideLoadingState({...ready,vegetation:vegetationLoadingState({planned:true,items:items.map(i=>({...i,status:'ready'}))})}).complete,true);
 assert.equal(rideLoadingState({...ready,vegetation:vegetationLoadingState({planned:false,items:[]})}).complete,false);
 assert.equal(rideLoadingState({...ready,vegetation:vegetationLoadingState({planned:false,items},true)}).complete,true);
});
