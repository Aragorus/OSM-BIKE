import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {GROUND_PBR_SIZE,GROUND_PBR_LAYERS,GROUND_PBR_BYTES,loadGroundPbr,groundPbrGLSL} from '../public/ground-pbr.js';
import {LandTexture as L,materialFiles} from '../public/local-ground.js?v=alpine-realism1';
import {terrainMaterial} from '../public/dolomites-textures.js?v=alpine-realism1';

test('packed 512px PBR file contains all stable material IDs and non-colour data',()=>{
 const bytes=gunzipSync(readFileSync(new URL('../public/assets/ground/pbr-512-v1.bin',import.meta.url)));
 assert.equal(GROUND_PBR_SIZE,512);assert.equal(GROUND_PBR_LAYERS,materialFiles.length);
 assert.equal(bytes.length,GROUND_PBR_BYTES);
 const step=512*512*4,stats=[];
 for(let layer=0;layer<GROUND_PBR_LAYERS;layer++){
   let slope=0,rough=0,n=0;
   for(let i=layer*step;i<(layer+1)*step;i+=32){
     const x=bytes[i]*2/255-1,y=bytes[i+1]*2/255-1,z=bytes[i+2]*2/255-1;
     assert.ok(z>.7&&Math.abs(Math.hypot(x,y,z)-1)<.015);
     rough+=bytes[i+3]/255;slope+=Math.hypot(x,y)/z;n++;
   }
   stats.push({rough:rough/n,slope:slope/n});
 }
 assert.ok(stats[L.chunkyGravel].slope>stats[L.asphalt].slope*2);
 assert.ok(stats[L.grass].slope>.025);
 assert.ok(stats[L.sand].rough>stats[L.mud].rough+.3);
});
test('PBR adds exactly one optional sampler and retains the texture-derived relief fallback',()=>{
 const pbr={isDataArrayTexture:true};
 const base=new T.MeshStandardMaterial();
 const p=terrainMaterial(base,{pbr,local:true},null,null);
 const shader={...T.ShaderLib.standard,uniforms:{}};p.material.onBeforeCompile(shader);
 assert.equal(shader.uniforms.uGroundPbr.value,pbr);
 assert.equal(shader.uniforms.uPbrEnabled,p.pbrEnabled);
 assert.ok(shader.fragmentShader.startsWith('#define DOLO_PBR'));
 assert.ok(!shader.fragmentShader.startsWith('#define DOLO_PBR\n#define DOLO_PARALLAX'));
 assert.ok(shader.fragmentShader.includes('roughnessFactor=mix(roughnessFactor'));
 assert.ok(shader.fragmentShader.includes('groundPbrFade(distanceM)'));
 assert.ok(groundPbrGLSL.includes('uniform highp sampler2DArray uGroundPbr'));
 const fallback=terrainMaterial(base,{local:true},null,null),old={...T.ShaderLib.standard,uniforms:{}};
 fallback.material.onBeforeCompile(old);
 assert.ok(!old.fragmentShader.startsWith('#define DOLO_PBR'));
 assert.ok(!old.uniforms.uGroundPbr);
 assert.notEqual(p.material.customProgramCacheKey(),fallback.material.customProgramCacheKey());
 p.material.dispose();fallback.material.dispose();base.dispose();
});

import {PBR_DEFAULTS,pbrSettings,groundPbrUniforms,setGroundPbrSettings} from '../public/ground-pbr-controls.js';
import {renderSettings,readRenderSettings,saveRenderSettings,graphicsPreset} from '../public/render-settings.js';
test('PBR settings persist, clamp values and use the original defaults for existing players',()=>{
 assert.deepEqual(pbrSettings(),PBR_DEFAULTS);
 assert.deepEqual(pbrSettings({pbrEnabled:false,pbrNormalStrength:-10,pbrGrassStrength:999,pbrRoughness:NaN,pbrRange:300}),{pbrEnabled:false,pbrNormalStrength:0,pbrGrassStrength:400,pbrRoughness:100,pbrRange:200});
 let saved;const storage={getItem:()=>saved,setItem:(_,v)=>saved=v};
 const edited=saveRenderSettings({...renderSettings(),pbrEnabled:false,pbrNormalStrength:200,pbrGrassStrength:250,pbrRange:150,pbrRoughness:50,pbrParallaxStrength:150},storage);
 assert.deepEqual(readRenderSettings(storage),edited);
 assert.deepEqual(pbrSettings(graphicsPreset('medium',edited)),PBR_DEFAULTS);
});
test('existing and newly built tiles share live controls without recompilation or rebaking',()=>{
 const textures={pbr:{isDataArrayTexture:true},local:true},base=new T.MeshStandardMaterial();
 const first=terrainMaterial(base,textures,null,null),shader={...T.ShaderLib.standard,uniforms:{}};first.material.onBeforeCompile(shader);
 const key=first.material.customProgramCacheKey();
 setGroundPbrSettings(textures,{pbrEnabled:false,pbrNormalStrength:150,pbrGrassStrength:275,pbrRoughness:50,pbrRange:180,pbrParallaxStrength:175});
 const controls=groundPbrUniforms(textures);
 const second=terrainMaterial(base,textures,null,null),next={...T.ShaderLib.standard,uniforms:{}};second.material.onBeforeCompile(next);
 for(const [name,value] of Object.entries(controls)){
  assert.equal(shader.uniforms[name],value);assert.equal(next.uniforms[name],value);
 }
 assert.deepEqual(Object.values(controls).map(u=>u.value),[0,1.5,2.75,.5,180]);
 assert.equal(first.material.customProgramCacheKey(),key);assert.equal(second.material.customProgramCacheKey(),key);
 first.material.dispose();second.material.dispose();base.dispose();
});

import {karstGLSL} from '../public/hillside.js?v=alpine-realism1';
test('rock colour and PBR normals use the same height-aligned bedding projection',()=>{
 assert.ok(karstGLSL.includes('vec3 axis=rockProjectionWeights(n)'));
 assert.ok(karstGLSL.includes('smoothstep(.025,.18,1.-a.y)'));
 const base=new T.MeshStandardMaterial(),p=terrainMaterial(base,{pbr:{},local:true},null,null);
 const shader={...T.ShaderLib.standard,uniforms:{}};p.material.onBeforeCompile(shader);
 assert.ok(shader.fragmentShader.includes('vec3 rockAxisWeight=rockProjectionWeights(n)'));
 assert.ok(shader.fragmentShader.includes('pbrTriplanar(point,gx,gy,rockAxisWeight,ROCK_FACE_REPEAT,cliffLayer)'));
 assert.ok(shader.fragmentShader.includes('if(rockAxisWeight.x>.001)face+=rockAxisWeight.x*rockFiltered(uDoloLand,point.zy'));
 assert.ok(shader.fragmentShader.includes('if(rockAxisWeight.z>.001)face+=rockAxisWeight.z*rockFiltered(uDoloLand,point.xy'));
 p.material.dispose();base.dispose();
});


test('old saved parallax values are ignored and never trigger texture allocation',async()=>{
 const originalFetch=globalThis.fetch,requests=[];
 globalThis.fetch=async url=>{const name=new URL(url).pathname.split('/').pop();requests.push(name);return new Response(readFileSync(new URL('../public/assets/ground/'+name,import.meta.url)));};
 try{
   const pbr=await loadGroundPbr();assert.equal(pbr.image.depth,33);assert.ok(!pbr.userData.packedHeight);
   const textures={pbr,local:true},base=new T.MeshStandardMaterial(),p=terrainMaterial(base,textures,null,null);
   const first={...T.ShaderLib.standard,uniforms:{}};p.material.onBeforeCompile(first);
   const key=p.material.customProgramCacheKey(),version=p.material.version;
   assert.ok(!Object.hasOwn(pbrSettings({pbrParallaxStrength:200}),'pbrParallaxStrength'));
   assert.ok(!Object.hasOwn(renderSettings({pbrParallaxStrength:200}),'pbrParallaxStrength'));
   await setGroundPbrSettings(textures,{pbrParallaxStrength:200});
   const on={...T.ShaderLib.standard,uniforms:{}};p.material.onBeforeCompile(on);
   assert.deepEqual(requests,['pbr-512-v1.bin']);assert.equal(first.uniforms.uGroundPbr.value,pbr);
   assert.equal(p.material.customProgramCacheKey(),key);assert.equal(p.material.version,version);
   assert.equal(on.fragmentShader,first.fragmentShader);assert.ok(!on.uniforms.uRoadHeights);
   assert.doesNotMatch(on.fragmentShader,/parallax|DOLO_PACKED_HEIGHT|surfacePackedHeight/i);
   assert.equal(p.roadParallax,undefined);assert.equal(p.updateParallax,undefined);
   assert.equal(textures.roadHeight,undefined);p.material.dispose();pbr.dispose();base.dispose();
 }finally{globalThis.fetch=originalFetch;}
});
