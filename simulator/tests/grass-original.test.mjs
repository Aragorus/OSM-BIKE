import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js';
import {bladeAtlas} from '../public/grass-assets.js';
import {grassWindow} from '../public/ground-grass.js?v=alpine-realism1';
test('each original atlas contains four different tapered clumps and a cached distance strip',()=>{
  for(let i=0;i<5;i++){
    const near=bladeAtlas(i),far=bladeAtlas(i,true),{data}=near.image;
    assert.equal(near,bladeAtlas(i));
    assert.equal(far,bladeAtlas(i,true));
    assert.notEqual(near,far);
    const counts=[0,0,0,0];
    for(let k=0;k<data.length;k+=4)if(data[k+3]>69){
      const x=(k/4)%512,y=Math.floor(k/2048);
      counts[(x>>8)+2*(y>>8)]++;
      assert.ok(x%256>=3&&x%256<253);
    }
    assert.equal(new Set(counts).size,4);
    assert.ok(counts.every(c=>c>1800&&c<35000));
  }
});
test('both halves use identical roots and tint, only legacy plans model requests',()=>{
  const grid={east:0,north:0,land:new Uint8Array(4096).fill(1),cover:new Uint8Array(65536).fill(1)};
  const group=new T.Group();
  const current=grassWindow(group,grid,()=>3,true,null,false,1);
  const old=grassWindow(group,grid,()=>3,true,null,true,-1);
  current(-50,-50);old(-50,-50);
  const [a,b]=group.children;
  assert.equal(current.streamSites.length,0);
  assert.ok(old.streamSites.length>100);
  assert.equal(a.count,b.count);
  assert.deepEqual(a.instanceMatrix.array,b.instanceMatrix.array);
  assert.deepEqual(a.instanceColor.array,b.instanceColor.array);
  assert.ok(!a.geometry.attributes.referenceStart);
  for(const [m,half] of [[a,1],[b,-1]]){
    const shader={...T.ShaderLib.lambert,uniforms:{}};
    m.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uGrassHalf.value,half);
    assert.match(shader.vertexShader,/vGrassClipX=gl_Position.x/);
    assert.match(shader.fragmentShader,/vGrassClipX<0\./);
  }
});
