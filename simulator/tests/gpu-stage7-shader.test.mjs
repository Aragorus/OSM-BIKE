import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';

// Build the actual WGSL on the CPU, no GPU or browser needed. The stage-7
// road lookup previously expanded 69 times for a single terrain material.
test('stage 7 road material lookup stays within a bounded WGSL size', async t=>{
 if(!module.registerHooks){t.skip('Node synchronous module hooks unavailable');return;}
 const hooks=module.registerHooks({resolve(specifier,context,next){return specifier==='three/webgpu'?{url:new URL('../public/vendor/three.webgpu.js',import.meta.url).href,shortCircuit:true}:next(specifier,context);}});
 globalThis.window={};globalThis.location={search:'?materialStage=7'};
 try{
  const {G,N}=await import('../public/gpu-runtime.js');
  const {createGpuTerrain}=await import('../public/gpu-terrain-material.js');
  const texture=(w,h=w,format=G.RGBAFormat)=>new G.DataTexture(new Uint8Array(w*h*(format===G.RedFormat?1:4)),w,h,format);
  const textures={local:true,terrain:new G.DataArrayTexture(new Uint8Array(4*16*16*37),16,16,37),asphalt:texture(16)};
  const material=createGpuTerrain({textures,roads:texture(514),cover:texture(66),lanes:texture(514),roadMaterials:texture(514,514,G.RedFormat),mapped:texture(258),grid:{east:0,north:0,latitude:39,longitude:2,rockFeather:true},enabled:{value:true}});
  const geo=new G.PlaneGeometry(1,1);geo.setAttribute('terrainUV',geo.attributes.uv);geo.setAttribute('color',new G.Float32BufferAttribute(Array(geo.attributes.position.count*3).fill(.5),3));
  const mesh=new G.Mesh(geo,material),scene=new G.Scene(),camera=new G.PerspectiveCamera(),sun=new G.DirectionalLight();
  scene.add(mesh,sun,camera);
  const renderer=new G.WebGPURenderer({canvas:{width:512,height:512,style:{},addEventListener(){},removeEventListener(){}}});renderer.hasFeature=()=>false;
  const builder=renderer.backend.createNodeBuilder(mesh,renderer);builder.scene=scene;builder.material=material;builder.camera=camera;builder.context.material=material;builder.lightsNode=N.lights([sun]);
  builder.build();
  const code=builder.fragmentShader,lines=code.split('\n').length;
  assert.ok(lines<6000,'excessive terrain WGSL: '+lines+' lines');
  assert.ok(code.length<300000,'excessive terrain WGSL: '+code.length+' chars');
  // Each of the four sampled corners must still be examined once for the
  // slab/concrete category, rather than deleting the road/surface blending.
  const tests=code.match(/if \( \( \( tsl_mod_float\( nodeVar\d+, 40\.0 \) == 29\.0 \) \|\| \( tsl_mod_float\( nodeVar\d+, 40\.0 \) == 28\.0 \) \) \)/g)||[];
  assert.equal(tests.length,4,'four road material corner classifications');
  assert.ok(material.specularIntensityNode);
  t.diagnostic('Generated '+lines+' WGSL fragment lines, '+code.length+' characters (CPU build only)');
  geo.dispose();material.dispose();
 }finally{hooks.deregister();delete globalThis.window;delete globalThis.location;}
});
