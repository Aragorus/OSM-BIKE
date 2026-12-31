import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rules} from '../.local/proctree-kit/package/src/rules.js';
import {ThreeJSTreeGen} from '../.local/proctree-kit/package/src/tree.js';
import {createMeshLOD} from '../.local/proctree-kit/package/src/lod.js';
import {createProcBaker} from '../scripts/proctree-bake-core.mjs';
import {clusterLeafAtlas,ordinaryLeafTiles} from '../scripts/proctree-leaf-clusters.mjs';
import {treeLeafClusterRevision} from '../scripts/proctree-runtime-bake.mjs';
const baker=createProcBaker({rules,ThreeJSTreeGen,createMeshLOD});
function tilePixels(data,n,q){const d=n/2,rows=[];for(let y=0;y<d;y++){let start=4*((y+(q>>1)*d)*n+(q%2)*d);rows.push(data.subarray(start,start+4*d));}return Buffer.concat(rows);}
const coverage=bytes=>bytes.filter((v,i)=>i%4===3&&v>=97).length/(bytes.length/4);
test('broadleaf cards use smaller deterministic leaf clusters without losing coverage or moving vertices',()=>{
 for(const name of ['Red Maple','Japanese Maple','English Oak','European Beech','Apple Tree']){
  const tree=baker.make(name);try{
   assert.ok(treeLeafClusterRevision(name));const tiles=ordinaryLeafTiles(tree);assert.ok(tiles.length,name);
   const leaf=tree.children[1],before=leaf.geometry.attributes.position.array.slice(),indices=leaf.geometry.index.array.slice();
   for(const n of [128,512]){
    const base=baker.fromTexture(leaf,n),a=clusterLeafAtlas(tree,base.slice(),n);assert.deepEqual(a,clusterLeafAtlas(tree,base.slice(),n));
    for(let i=0;i<4;i++){const old=tilePixels(base,n,i),newer=tilePixels(a,n,i);if(tiles.includes(i)){assert.notDeepEqual(newer,old,name);assert.ok(coverage(newer)>=coverage(old)*.78,`${name} ${n} tile ${i}`);assert.ok(coverage(newer)<.8);}else assert.deepEqual(newer,old,name+' non-leaf tile');}
   }
   assert.deepEqual(leaf.geometry.attributes.position.array,before);assert.deepEqual(leaf.geometry.index.array,indices);
   if(name==='Apple Tree')assert.deepEqual(tiles,[0,1]);
  }finally{tree.dispose();}
 }
});
test('conifers, palm fronds and shrubs retain their original texture and cache key',()=>{
 for(const name of ['Norway Spruce','Date Palm','Common Hazel']){const t=baker.make(name);try{const base=baker.fromTexture(t.children[1]);assert.equal(treeLeafClusterRevision(name),false);assert.deepEqual(clusterLeafAtlas(t,base.slice(),128),base);}finally{t.dispose();}}
});
test('cluster artwork only changes the nearby mesh atlas layer, retaining impostors and geometry',()=>{
 const old=baker.generate('Red Maple',{singleLOD:true,starter:true,leafClusters:false}),a=baker.generate('Red Maple',{singleLOD:true,starter:true});
 const size=128*128*4,x=new Uint8Array(old.rgba),y=new Uint8Array(a.rgba);
 assert.deepEqual(a.model,old.model);assert.deepEqual(a.triangles,old.triangles);assert.deepEqual(x.subarray(0,size),y.subarray(0,size));assert.notDeepEqual(x.subarray(size,2*size),y.subarray(size,2*size));assert.deepEqual(x.subarray(2*size),y.subarray(2*size));
});
