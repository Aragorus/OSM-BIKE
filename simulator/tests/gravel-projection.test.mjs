import test from 'node:test';
import assert from 'node:assert/strict';
import {asphaltTintGLSL} from '../public/asphalt-finish.js';
import {groundPbrGLSL} from '../public/ground-pbr.js';
import {groundPbrGLSL as labShader} from '../public/parallax-lab-pbr.js';

// Check that the exact sampling contract is shared by terrain, PBR and the
// archived standalone parallax lab. The previous triangle-wave UV fold reflected rocks.
test('gravel uses rotated repeat coordinates without mirrored tile folds',()=>{
 assert.match(asphaltTintGLSL,/uv=orient\*\(gravelGrid\(xz,period\)\+vec2\(float\(variant\)\/3\.\)\)/);
 assert.match(asphaltTintGLSL,/mat2\(0\.,1\.,-1\.,0\.\)/);
 assert.match(asphaltTintGLSL,/mat2\(-1\.,0\.,0\.,-1\.\)/);
 assert.doesNotMatch(asphaltTintGLSL,/abs\(wrapped-1\.\)|direction=1\.-2\./);
 assert.match(asphaltTintGLSL,/vec3\(a\*\(1\.-w\*b\),b\*\(1\.-\(1\.-w\)\*a\),\(1\.-a\)\*\(1\.-b\)\)/);
 assert.equal(groundPbrGLSL.match(/gravelWeights\(xz,period\)/g)?.length,1);
 assert.equal(labShader.match(/gravelWeights\(xz,period\)/g)?.length,3);
 for(const name of ['gravelProjection','gravelPbrProjection','parallaxGravelProjection']){
  const shader=name==='gravelProjection'?asphaltTintGLSL:name==='gravelPbrProjection'?groundPbrGLSL:labShader;
  for(let n=0;n<3;n++)assert.ok(shader.includes(name+'('+(name==='gravelPbrProjection'?'':'layers,')+n+',xz'));
 }
 assert.match(labShader,/edge=min|edge=max\(vec2\(0\.\),min\(f,1\.-f\)/);
 assert.doesNotMatch(groundPbrGLSL,/parallax/i);
 assert.doesNotMatch(groundPbrGLSL,/bool mirrored/);
});

const fract=x=>x-Math.floor(x);
const edge=(x,y)=>Math.min(fract(x),1-fract(x),fract(y),1-fract(y));
const smoothstep=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};

test('staggered seam handoff preserves full weight, even across intersecting seams',()=>{
 let fallback=0,total=0;
 for(let i=0;i<180;i++)for(let j=0;j<180;j++){
  const x=i/180-.57,y=j/180-.43;
  const a=smoothstep(.018,.105,edge(x,y)),b=smoothstep(.018,.105,edge(x+1/3,y+1/3));
  for(const w of [0,.15,.5,.85,1]){
   const weights=[a*(1-w*b),b*(1-(1-w)*a),(1-a)*(1-b)];
   assert.ok(weights.every(v=>v>=0&&v<=1));
   assert.ok(Math.abs(weights.reduce((s,v)=>s+v,0)-1)<1e-12);
   if(edge(x,y)<.018)assert.equal(weights[0],0);
   if(edge(x+1/3,y+1/3)<.018)assert.equal(weights[1],0);
   // Both primary seam zones never overlap the third phase's seam zone.
   if(weights[2]>.001){fallback++;assert.ok(edge(x+2/3,y+2/3)>.105);}
   total++;
  }
 }
 assert.ok(fallback>0&&fallback/total<.10);
});
