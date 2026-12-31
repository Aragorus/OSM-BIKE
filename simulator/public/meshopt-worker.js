import {optimizeMeshData} from './meshopt-transform.js';
self.onmessage=async({data:{id,input}})=>{
  try{
    const result=await optimizeMeshData(input);
    const transfer=result.index?[result.index.buffer,...result.attributes.map(a=>a.array.buffer)]:[];
    self.postMessage({id,result},transfer);
  }catch(error){self.postMessage({id,error:String(error.message??error)});}
};
