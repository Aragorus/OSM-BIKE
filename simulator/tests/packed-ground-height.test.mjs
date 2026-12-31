import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {GROUND_PBR_BYTES,GROUND_PBR_LAYERS,GROUND_PARALLAX_DEPTH,CHUNKY_PARALLAX_MATERIALS,ROAD_PARALLAX_MATERIALS,PARALLAX_FULL_METRES,PARALLAX_END_METRES} from '../public/parallax-lab-pbr.js';
import {LandTexture as L} from '../public/local-ground.js';
const assets=new URL('../public/assets/ground/',import.meta.url);

test('archived lab heightmap pack is preserved independently of production normal mapping',()=>{
 const old=gunzipSync(readFileSync(new URL('pbr-512-v1.bin',assets)));
 const full=gunzipSync(readFileSync(new URL('pbr-512-height-v2.bin',assets)));
 assert.equal(full.length,GROUND_PBR_BYTES);
 assert.equal(old.length,full.length);
 assert.equal(GROUND_PARALLAX_DEPTH.length,GROUND_PBR_LAYERS);
 assert.deepEqual(CHUNKY_PARALLAX_MATERIALS,[L.limestone,L.rock,L.sandstone,L.chunkyGravel,L.gravel,L.stonyGravel,L.cobble,L.regularCobble,L.setts,L.mud]);
 assert.deepEqual(ROAD_PARALLAX_MATERIALS,[L.chunkyGravel,L.gravel,L.stonyGravel,L.cobble,L.regularCobble,L.setts]);
 for(let i=0;i<33;i++)assert.equal(GROUND_PARALLAX_DEPTH[i]>0,CHUNKY_PARALLAX_MATERIALS.includes(i));
 assert.equal(PARALLAX_FULL_METRES,4);assert.equal(PARALLAX_END_METRES,8);
 const slice=512*512*4;
 for(let layer=0;layer<33;layer++){
   let min=255,max=0,sum=0,sq=0,n=0;
   for(let p=layer*slice;p<(layer+1)*slice;p+=4){
     if(old[p]!==full[p]||old[p+1]!==full[p+1]||old[p+3]!==full[p+3])throw Error('Packed height changed normal XY or roughness: '+layer);
     const v=full[p+2];min=Math.min(v,min);max=Math.max(v,max);
     sum+=v;sq+=v*v;n++;
   }
   assert.equal(min,0);assert.equal(max,255);
   assert.ok(Math.sqrt(sq/n-(sum/n)**2)>20,'Flat height: '+layer);
 }
});
