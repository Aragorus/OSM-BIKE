import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';

test('native flora shader samples the sprite array and discards transparent/faded pixels',async t=>{
 if(!module.registerHooks){t.skip('Node synchronous module hooks unavailable');return;}
 const hooks=module.registerHooks({resolve(specifier,context,next){return specifier==='three/webgpu'?{url:new URL('../public/vendor/three.webgpu.js',import.meta.url).href,shortCircuit:true}:next(specifier,context);}});
 globalThis.window={};globalThis.location={search:'?materialStage=11'};
 try{
  const {G,N}=await import('../public/gpu-runtime.js');
  const {floraMaterial}=await import('../public/plant-sprite-assets.js');
  const texture=new G.DataArrayTexture(new Uint8Array(4*16*16*2),16,16,2);
  texture.colorSpace=G.SRGBColorSpace;texture.generateMipmaps=true;texture.minFilter=G.LinearMipmapLinearFilter;texture.magFilter=G.NearestFilter;
  const material=floraMaterial(texture),geo=new G.PlaneGeometry(1,1);
  for(const [name,values,size] of [['floraRect',[0,0,1,1],4],['floraLayer',[1],1],['floraRange',[200],1],['floraStart',[0],1]])geo.setAttribute(name,new G.InstancedBufferAttribute(new Float32Array(values),size));
  const mesh=new G.InstancedMesh(geo,material,1);mesh.setMatrixAt(0,new G.Matrix4());mesh.setColorAt(0,new G.Color(0xffffff));
  const scene=new G.Scene(),camera=new G.PerspectiveCamera(),sun=new G.DirectionalLight();scene.add(mesh,camera,sun);
  const renderer=new G.WebGPURenderer({canvas:{width:512,height:512,style:{},addEventListener(){},removeEventListener(){}}});renderer.hasFeature=()=>false;
  const builder=renderer.backend.createNodeBuilder(mesh,renderer);builder.scene=scene;builder.material=material;builder.camera=camera;builder.context.material=material;builder.lightsNode=N.lights([sun]);builder.build();
  assert.ok(material.isNodeMaterial);assert.equal(material.alphaTest,.32);
  assert.match(builder.fragmentShader,/texture_2d_array/);assert.match(builder.fragmentShader,/textureSample\w*\(/);assert.match(builder.fragmentShader,/discard/);
  for(const attribute of ['floraRect','floraLayer','floraRange','floraStart'])assert.match(builder.vertexShader,new RegExp(attribute));
  t.diagnostic('Native flora fragment shader: '+builder.fragmentShader.split('\n').length+' lines');
  geo.dispose();material.dispose();texture.dispose();
 }finally{hooks.deregister();delete globalThis.window;delete globalThis.location;}
});
