import test from 'node:test';
import assert from 'node:assert/strict';
import {rules} from '../.local/proctree-kit/package/src/rules.js';
import {ThreeJSTreeGen} from '../.local/proctree-kit/package/src/tree.js';
import {createMeshLOD} from '../.local/proctree-kit/package/src/lod.js';
import {createProcBaker,shrubOrganScale} from '../scripts/proctree-bake-core.mjs';
const baker=createProcBaker({rules,ThreeJSTreeGen,createMeshLOD});
function longestFoliageEdge(tree){
 const leaf=tree.children.find(m=>m.name==='leaf');const v=leaf.geometry.attributes.position,idx=leaf.geometry.index.array;
 let d=0;for(let i=0;i<idx.length;i+=3){const a=idx[i],b=idx[i+1],c=idx[i+2];for(const k of [b,c])d=Math.max(d,Math.hypot(v.getX(a)-v.getX(k),v.getY(a)-v.getY(k),v.getZ(a)-v.getZ(k)));}
 return d/(tree.bounds.max.y-tree.bounds.min.y);
}
test('Brittlebush bake reduces oversized foliage in the source geometry without shrinking the crown to a speck',()=>{
 const p=rules({species:'Brittlebush'}),old=new ThreeJSTreeGen({...p,seed:p.seed+3571,resolution:128}),corrected=baker.make('Brittlebush',1,true);
 try{assert.ok(longestFoliageEdge(corrected)<longestFoliageEdge(old)*.45);assert.ok(baker.shape(corrected).width>0.85);assert.equal(shrubOrganScale('English Oak'),1);assert.ok(shrubOrganScale('Bigleaf Hydrangea')<1);}
 finally{old.dispose();corrected.dispose();}
});

test('berry-bearing shrubs also use smaller organs',()=>{
 for(const name of ['Dog Rose','Bearberry','Common Cotoneaster']){
  const p=rules({species:name}),old=new ThreeJSTreeGen({...p,seed:p.seed+3571,resolution:128}),corrected=baker.make(name,1,true);
  try{assert.ok(shrubOrganScale(name)<=.5);assert.ok(longestFoliageEdge(corrected)<longestFoliageEdge(old)*.8,name);}
  finally{old.dispose();corrected.dispose();}
 }
});
