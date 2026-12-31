import test from 'node:test';
import assert from 'node:assert/strict';
import {terrainAdjacency} from '../public/gpu-generation.js';

test('GPU terrain face adjacency preserves all original triangle winding and isolated vertices',()=>{
  const index=new Uint32Array([0,2,1,1,2,3]);
  const {starts,pairs}=terrainAdjacency(index,5);
  assert.deepEqual([...starts],[0,1,3,5,6,6]);
  assert.deepEqual([...pairs],[2,1,0,2,2,3,1,0,3,1,1,2]);
});
test('GPU terrain face adjacency reconstructs area-weighted normals from an irregular stitched mesh',()=>{
  const vertices=[[0,0,0],[2,0,0],[0,1,1],[2,3,1],[1,.5,.5]],indices=Uint32Array.from([0,2,4,0,4,1,1,4,3,2,3,4]);
  const {starts,pairs}=terrainAdjacency(indices,vertices.length);
  const sub=(a,b)=>a.map((v,k)=>v-b[k]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],acc=(a,b)=>b.forEach((v,k)=>a[k]+=v);
  const reference=vertices.map(()=>[0,0,0]);
  for(let i=0;i<indices.length;i+=3){const [a,b,c]=indices.slice(i,i+3),normal=cross(sub(vertices[b],vertices[a]),sub(vertices[c],vertices[a]));for(const j of [a,b,c])acc(reference[j],normal);}
  for(let i=0;i<vertices.length;i++){const sum=[0,0,0];for(let j=starts[i];j<starts[i+1];j++)acc(sum,cross(sub(vertices[pairs[j*2]],vertices[i]),sub(vertices[pairs[j*2+1]],vertices[i])));assert.deepEqual(sum,reference[i]);}
});
