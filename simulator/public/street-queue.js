import {decodeOSM} from './road-details.js?v=regional-landscape1';
import {earthFrame} from './earth-track.js?v=router1';
import {buildInfrastructure,infrastructureSender} from './osm-infrastructure-job.js?v=regional-landscape1';
import {buildStreets,buildStructureProfiles} from './street-build.js?v=structure-continuity1';
import {IndexedAssetStore} from './asset-cache.js';
export async function clearStreetPlans(){
 const db=new IndexedAssetStore(globalThis.indexedDB,'wowbike-street-plans-v3');
 try{await db.open();await db.clear();}finally{db.db?.close();}
}
// A single worker per active ride bounds CPU use. Provider downloads stay parallel.
export function streetQueue(signal){
 let worker,serial=0;
 const jobs=new Map(),encode=infrastructureSender();
 function stop(){
  worker?.terminate();worker=null;
  for(const job of jobs.values())job.fail();
  jobs.clear();
 }
 try{
  if(typeof Worker!=='undefined'){
   worker=new Worker(new URL('./street-worker.js?v=structure-continuity1',import.meta.url),{type:'module'});
   worker.onerror=stop;
   worker.onmessageerror=stop;
   worker.onmessage=({data:{id,result,error}})=>{
    const job=jobs.get(id);if(!job)return;
    jobs.delete(id);if(error)job.error(error);else job.done(result);
   };
   signal.addEventListener('abort',stop,{once:true});
  }
 }catch{stop();}
 return (input,infrastructure=false)=>new Promise((resolve,reject)=>{
  const id=++serial,decoding=infrastructure==='decode';
  let timer;
  const fail=()=>{
   clearTimeout(timer);
   if(signal.aborted){reject(signal.reason);return;}
   setTimeout(()=>{try{signal.throwIfAborted();resolve(decoding?decodeOSM(input.bytes,earthFrame(input.origin)):infrastructure==='structure'?buildStructureProfiles(input):infrastructure?buildInfrastructure(input):buildStreets(input));}catch(e){reject(e);}},0);
  };
  if(!worker||signal.aborted){fail();return;}
  jobs.set(id,{fail,error:message=>{if(!decoding)return fail();clearTimeout(timer);reject(Error(message));},done:result=>{clearTimeout(timer);resolve(result);}});
  timer=setTimeout(stop,15000);
  try{worker.postMessage({id,infrastructure,input:infrastructure&&!decoding&&infrastructure!=='structure'?encode(input):input});}
  catch{stop();}
 });
}
