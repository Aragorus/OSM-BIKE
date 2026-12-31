import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {loadDolomitesTextures,mapCarriageway,terrainMaterial} from '../public/dolomites-textures.js?v=alpine-realism1';
import {createHorizon} from '../public/dolomites-horizon.js?v=alpine-realism1';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
const dir=new URL('../public/data/dolomites/',import.meta.url);
const json=async name=>JSON.parse(await readFile(new URL(name,dir),'utf8'));

test('local BLPs decode and road texture follows distance across segment boundaries',async()=>{
  const textures=await loadDolomitesTextures(async url=>{
    const b=await readFile(url);
    return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
  });
  assert.equal(textures.asphalt.image.width,1024);
  assert.equal(textures.terrain.image.depth,8);
  const relief=textures.snowRelief.image;
  assert.equal(relief.width,1536);
  assert.equal(relief.height,1536);
  let valleys=0,peaks=0,concave=0,convex=0;
  for(let i=0;i<relief.data.length;i+=4*97){
    const height=1600+7*relief.data[i+3];
    if(height<1800)valleys++;
    if(height>2300)peaks++;
    if(relief.data[i+2]>170)concave++;
    if(relief.data[i+2]<85)convex++;
  }
  assert.ok(valleys&&peaks&&concave&&convex);
  assert.equal(textures.terrain.wrapS,T.RepeatWrapping);
  const {path}=await json('vigo.json');
  const mesh=new T.Mesh(new T.BufferGeometry(),new T.MeshLambertMaterial());
  mapCarriageway(mesh,path,3.65,textures);
  const uv=mesh.geometry.attributes.uv;
  assert.equal(uv.count,(path.length-1)*6);
  for(let i=1;i<path.length-1;i++){
    assert.equal(uv.getY(i*6),uv.getY((i-1)*6+1));
    assert.ok(Math.abs(uv.getY(i*6)*2-path[i][3])<.001);
  }
  const {material}=terrainMaterial(new T.MeshStandardMaterial(),textures,null,null);
  const shader={...T.ShaderLib.standard,uniforms:{}};
  material.onBeforeCompile(shader);
  assert.ok(shader.fragmentShader.includes('doloGround(diffuseColor.rgb'));
  assert.equal(shader.uniforms.uSnowMinHeight.value,3500);
  assert.ok(shader.fragmentShader.includes('snowPhoto(photo.rgb)'));
  assert.ok(shader.fragmentShader.includes('return mix(snowLand,surface,road.a'));
  assert.ok(!shader.fragmentShader.includes('}#define'));
  mesh.geometry.dispose();mesh.material.dispose();material.dispose();textures.dispose();
});

test('16 km background covers the full GPX, streams and releases its meshes',async()=>{
  const {route,revision}=await json('index.json'),meta=await json('horizon.json');
  const b=await readFile(new URL('horizon.bin',dir));
  assert.equal(meta.revision,revision);
  assert.equal(meta.cols*meta.rows*2,b.byteLength);
  assert.equal(meta.range,16000);
  for(const [,x,,z] of route.points){
    assert.ok(x*M-meta.x>=meta.range&&meta.x+(meta.cols-1)*meta.step-x*M>=meta.range);
    assert.ok(z*M-meta.z>=meta.range&&meta.z+(meta.rows-1)*meta.step-z*M>=meta.range);
  }
  const [,x,,z]=route.points[0];
  const h=createHorizon({...meta,heights:new Int16Array(b.buffer,b.byteOffset,b.length/2)},{x,z},{});
  const first=h.root.children[0];
  assert.ok(first&&first.geometry.attributes.position.array.every(Number.isFinite));
  h.update(route.points.at(-1)[1],route.points.at(-1)[3]);
  assert.ok(!h.root.children.includes(first)&&h.root.children.length>0);
  h.dispose();assert.equal(h.root.children.length,0);
});
