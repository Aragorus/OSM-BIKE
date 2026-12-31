import test from 'node:test';
import assert from 'node:assert/strict';
import {Cover as C,mapCover} from '../public/earth-cover.js?v=alpine-realism1';
import {packEcologyMaterials,visualCoverByte} from '../public/terrain-cover-blend.js';
import {applyEcology,worldCoverClass,ecologicalCover,inferredPlantingKind,localBiomeZone,occurrenceEvidence,observedSpeciesBonus} from '../public/ecology-data.js';
import {grassPhotoSample} from '../public/ground-grass.js?v=alpine-realism1';
import {treeForm,treeClimate} from '../public/tree-habitat.js';
import {validMapBody} from '../public/map-data-cache.js';

test('WorldCover categorical palette and canopy heights classify short and tall stands',()=>{
  assert.equal(worldCoverClass(0,100,0),10);
  assert.equal(worldCoverClass(254,186,34),20);
  assert.equal(worldCoverClass(254,254,77),30);
  assert.equal(worldCoverClass(12,1,1,0),0);
  assert.equal(ecologicalCover(10,1.8),C.scrub);
  assert.equal(ecologicalCover(10,14),C.wood);
  assert.equal(ecologicalCover(10,-1),C.wood);
  assert.equal(ecologicalCover(60,12),C.soil);
});
test('Regional raster fills gaps but never overrides mapped rock, pavement or farmland',()=>{
  const grid={cover:new Uint8Array(256*256),land:new Uint8Array(4096),materials:new Uint8Array(258*258*2)};
  const code=new Float32Array(66*66).fill(10),height=new Float32Array(66*66).fill(2);
  for(const [x,y,kind] of [[50,50,C.rock],[60,60,C.farm],[70,70,C.asphalt]]){
    grid.cover[y*256+x]=kind;grid.materials[2*((y+1)*258+x+1)]=kind;
  }
  applyEcology(grid,code,height);
  assert.equal(grid.cover[0],C.scrub);assert.equal(grid.land[0],C.scrub);
  assert.equal(grid.cover[50*256+50],C.rock);
  assert.equal(grid.cover[60*256+60],C.farm);
  assert.equal(grid.cover[70*256+70],C.asphalt);
  assert.equal(grid.canopyHeight[0],2);
});
test('Regional presence is a bounded positive habitat cue, not an abundance map',()=>{
  const e=occurrenceEvidence([{taxon:{name:'Arctostaphylos glauca',rank:'species'},count:24},{taxon:{name:'Quercus agrifolia',rank:'species'},count:10}]);
  assert.ok(observedSpeciesBonus({botanicalName:'Arctostaphylos glauca'},e)>observedSpeciesBonus({botanicalName:'Arctostaphylos pungens'},e));
  assert.equal(observedSpeciesBonus({botanicalName:'Fagus sylvatica'},e),0);
  assert.equal(localBiomeZone({biome:12},'temperate'),'mediterranean');
  assert.equal(inferredPlantingKind(0,-1,.52,{biome:12}),C.scrub);
  assert.equal(inferredPlantingKind(C.rock,15,.9,{biome:12}),C.rock);
  assert.equal(inferredPlantingKind(0,15,.9,null),C.wood);
});
test('A measured canopy is not rescaled by generic maturity or altitude',()=>{
  const p=treeClimate({latitude:34.16,longitude:-117.84});
  assert.equal(treeForm(p,70,80,400,12,1,true,false,{canopyHeight:true,heightKnown:true},true).h,12);
});
test('grass photo sample handles padded low and high-resolution RGB, missing pixels',()=>{
  for(const size of [66,514]){
    const pixels=new Uint8Array(size*size*4);
    for(let i=0;i<pixels.length;i+=4)pixels.set([60,120,45,1],i);
    assert.deepEqual(grassPhotoSample(pixels,.13,.86),[60,120,45,255]);
    pixels.fill(0);assert.deepEqual(grassPhotoSample(pixels,.5,.5),[0,0,0,0]);
  }
});
test('ecology cache recognizes both raster formats and rejects error responses',()=>{
  const lerc=new Uint8Array(30);lerc.set(new TextEncoder().encode('Lerc2 '));assert.ok(validMapBody('ecologyRaster',lerc.buffer));
  const png=new Uint8Array(30);png.set([137,80,78,71]);assert.ok(validMapBody('ecologyRaster',png.buffer));
  assert.ok(validMapBody('ecologyJson',new TextEncoder().encode('{"features":[]}').buffer));
  assert.ok(!validMapBody('ecologyJson',new TextEncoder().encode('{"error":"unavailable"}').buffer));
});

test('visual ecology packing preserves categorical physics data, portal and crop metadata',()=>{
 const tile={values:new Float32Array(4225).fill(10)};
 const square=[[10,20],[10,70],[80,70],[80,20]];
 mapCover(tile,[{code:C.farm,rings:[square]}],487.68,487.68,487.68,.9144);
 const wc=Float32Array.from({length:66**2},(_,i)=>i%66<33?30:20);
 applyEcology(tile,wc,null);
 const raw=tile.materials.slice(),cover=tile.cover.slice(),land=tile.land.slice();
 assert.equal(tile.ecologyCoarse[32],C.meadow);assert.equal(tile.ecologyCoarse[33],C.scrub);
 const n=258,base=new Uint8Array(n*n*4);
 for(let i=0;i<n*n;i++)base.set([raw[i*2],raw[i*2+1],i%256,42],i*4);
 const {pixels,height}=packEcologyMaterials(tile,base,n,4);
 assert.equal(height,275);
 assert.ok(pixels.length>base.length);
 assert.ok(tile.ecologyBlend.includes(7));
 assert.ok(tile.ecologyBlend.includes(0));
 for(let i=0;i<n*n;i++){
  assert.equal(pixels[i*4]%32,base[i*4]);
  assert.deepEqual(pixels.subarray(i*4+1,i*4+4),base.subarray(i*4+1,i*4+4));
  if(base[i*4]===C.farm)assert.equal(pixels[i*4],C.farm);
 }
 for(let i=0;i<66**2;i++)assert.equal(pixels[(n*n+i)*4],tile.ecologyCoarse[i]);
 assert.deepEqual(tile.materials,raw);assert.deepEqual(tile.cover,cover);assert.deepEqual(tile.land,land);
 assert.equal(visualCoverByte(tile,tile.ecologyBlend.indexOf(7),C.snow),C.snow);
});
test('softness guard remains consistent on both sides of a streaming seam',()=>{
 const n=258,span=487.68,a={values:new Float32Array(4225)},b={values:new Float32Array(4225)};
 const polygon=[[-6,20],[-6,460],[7,460],[7,20]];
 mapCover(a,[{code:C.meadow,rings:[polygon]}],span,span,span,.9144);
 mapCover(b,[{code:C.meadow,rings:[polygon]}],0,span,span,.9144);
 const wc=new Float32Array(66**2).fill(20);applyEcology(a,wc,null);applyEcology(b,wc,null);
 for(let y=0;y<n;y++)for(const x of [0,1]){
  const i=y*n+256+x,j=y*n+x;
  assert.equal(a.ecologyBlend[i],b.ecologyBlend[j]);
  assert.equal(a.materials[i*2],b.materials[j*2]);
 }
});
