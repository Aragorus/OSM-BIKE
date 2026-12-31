import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';
import {writeFileSync} from 'node:fs';

test('native water builds the original depth, waves, reflection and foam shader for each liquid kind',async t=>{
 if(!module.registerHooks){t.skip('Node synchronous module hooks unavailable');return;}
 const hooks=module.registerHooks({resolve(specifier,context,next){return specifier==='three/webgpu'?{url:new URL('../public/vendor/three.webgpu.js',import.meta.url).href,shortCircuit:true}:next(specifier,context);}});
 globalThis.window={};globalThis.location={search:'?materialStage=12'};
 try{
  const {G,N}=await import('../public/gpu-runtime.js');
  const {nativeWaterMaterial}=await import('../public/gpu-environment.js');
  const {packNativeWaterGeometry}=await import('../public/gpu-water-surface.js');
  const {LiquidRenderer}=await import('../public/water.js');
  const scene=new G.Scene();scene.fog=new G.Fog('#aabbcc',-322,460);
  const liquids=new LiquidRenderer(scene,{x:0,z:0});
  const camera=new G.PerspectiveCamera(),renderer=new G.WebGPURenderer({canvas:{width:512,height:512,style:{},addEventListener(){},removeEventListener(){}}});renderer.hasFeature=()=>false;
  const geo=new G.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  for(const [name,size] of [['liquidAuthoredTint',1],['liquidNearColor',3],['liquidFarColor',3],['liquidDepth',1],['liquidThickness',1],['liquidFlow',2],['liquidFlowGrade',1],['liquidShoreDepth',1],['liquidShoreGradient',2]])geo.setAttribute(name,new G.Float32BufferAttribute(new Float32Array(geo.attributes.position.count*size),size));
  geo.attributes.liquidDepth.setX(0,.3);geo.attributes.liquidThickness.setX(0,4);geo.attributes.liquidShoreDepth.setX(0,5);geo.attributes.liquidFlowGrade.setX(0,.2);
  geo.attributes.liquidFlow.setXY(0,.6,.8);geo.attributes.liquidShoreGradient.setXY(0,.1,.2);geo.attributes.liquidNearColor.setXYZ(0,.4,.5,.6);geo.attributes.liquidAuthoredTint.setX(0,1);
  packNativeWaterGeometry(geo);const packed=geo.attributes.liquidPackedDepth;packNativeWaterGeometry(geo);assert.equal(geo.attributes.liquidPackedDepth,packed);
  assert.deepEqual([...packed.array.slice(0,4)],Array.from(new Float32Array([.3,4,5,.2])));assert.deepEqual([...geo.attributes.liquidPackedFlow.array.slice(0,4)],Array.from(new Float32Array([.6,.8,.1,.2])));assert.deepEqual([...geo.attributes.liquidPackedNear.array.slice(0,4)],Array.from(new Float32Array([.4,.5,.6,1])));
  for(const [kind,source] of liquids.materials){
   const material=nativeWaterMaterial(source);assert.ok(material.isMeshBasicNodeMaterial);assert.equal(nativeWaterMaterial(source),material);
   const mesh=new G.Mesh(geo,material);scene.add(mesh);
   const builder=renderer.backend.createNodeBuilder(mesh,renderer);builder.scene=scene;builder.material=material;builder.camera=camera;builder.context.material=material;builder.lightsNode=N.lights([]);builder.build();
   const frag=builder.fragmentShader,vert=builder.vertexShader;if(process.env.WOW_DUMP_WATER==='1'){writeFileSync(new URL('../.local/water-'+kind+'-fragment.wgsl',import.meta.url),frag);writeFileSync(new URL('../.local/water-'+kind+'-vertex.wgsl',import.meta.url),vert);}assert.ok(frag.length<150000,kind+' excessive WGSL');
   const inputs=vert.slice(vert.indexOf('@vertex'),vert.indexOf('->',vert.indexOf('@vertex')));const vertexInputs=[...inputs.matchAll(/@location\(\s*\d+\s*\)\s+(\w+)\s*:/g)].map(m=>m[1]);
   assert.ok(vertexInputs.length<=8,kind+' exceeds WebGPU guaranteed vertex buffer limit: '+vertexInputs.join(','));if(kind!=='magma')assert.ok(vertexInputs.includes('liquidPackedDepth'));
   t.diagnostic(kind+': '+vertexInputs.length+' vertex location inputs');
   if(kind==='ocean'){assert.match(vert,/wowOceanWaves/);assert.match(frag,/wowOceanChop/);}
   if(['ocean','lake','river'].includes(kind)){assert.match(frag,/wowWaterShore/);assert.match(frag,/reflect\(/);assert.match(frag,/wowWaterPerlin/);}
   t.diagnostic(kind+': '+vert.split('\n').length+' vertex / '+frag.split('\n').length+' fragment lines');scene.remove(mesh);
  }
  assert.equal(nativeWaterMaterial(liquids.waterfalls.sheetMaterial),null,'waterfalls are not terrain liquid sheets');liquids.dispose();geo.dispose();
 }finally{hooks.deregister();delete globalThis.window;delete globalThis.location;}
});
