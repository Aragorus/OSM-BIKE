import {decodeOSM} from './road-details.js?v=regional-landscape1';
import {earthFrame} from './earth-track.js?v=router1';
import {infrastructureReceiver} from './osm-infrastructure-job.js?v=regional-landscape1';
const infrastructureJob=infrastructureReceiver();
import {buildStreets,buildStructureProfiles} from './street-build.js?v=structure-continuity1';
import {IndexedAssetStore} from './asset-cache.js';
const store=new IndexedAssetStore(globalThis.indexedDB,'wowbike-street-plans-v3');
const opened=store.open().then(()=>true,()=>false);
const encoder=new TextEncoder();
async function lookup(input){
 if(!await opened)return;
 const meta=JSON.stringify(input,(k,v)=>v instanceof Map?[...v]:ArrayBuffer.isView(v)?k==='points'?Array.from(v):null:v);
 const parts=[encoder.encode('structure-continuity-v1:'+meta),new Uint8Array(input.window.data.buffer),new Uint8Array(input.grid.values.buffer)];
 const data=new Uint8Array(parts.reduce((sum,p)=>sum+p.length,0));
 let offset=0;for(const p of parts){data.set(p,offset);offset+=p.length;}
 const key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data))).join('.');
 return {key,...await store.read(key)};
}
self.onmessage=async({data:{id,input,infrastructure}})=>{
 try{
  if(infrastructure==='decode'){
   self.postMessage({id,result:decodeOSM(input.bytes,earthFrame(input.origin))});
   return;
  }
  if(infrastructure==='structure'){
   self.postMessage({id,result:buildStructureProfiles(input)});
   return;
  }
  if(infrastructure){
   self.postMessage({id,result:infrastructureJob(input)});
   return;
  }
  const ticket=await Promise.race([lookup(input).catch(()=>null),new Promise(resolve=>setTimeout(resolve,120,null))]);
  let result=ticket?.entry?.result;
  if(!result){
   result=buildStreets(input);
   if(ticket){
    const {plan,rows}=result;
    const byteLength=20000+(plan.markings?.byteLength||0)+(result.roadbed?.heights.byteLength||0)+rows.length*1500+plan.walks.length*400;
    void store.write(ticket.key,{data:{byteLength},result},128*1024*1024,ticket.generation).catch(()=>{});
   }
  }
  self.postMessage({id,result});
 }catch(error){self.postMessage({id,error:error.message});}
};
