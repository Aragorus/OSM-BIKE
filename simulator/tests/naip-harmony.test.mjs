import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeRegional,regionalLowpass} from '../public/regional-imagery.js';
import {naipDetail} from '../public/imagery-harmonize.js';
import {vistaUniforms,vistaGLSL} from '../public/vista-material.js';
import {createHorizon} from '../public/dolomites-horizon.js?v=alpine-realism1';

function image(side,rgb,alpha=255){
  const out=new Uint8ClampedArray(side*side*4);
  for(let i=0;i<out.length;i+=4)out.set([...rgb,alpha],i);
  return out;
}
const rgbAt=(raw,i,j,side=514)=>Array.from(raw.slice(4*(j*side+i),4*(j*side+i)+3));
const base={rgb:image(66,[168,127,82],1)};
test('NAIP keeps Sentinel hue even when neighboring surveys have radically different colors',async()=>{
  for(const rgb of [[92,123,128],[190,179,174],[138,95,60]]){
    const raw=image(514,rgb);
    const result=await encodeRegional(raw,base,'naip',1);
    for(const [x,y] of [[0,0],[100,100],[256,256],[513,513]])assert.deepEqual(rgbAt(result.detailRGB,x,y),[168,127,82]);
    assert.deepEqual(rgbAt(result.rgb,30,30,66),[168,127,82]);
  }
});
test('local roads stay contrasted while invalid NAIP pixels fill from the same reference',async()=>{
  const raw=image(514,[96,121,126]);
  for(let y=100;y<400;y++)for(let x=254;x<259;x++)raw.set([34,39,41,255],4*(y*514+x));
  for(let y=50;y<120;y++)for(let x=50;x<120;x++)raw[4*(y*514+x)+3]=0;
  const result=await encodeRegional(raw,base,'naip',1);
  assert.deepEqual(rgbAt(result.detailRGB,80,80),[168,127,82]);
  assert.ok(rgbAt(result.detailRGB,256,256)[0]<145);
  assert.ok(Math.abs(rgbAt(result.detailRGB,150,150)[0]-168)<=1);
  assert.ok(regionalLowpass(raw).every(Number.isFinite));
  assert.equal(await encodeRegional(raw,null,'naip',1),null);
});
test('contrast is bounded and uniform color shifts cannot leak into the output',()=>{
  const out=[0,0,0],ref=[168,127,82];
  naipDetail(50,60,70,[50,60,70],ref,out);assert.deepEqual(out,ref);
  naipDetail(240,15,250,[0,250,0],ref,out);
  assert.ok(out.every((v,i)=>Math.abs(v-ref[i])<=42));
  naipDetail(1,1,1,[245,245,245],ref,out,0);assert.deepEqual(out,ref);
});
test('NAIP flag follows the existing shared atlas across horizon replacement',()=>{
  const textures={},data={x:0,z:0,cols:65,rows:65,step:64,range:4000,heights:new Int16Array(65*65),deferred:true};
  const a=createHorizon(data,{x:0,z:0},textures),b=createHorizon(data,{x:0,z:0},textures),uniforms=vistaUniforms(textures);
  a.setDetailPhoto({canvas:{},bounds:[0,0,1,1],providers:['naip']});
  assert.equal(uniforms.uLocalNAIP.value,true);
  b.inheritBackdrop(a);a.dispose();assert.equal(uniforms.uLocalNAIP.value,true);
  b.setDetailPhoto({canvas:{},bounds:[0,0,1,1],providers:['ign']});
  assert.equal(uniforms.uLocalNAIP.value,false);
  b.dispose();
  assert.match(vistaGLSL,/photo\.rgb\+naipContrast/);
  assert.match(vistaGLSL,/smoothstep\(\.80,\.98,low.a\)/);
});
