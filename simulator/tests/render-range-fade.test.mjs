import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rangeFade,renderRangeUniforms,setRenderRangeCentre,bindRenderRangeFade} from '../public/render-range-fade.js';
import {vistaUniforms} from '../public/vista-uniforms.js';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';

test('range fade follows the selected distance rather than a fixed radius',()=>{
 for(const range of [250,485,1000,1950,2900,5000]){
  assert.equal(rangeFade(range*.65,range),0);assert.equal(rangeFade(range*.7,range),0);
  assert.ok(Math.abs(rangeFade(range*.85,range)-.5)<1e-10);
  assert.equal(rangeFade(range,range),1);assert.equal(rangeFade(range*1.5,range),1);
 }
});
test('streamed terrain, relief and scenery share live range/centre uniforms in metres',()=>{
 const textures={};const vista=vistaUniforms(textures),range=renderRangeUniforms(textures);
 assert.equal(vista.uRenderMetres,range.uRenderMetres);
 textures.renderMetres.value=1000;setRenderRangeCentre(textures,{x:20,z:50},{x:1000,z:-1000});
 assert.equal(vista.uRenderMetres.value,1000);assert.deepEqual(range.uRangeCentre.value.toArray(),[1020*.9144,-950*.9144]);
 assert.deepEqual(range.uRangeOrigin.value.toArray(),[1000*.9144,-1000*.9144]);
 const m=new T.MeshStandardMaterial(),shader={uniforms:{},vertexShader:'#include <project_vertex>',fragmentShader:'#include <alphatest_fragment>'};
 bindRenderRangeFade(m,range);bindRenderRangeFade(m,range);m.onBeforeCompile(shader);
 assert.match(shader.vertexShader,/instanceMatrix\*rangePosition/);assert.match(shader.fragmentShader,/if\(outerFade>=1.\)discard/);assert.equal(shader.uniforms.uRenderMetres,range.uRenderMetres);
 assert.equal(shader.fragmentShader.match(/float outerFade=/g).length,1);assert.equal(m.transparent,false);
});
