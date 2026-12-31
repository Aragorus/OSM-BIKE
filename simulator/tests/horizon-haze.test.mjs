import test from 'node:test';
import assert from 'node:assert/strict';
import {horizonHazeWeight} from '../public/horizon-haze.js';
import {ClassicSky} from '../public/sky.js';
import {DirectionalFog} from '../public/directional-fog.js';
import {TerrainFade} from '../public/terrain-fade.js';
import {LiquidRenderer} from '../public/water.js';
import {renderSettings,readRenderSettings,saveRenderSettings,GRAPHICS_PRESETS} from '../public/render-settings.js';
import {Scene,Fog,PerspectiveCamera,MeshStandardMaterial,ShaderLib} from '../public/vendor/three.module.js';

test('horizon haze completely covers the skyline and clears smoothly before overhead clouds and stars',()=>{
 const degrees=d=>d*Math.PI/180;
 assert.equal(horizonHazeWeight(degrees(-20)),1);assert.equal(horizonHazeWeight(0),1);
 assert.equal(horizonHazeWeight(degrees(2)),1);assert.equal(horizonHazeWeight(degrees(10)),.5);
 assert.equal(horizonHazeWeight(degrees(18)),0);assert.equal(horizonHazeWeight(degrees(90)),0);
 let previous=1;for(let degree=0;degree<=90;degree++){const value=horizonHazeWeight(degrees(degree));assert.ok(value<=previous);previous=value;}
});

test('terrain, water and native sky layers share the same live regional horizon and sky-band colors',()=>{
 const scene=new Scene();scene.fog=new Fog('white',20,500);const sky=new ClassicSky(scene),camera=new PerspectiveCamera();
 const renderer={renderBufferDirect(){}};const fog=new DirectionalFog(renderer,camera,scene,sky.uniforms),water=new LiquidRenderer(scene,{x:0,z:0},sky.uniforms);
 const material=new MeshStandardMaterial(),fade=new TerrainFade(material);fog.bind(fade.fallback);
 const shader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};fade.fallback.onBeforeCompile(shader,renderer);
 assert.equal(shader.uniforms.uHazeHorizon,sky.uniforms.uHorizon);assert.equal(shader.uniforms.uHazeBands,sky.uniforms.uBands);
 assert.equal(sky.regional.moon.uHazeHorizon,sky.uniforms.uHorizon);
 assert.equal(water.materials.get('river').uniforms.uHazeHorizon,sky.uniforms.uHorizon);
 sky.horizonColor.set('#338844');assert.equal(shader.uniforms.uHazeHorizon.value,sky.horizonColor);
 assert.equal(shader.uniforms.uTerrainVisibility,fade.uniform);
 assert.match(shader.fragmentShader,/if\(uTerrainVisibility<=terrainNoise\)discard/);
 assert.match(shader.fragmentShader,/surfaceFogColor\(vDirectionalFog,streamFog\)/);
 assert.doesNotMatch(shader.fragmentShader,/sceneryVisibility|sceneryNoise/);
 assert.doesNotMatch(shader.fragmentShader,/fadeStart=mix\(abs\(fogNear\)/);
 assert.doesNotMatch(shader.fragmentShader,/fogFactor=max\(fogFactor,1\.0-uTerrainVisibility\)/);
 water.dispose();fade.dispose();material.dispose();fog.dispose();sky.dispose();
});

test('terrain load fade reaches full coverage once and keeps the same fade state when textures arrive',()=>{
 const base=new MeshStandardMaterial(),fade=new TerrainFade(base),surface=new MeshStandardMaterial();
 assert.equal(fade.uniform.value,0);assert.equal(fade.fallback.userData.fadeAtFogEdge,undefined);
 fade.update(fade.duration/2);assert.equal(fade.uniform.value,.5);
 fade.useSurface(surface);assert.equal(surface.userData.terrainVisibility,fade.uniform);assert.equal(surface.userData.fadeAtFogEdge,undefined);
 assert.equal(surface.transparent,false);assert.equal(surface.depthWrite,true);
 fade.update(fade.duration/2);assert.equal(fade.uniform.value,1);fade.update(20);assert.equal(fade.uniform.value,1);
 fade.dispose();base.dispose();surface.dispose();
});

test('fog defaults are 10 percent and 10 metres; old defaults migrate while explicit preferences persist',()=>{
 assert.equal(renderSettings().fogDensity,10);assert.equal(renderSettings().fogHeight,10);
 for(const preset of Object.values(GRAPHICS_PRESETS)){assert.equal(preset.fogDensity,10);assert.equal(preset.fogHeight,10);}
 let saved=JSON.stringify({graphicsVersion:5,fogDensity:100,fogHeight:45,drawDistance:4});
 const storage={getItem:()=>saved,setItem:(key,value)=>saved=value};
 const updated=readRenderSettings(storage);assert.equal(updated.fogDensity,10);assert.equal(updated.fogHeight,10);
 saved=JSON.stringify({graphicsVersion:5,fogDensity:35,fogHeight:70});assert.equal(readRenderSettings(storage).fogDensity,35);assert.equal(readRenderSettings(storage).fogHeight,70);
 saveRenderSettings({fogDensity:100,fogHeight:45},storage);assert.equal(readRenderSettings(storage).fogDensity,100);assert.equal(readRenderSettings(storage).fogHeight,45);
});
