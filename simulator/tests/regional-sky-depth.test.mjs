import test from 'node:test';
import assert from 'node:assert/strict';
import {createRegionalSkyMaterial} from '../public/regional-sky.js';
import {NormalBlending,AdditiveBlending,LessEqualDepth} from '../public/vendor/three.module.js';
test('alpha and additive regional sky layers respect opaque scene depth at the far plane',()=>{
 for(const blend of [NormalBlending,AdditiveBlending]){
  const uniforms={},material=createRegionalSkyMaterial(uniforms,blend);
  assert.equal(material.uniforms,uniforms);assert.equal(material.depthTest,true);
  assert.equal(material.depthWrite,false);assert.equal(material.depthFunc,LessEqualDepth);
  assert.equal(material.transparent,true);assert.equal(material.blending,blend);
  assert.match(material.vertexShader,/gl_Position=clip.xyww/);material.dispose();
 }
});
