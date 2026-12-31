import test from 'node:test';
import assert from 'node:assert/strict';
import {renderSettings,readRenderSettings,saveRenderSettings,graphicsPreset} from '../public/render-settings.js';
import {Atmosphere} from '../public/atmosphere.js';

test('film grain defaults, saved strength and low-cost legacy settings',()=>{
  let saved;
  const store={getItem:()=>saved,setItem:(_,s)=>saved=s};
  for(const filmGrain of [0,20,76,100]){
    saveRenderSettings({filmGrain},store);
    assert.equal(readRenderSettings(store).filmGrain,filmGrain);
  }
  for(const filmGrain of [undefined,101,-1,NaN])assert.equal(renderSettings({filmGrain}).filmGrain,20);
  assert.equal(graphicsPreset('low').filmGrain,0);
  assert.equal(renderSettings({antiAliasing:0,bloom:false,canopyShafts:false}).filmGrain,0);
});
test('grain uses the existing composite and off keeps direct rendering available',()=>{
  let draws=0,passes=0;
  const renderer={getRenderTarget:()=>null,setRenderTarget(){},capabilities:{maxSamples:4},
    getDrawingBufferSize:s=>s.set(32,32),render(){passes++;}};
  const effect=new Atmosphere(renderer,{hdr:false});
  const draw=(filmGrain,antiAliasing=0)=>effect.render(null,null,{filmGrain,antiAliasing,bloom:false},()=>draws++);
  draw(0);assert.equal(passes,0);
  draw(20);assert.equal(passes,1);
  draw(20,2);assert.equal(passes,2);
  draw(0,2);assert.equal(passes,3);
  assert.equal(effect.composite.uniforms.grainStrength.value,0);
  assert.equal(draws,4);
  effect.dispose();
});
