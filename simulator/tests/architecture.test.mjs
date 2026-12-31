import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {architecturePalette,selectArchitecture,wallUV,roofUV,fitOpening,facadeBay,createArchitectureLibrary} from '../public/architecture.js';
import {buildingColours} from '../public/building-colours.js';
import {detailedBuildings,roofField} from '../public/osm-buildings.js';
import {attachHouseFade} from '../public/vista-material.js';
import {GroupLoadFade} from '../public/asset-fade.js?v=0.1.0-alpha.3-outland';
const manifest=JSON.parse(readFileSync(new URL('../public/assets/retro-architecture/regional-materials.json',import.meta.url)));
const byId=new Map(manifest.materials.map(m=>[m.id,m]));
const rect=(w,h)=>[[0,0],[w,0],[w,h],[0,h]];
test('regional manifest is compact and padded UVs match the actual page pixel bounds',()=>{
 assert.equal(manifest.materials.length,187);assert.equal(manifest.pages.length,5);
 assert.equal(manifest.paddingPx,16);assert.equal(manifest.maxMipLevel,3);
 for(const page of manifest.pages){
  assert.deepEqual(page.size,[1024,1024]);
  const entries=manifest.materials.filter(m=>m.page===page.index);
  for(const [i,m] of entries.entries()){
   const [x,y,w,h]=m.rectPx;
   assert.deepEqual(m.uvRect,[x/1024,1-(y+h)/1024,w/1024,h/1024]);
   assert.ok(x>=16&&y>=16&&x+w<=1008&&y+h<=1008);
   for(const other of entries.slice(i+1)){
    const [a,b,c,d]=other.rectPx;
    assert.ok(x+w+16<=a||a+c+16<=x||y+h+16<=b||b+d+16<=y);
   }
  }
 }
});
test('material selection uses region, stable OSM identity and mapped material overrides',()=>{
 for(const [latitude,longitude,palette] of [[55.7,12.6,'northern'],[39.7,3,'mediterranean'],[46.4,11.7,'alpine']]){
  const h={osmId:123,kind:'house',p:rect(10,8),wallMaterial:'brick',roofMaterial:'tiles'},colour=buildingColours(h,{latitude,longitude});
  const a=selectArchitecture(h,colour,manifest),b=selectArchitecture({...h,id:99},colour,manifest);
  assert.equal(a.palette,palette);assert.equal(a.wall.category,'masonry');assert.equal(a.wall.id,b.wall.id);
  assert.equal(architecturePalette({...h,kind:'warehouse'},colour.region),'industrial');
  assert.equal(architecturePalette({...h,kind:'retail'},colour.region),'commercial');
  assert.equal(selectArchitecture({...h,wallMaterial:'glass',roofMaterial:'copper'},colour,manifest).wall,null);
  assert.equal(selectArchitecture({...h,roofMaterial:'copper'},colour,manifest).roof,null);
  assert.equal(selectArchitecture(h,colour,manifest,byId,true).roof,null);
 }
 assert.equal(architecturePalette({kind:'house'},'eastAsia'),null);
});
test('walls, roof slope and openings use physical-scale UVs and preserved proportions',()=>{
 const entry={periodMetres:[2,2]},a=[0,0],b=[10,0];
 assert.deepEqual(wallUV(a,b,1,entry)([10,0,7]),[5,3]);
 const field=roofField(rect(10,8),{roofShape:'gabled',roofHeight:3},false);
 const vertices=[[0,0,0],[10,0,0],[0,4,3]],uv=roofUV(field,vertices,entry);
 const u=uv(vertices[0]),v=uv(vertices[2]);
 assert.ok(Math.abs(Math.hypot(u[0]-v[0],u[1]-v[1])*2-5)<1e-6);
 assert.deepEqual(fitOpening(1.5,2,{runtimeSize:[48,96]}),[1,2]);
 assert.equal(facadeBay(byId.get('t1882'),3,6,9),null);
 assert.equal(facadeBay(byId.get('t1882'),2,6,6).mode,'facade');
 assert.equal(facadeBay(byId.get('t1882'),2,9,6),null);
});
test('textured buildings remain one batch, keep the same footprint and roof bounds, and load only required pages',async()=>{
 const requested=[];
 const arch=createArchitectureLibrary(manifest,{loadTexture:async url=>{requested.push(url);return new T.Texture();}});
 const h={id:100,osmId:100,p:rect(10,8),kind:'house',h:7,levels:2,roofShape:'gabled',wallMaterial:'brick'};
 const grid={latitude:55.68,longitude:12.57},a=new T.Group(),b=new T.Group();
 detailedBuildings(a,[h],()=>0,[],false,grid);
 detailedBuildings(b,[h],()=>0,[],false,grid,arch);
 await arch.ready();
 assert.equal(a.children.length,1);assert.equal(b.children.length,1);
 const ga=a.children[0].geometry,gb=b.children[0].geometry;
 ga.computeBoundingBox();gb.computeBoundingBox();
 assert.ok(ga.boundingBox.min.distanceTo(gb.boundingBox.min)<.12 && ga.boundingBox.max.distanceTo(gb.boundingBox.max)<.12);
 assert.ok(gb.attributes.position.count<=ga.attributes.position.count);
 assert.equal(gb.attributes.archRect.array.BYTES_PER_ELEMENT,2);
 assert.equal(gb.attributes.archMeta.array.BYTES_PER_ELEMENT,1);
 assert.equal(gb.attributes.archUV.count,gb.attributes.position.count);
 assert.equal(requested.length,1);assert.ok(requested[0].includes('northern'));
 assert.equal(arch.stats().loaded.length,1);assert.equal(arch.stats().batches,1);
 // The architecture hook must survive the existing distance and chunk fade.
 const mesh=b.children[0];attachHouseFade(mesh,{value:new T.Vector3(0,0,500)});
 const fade=new GroupLoadFade(b),shader={uniforms:{},vertexShader:'#include <common>\nvoid main() {\n#include <uv_vertex>\n#include <project_vertex>\n}',fragmentShader:'#include <common>\n#include <map_fragment>\n#include <alphatest_fragment>'};
 mesh.material.onBeforeCompile(shader);
 assert.ok(shader.fragmentShader.includes('textureLod'));
 assert.ok(shader.fragmentShader.includes('vHouseFade'));
 assert.ok(shader.fragmentShader.includes('vAssetVisibility'));
 fade.dispose();mesh.material.dispose();assert.equal(arch.stats().batches,0);
});
test('reviewed baked facade removes overlapping windows only on dimension-matched walls',async()=>{
 const arch=createArchitectureLibrary(manifest,{loadTexture:async()=>new T.Texture()}),h={id:2,p:rect(6,6),kind:'house',h:6,levels:2,roofShape:'flat'},grid={latitude:55.68,longitude:12.57};
 const g=new T.Group();detailedBuildings(g,[h],()=>0,[],false,{...grid,buildingReconstruction:false},arch);
 await arch.ready();const meta=g.children[0].geometry.attributes.archMeta;
 assert.ok(meta.array.some((v,i)=>i%2===1&&v===2));
 assert.ok(!meta.array.some((v,i)=>i%2===1&&v===1));
 g.children[0].material.dispose();
});

