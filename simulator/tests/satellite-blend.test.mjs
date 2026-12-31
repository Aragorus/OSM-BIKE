import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderSettings,readRenderSettings,saveRenderSettings} from '../public/render-settings.js';
import {setSatelliteBlend,vistaUniforms} from '../public/vista-uniforms.js?v=imageryblend1';

test('global satellite blend stays adjustable and saved regional high-resolution settings are ignored',()=>{
 const defaults=renderSettings(); assert.equal(defaults.lowSatelliteBlend,100);assert.equal(defaults.highSatelliteBlend,0);
 const clamped=renderSettings({lowSatelliteBlend:-15,highSatelliteBlend:135});assert.equal(clamped.lowSatelliteBlend,0);assert.equal(clamped.highSatelliteBlend,0);
 const invalid=renderSettings({lowSatelliteBlend:NaN,highSatelliteBlend:32.6});assert.equal(invalid.lowSatelliteBlend,100);assert.equal(invalid.highSatelliteBlend,0);
 let saved;const storage={setItem(key,value){saved=value;},getItem(){return saved;}};
 saveRenderSettings({lowSatelliteBlend:25,highSatelliteBlend:73},storage);
 const restored=readRenderSettings(storage);assert.equal(restored.lowSatelliteBlend,25);assert.equal(restored.highSatelliteBlend,0);
});
test('satellite strength updates shared live uniforms without changing texture bindings',()=>{
 const textures={},other={};const u=vistaUniforms(textures),reference=u.uLowPhotoBlend,texture=u.uVistaMap;
 setSatelliteBlend(textures,0,45);assert.equal(reference.value,0);assert.equal(u.uHighPhotoBlend.value,.45);
 assert.equal(vistaUniforms(textures).uLowPhotoBlend,reference);assert.equal(u.uVistaMap,texture);assert.equal(vistaUniforms(other).uLowPhotoBlend.value,1);
 setSatelliteBlend(textures,80,0);assert.equal(reference.value,.8);assert.equal(u.uHighPhotoBlend.value,0);
});
test('only the global satellite blend is shown and live rides do not request regional photos',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 assert.match(html,/id="low-satellite-blend" type="range" min="0" max="100" step="1" value="100"/);assert.doesNotMatch(html,/id="high-satellite-blend"/);
 const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),stream=readFileSync(new URL('../public/earth-stream.js',import.meta.url),'utf8'),shader=readFileSync(new URL('../public/vista-material.js',import.meta.url),'utf8');
 assert.doesNotMatch(app,/updateRegionalImagery|loadDetailPhoto|requestRegionalImagery|setRegionalPhoto/);
 assert.doesNotMatch(stream,/regionalSource\(|regionalTileSource\(|requestRegionalImagery|loadDetailPhoto/);
 assert.match(shader,/sharper\.rgb,fade\*sharper\.a\*strength\*uLowPhotoBlend/);
});
