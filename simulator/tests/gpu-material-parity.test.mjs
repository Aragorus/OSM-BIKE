import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';

// Node-only graph construction checks: deliberately do not open a browser,
// request a GPU device or pretend that these tests validate WGSL on hardware.
test('native material graphs keep tile bindings independent and restore clothing and facade nodes',async t=>{
 if(!module.registerHooks){t.skip('Node synchronous module hooks unavailable');return;}
 const hooks=module.registerHooks({resolve(specifier,context,next){return specifier==='three/webgpu'?{url:new URL('../public/vendor/three.webgpu.js',import.meta.url).href,shortCircuit:true}:next(specifier,context);}});
 globalThis.window={};globalThis.location={search:''};
 try{
  const {G}=await import('../public/gpu-runtime.js');
  const {terrainMaterial}=await import('../public/dolomites-textures.js');
  const {createRiderOutfit}=await import('../public/rider-outfit.js');
  const {createArchitectureLibrary}=await import('../public/architecture.js');
  const {fadeMaterial}=await import('../public/asset-fade.js?v=0.1.0-alpha.3-outland');
  const ground=new G.DataArrayTexture(new Uint8Array(4*37),1,1,37);const textures={local:true,terrain:ground,asphalt:new G.DataTexture(new Uint8Array(4),1,1)};
  const base=new G.MeshStandardMaterial({vertexColors:true}),make=(id,east)=>terrainMaterial(base,textures,new G.DataTexture(new Uint8Array(4),1,1),null,east,0,null,new G.DataTexture(new Uint8Array([id,0]),1,1,G.RGFormat),null,null,{east,north:0,latitude:46,longitude:10}).material;
  const a=make(3,10),b=make(6,543.33);assert.ok(a.isNodeMaterial&&b.isNodeMaterial);assert.notEqual(a.customProgramCacheKey(),b.customProgramCacheKey());assert.ok(a.specularIntensityNode);
  const aKey=a.customProgramCacheKey();fadeMaterial(a);assert.equal(a.customProgramCacheKey(),aKey);
  const context={fillStyle:'',translate(){},scale(){},fill(){}};globalThis.document={createElement:()=>({getContext:()=>context})};globalThis.Path2D=class{};
  const skin=new G.MeshStandardMaterial({name:'Original_ThinHuman_skin'}),shorts=new G.MeshStandardMaterial({name:'Brown_riding_shorts'}),rider=new G.Group(),body=new G.SkinnedMesh(new G.BufferGeometry(),skin),bib=new G.SkinnedMesh(new G.BufferGeometry(),shorts);rider.add(body,bib);
  const outfit=createRiderOutfit(rider,{native:true});assert.equal(outfit.size,2);assert.ok(outfit.get(body).proposed.colorNode);assert.ok(outfit.get(bib).proposed.maskNode);assert.equal(outfit.get(body).proposed.name,skin.name);assert.ok(outfit.get(body).proposed.clone().colorNode);
  const lib=createArchitectureLibrary({pages:[{index:0,file:'fake.png'}],materials:[]},{native:true,loadTexture:async()=>new G.DataTexture(new Uint8Array([255,255,255,255]),1,1)});
  const geo=new G.BufferGeometry();geo.setAttribute('position',new G.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));geo.setAttribute('color',new G.Float32BufferAttribute(Array(9).fill(.5),3));const mesh=new G.Mesh(geo,new G.MeshLambertMaterial({vertexColors:true}));
  lib.attach(mesh,{used:new Set([0]),uv:[0,0,1,0,0,1],rect:Array(3).fill([0,0,512,512]).flat(),meta:[0,0,0,0,0,0],mean:Array(9).fill(32768)});await lib.ready();assert.ok(mesh.material.isNodeMaterial&&mesh.material.colorNode);assert.ok(mesh.material.clone().colorNode);assert.ok(Math.abs(geo.attributes.archMean.getX(0)-.5)<.001);assert.equal(lib.stats().failed,0);
  a.dispose();b.dispose();mesh.material.dispose();
 }finally{hooks.deregister();delete globalThis.window;delete globalThis.location;delete globalThis.document;delete globalThis.Path2D;}
});
