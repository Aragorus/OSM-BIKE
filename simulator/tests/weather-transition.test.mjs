import test from 'node:test';
import assert from 'node:assert/strict';
import {weatherTransitionAmount,WEATHER_TRANSITION_SECONDS,updateLinearFog} from '../public/stream-fog.js';
import {REAL_SECONDS_PER_WORLD_MINUTE} from '../public/world-clock.js';
import {ClassicSky} from '../public/sky.js';
import {RegionalSky} from '../public/regional-sky.js';
import {Snowfall} from '../public/snowfall.js';
import {HeightFog} from '../public/height-fog.js';
import {Scene,Fog,Vector3} from '../public/vendor/three.module.js';

test('weather takes ten game minutes to settle 95%, independent of frame rate',()=>{
 assert.equal(WEATHER_TRANSITION_SECONDS/REAL_SECONDS_PER_WORLD_MINUTE,10);
 assert.equal(weatherTransitionAmount(-1),0);assert.equal(weatherTransitionAmount(0),0);
 assert.ok(weatherTransitionAmount(2)<.12);
 for(const fps of [25,30,60]){
  let value=0;for(let frame=0;frame<WEATHER_TRANSITION_SECONDS*fps;frame++)value+=(1-value)*weatherTransitionAmount(1/fps);
  assert.ok(Math.abs(value-.95)<1e-10);
 }
});
test('fog responds gradually in both directions while missing terrain edges cap visibility immediately',()=>{
 const fog={near:300,far:1000},profile=[{end:200,startFactor:.5,weight:1}];
 updateLinearFog(fog,2000,2,profile,true);assert.ok(fog.far>900);
 for(let i=0;i<48;i++)updateLinearFog(fog,2000,1,profile,true);
 assert.ok(Math.abs(fog.far-(230+(1000-230)*.05))<1e-7);
 const previous=fog.far;updateLinearFog(fog,2000,2,[],true);assert.ok(fog.far>previous&&fog.far<previous+250);
 updateLinearFog(fog,100,.016,[],true);assert.equal(fog.far,100);assert.ok(Math.abs(fog.near)<=98);
});
test('sky colors, cloud cover, native sky layers and height fog use the same gradual regional transition',()=>{
 const scene=new Scene();scene.fog=new Fog('white',10,500);const sky=new ClassicSky(scene);
 sky.horizonColor.setRGB(0,0,0);sky.targetFogColor.setRGB(1,1,1);
 sky.uniforms.uCloudDensity.value=0;sky.targetCloudDensity=1;sky.update(2);
 const amount=weatherTransitionAmount(2);assert.ok(Math.abs(sky.horizonColor.r-amount)<1e-10);
 assert.ok(Math.abs(sky.uniforms.uCloudDensity.value-amount)<1e-10);
 const layers=Object.create(RegionalSky.prototype),model={weight:{value:0},mesh:{visible:false}};
 layers.models=new Map([[1,{model,target:1}]]);layers.trimCache=()=>{};
 layers.update(2);assert.ok(Math.abs(model.weight.value-amount)<1e-10);
 layers.models.get(1).target=0;layers.update(2);assert.ok(model.weight.value>0&&model.weight.value<amount);
 for(let i=0;i<200;i++)layers.update(1);assert.equal(model.weight.value,0);assert.equal(model.mesh.visible,false);
 const haze=new HeightFog(),options={profiles:[],height:10,density:10,sunHeight:1,camera:new Vector3(),area:''};
 haze.update(2,options);const early=haze.uniforms.uHeightFog.value.x;
 haze.update(200,options);assert.ok(early>0&&early<haze.uniforms.uHeightFog.value.x*.12);
 sky.dispose();
});
test('regional snowfall builds and clears gradually; disabling weather stops it immediately',()=>{
 const snow=new Snowfall(new Scene());snow.update(2,.7,1,720);
 const early=snow.uniforms.uSnowIntensity.value;assert.ok(early>0&&early<.09);
 snow.update(50,.7,1,720);const full=snow.uniforms.uSnowIntensity.value;assert.ok(full>early*4);
 snow.update(2,0,1,720);assert.ok(snow.uniforms.uSnowIntensity.value>full*.85);
 snow.update(.016,0,1,720,false);assert.equal(snow.uniforms.uSnowIntensity.value,0);assert.equal(snow.mesh.visible,false);
 snow.dispose();
});
