// Experimental, exact geometry optimization. The third-party encoder is
// loaded only inside the opt-in worker (MIT, meshoptimizer 1.3.0).
import {MeshoptEncoder} from './vendor/meshopt_encoder.js';

const bytesOf=a=>new Uint8Array(a.buffer,a.byteOffset,a.byteLength);
const bytesOfMesh=(attributes,index)=>attributes.reduce((n,a)=>n+a.array.byteLength,0)+(index?.byteLength??0);

// Non-indexed batches often duplicate vertices. Compare the entire raw
// vertex record, including normals, UVs, colors and custom shader attributes.
// Never weld by position alone or use a floating point tolerance.
function exactIndex(attributes,count){
  const views=attributes.map(a=>({bytes:bytesOf(a.array),stride:a.itemSize*a.array.BYTES_PER_ELEMENT}));
  const map=new Map(),indices=new Uint32Array(count),originals=[];
  for(let i=0;i<count;i++){
    let key='';
    for(const {bytes,stride} of views){
      const start=i*stride;
      for(let j=0;j<stride;j++)key+=String.fromCharCode(bytes[start+j]);
    }
    let index=map.get(key);
    if(index===undefined){index=originals.length;map.set(key,index);originals.push(i);}
    indices[i]=index;
  }
  return {indices,originals};
}

export async function optimizeMeshData({attributes,index}){
  if(!MeshoptEncoder.supported)throw Error('Meshoptimizer WebAssembly unavailable');
  await MeshoptEncoder.ready;
  const started=performance.now(),count=attributes[0].array.length/attributes[0].itemSize;
  if(!Number.isInteger(count)||!count||attributes.some(a=>a.array.length!==count*a.itemSize))throw Error('Mismatched vertex streams');
  const triangles=(index?.length??count)/3,beforeBytes=bytesOfMesh(attributes,index);
  if(!Number.isInteger(triangles)||!triangles)throw Error('Not a triangle list');
  let indices,originals;
  if(index){
    indices=Uint32Array.from(index);
    if(indices.some(v=>v>=count))throw Error('Invalid vertex index');
  }else ({indices,originals}=exactIndex(attributes,count));
  const [remap,unique]=MeshoptEncoder.reorderMesh(indices,true,false);
  const resultIndex=unique<=65536?Uint16Array.from(indices):indices;
  const resultAttributes=attributes.map(a=>{
    const array=new a.array.constructor(unique*a.itemSize),source=bytesOf(a.array),target=bytesOf(array);
    const stride=a.itemSize*a.array.BYTES_PER_ELEMENT;
    for(let i=0;i<remap.length;i++){
      if(remap[i]===0xffffffff)continue;
      const start=(originals?originals[i]:i)*stride;
      target.set(source.subarray(start,start+stride),remap[i]*stride);
    }
    return {...a,array};
  });
  const afterBytes=bytesOfMesh(resultAttributes,resultIndex);
  const metrics={beforeBytes,afterBytes,beforeVertices:count,afterVertices:unique,triangles,workerMs:performance.now()-started};
  // Avoid increasing GPU memory for an unindexed mesh with few shared vertices.
  if(afterBytes>beforeBytes)return {skipped:'larger',metrics};
  return {attributes:resultAttributes,index:resultIndex,metrics};
}
