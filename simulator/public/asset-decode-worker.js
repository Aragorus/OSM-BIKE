import {decodeTask,transferBuffers} from './asset-decode-tasks.js?v=ride-balance1';
self.onmessage=async({data:{id,type,args}})=>{
  try{const value=await decodeTask(type,args);self.postMessage({id,value},transferBuffers(value));}
  catch(error){self.postMessage({id,error:{name:error.name,message:error.message}});}
};
self.postMessage({ready:true});
