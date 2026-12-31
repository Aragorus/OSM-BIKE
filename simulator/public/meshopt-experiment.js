import {BufferAttribute,StaticDrawUsage} from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

const query=typeof document!=='undefined'?new URLSearchParams(location.search):null;
export const meshoptTest=query?.get('meshopt')==='1'||query?.get('meshopt')==='0';
// Production rides optimize by default; the explicit A/B baseline and
// emergency fallback remain available with ?meshopt=0. Node has no worker.
export const meshoptMode=params=>params!=null&&params.get('meshopt')!=='0';
export const meshoptEnabled=meshoptMode(query);
const MAX_QUEUE=96,MAX_BYTES=16*1024*1024,MIN_VERTICES=96;
const fresh=()=>({offered:0,optimized:0,skipped:0,cancelled:0,failed:0,triangles:0,beforeVertices:0,afterVertices:0,beforeBytes:0,afterBytes:0,workerMs:0,mainMs:0});

// Only explicit static world mesh call sites enroll. No scene scans, per-frame
// work, shader changes or network requests in the explicit off configuration.
export class MeshoptExperiment{
  constructor({enabled=false,createWorker=()=>new Worker(new URL('./meshopt-worker.js',import.meta.url),{type:'module'})}={}){
    this.enabled=enabled;this.createWorker=createWorker;this.seen=new WeakSet();this.queue=[];this.stats=fresh();this.categories={};this.seq=0;this.closed=false;
  }
  report(){return {enabled:this.enabled,stopped:this.closed,library:'meshoptimizer 1.3.0',pending:this.queue.length+Number(!!this.active),error:this.error??null,...this.stats,categories:this.categories};}
  offer(geometry,category='scenery'){
    if(!this.enabled||this.closed||!geometry||this.seen.has(geometry))return false;
    const position=geometry.getAttribute('position'),index=geometry.index,attributes=Object.entries(geometry.attributes);
    if(!position||position.count<MIN_VERTICES||geometry.groups.length||geometry.drawRange.start!==0||geometry.drawRange.count!==Infinity||Object.keys(geometry.morphAttributes).length||geometry.isInstancedBufferGeometry)return false;
    if(attributes.some(([,a])=>!a.isBufferAttribute||a.isInterleavedBufferAttribute||a.isInstancedBufferAttribute||a.isFloat16BufferAttribute||a.usage!==StaticDrawUsage||a.count!==position.count))return false;
    if(index&&(!index.isBufferAttribute||index.usage!==StaticDrawUsage||index.itemSize!==1))return false;
    const count=index?.count??position.count,bytes=attributes.reduce((n,[,a])=>n+a.array.byteLength,0)+(index?.array.byteLength??0);
    if(count%3||bytes>MAX_BYTES||this.queue.length>=MAX_QUEUE)return false;
    this.seen.add(geometry);this.stats.offered++;(this.categories[category]??=fresh()).offered++;
    const job={id:++this.seq,geometry,category,index,attributes,versions:attributes.map(([,a])=>a.version),indexVersion:index?.version,cancelled:false};
    job.dispose=()=>{job.cancelled=true;};geometry.addEventListener('dispose',job.dispose);
    this.queue.push(job);this.schedule();return true;
  }
  static eligible(mesh){
    const u=mesh.userData;
    return mesh.isMesh&&!mesh.isSkinnedMesh&&!mesh.isInstancedMesh&&!Array.isArray(mesh.material)&&mesh.material&&!mesh.material.transparent&&!mesh.material.isShaderMaterial&&!u.grass&&!u.farGrass&&!u.crop&&!u.flora&&!u.woodland;
  }
  offerMesh(mesh,category){if(this.enabled&&MeshoptExperiment.eligible(mesh))return this.offer(mesh.geometry,category);return false;}
  schedule(){if(!this.active&&!this.scheduled&&!this.closed){this.scheduled=true;setTimeout(()=>{this.scheduled=false;this.pump();},0);}}
  current(job){return !job.cancelled&&job.geometry.index===job.index&&job.index?.version===job.indexVersion&&job.attributes.length===Object.keys(job.geometry.attributes).length&&job.attributes.every(([name,a],i)=>job.geometry.getAttribute(name)===a&&a.version===job.versions[i]);}
  count(job,name,value=1){this.stats[name]+=value;this.categories[job.category][name]+=value;}
  finish(job){clearTimeout(job.timeout);job.geometry.removeEventListener('dispose',job.dispose);if(this.active===job)this.active=null;this.schedule();}
  pump(){
    if(this.closed||this.active)return;
    const job=this.queue.shift();if(!job)return;
    if(!this.current(job)){this.count(job,'cancelled');this.finish(job);return;}
    this.active=job;
    try{
      if(!this.worker){
        this.worker=this.createWorker();this.worker.onmessage=event=>this.receive(event.data);this.worker.onerror=event=>{event.preventDefault?.();this.stop(event.message||'Meshoptimizer worker failed');};
        this.worker.onmessageerror=()=>this.stop('Meshoptimizer worker response could not be decoded');
      }
      const start=performance.now();
      // Copy only the one active request. Never detach live render buffers.
      const attributes=job.attributes.map(([name,a])=>({name,itemSize:a.itemSize,array:a.array.slice()})),index=job.index?.array.slice()??null;
      const transfer=attributes.map(a=>a.array.buffer);if(index)transfer.push(index.buffer);
      this.worker.postMessage({id:job.id,input:{attributes,index}},transfer);
      job.timeout=setTimeout(()=>{if(this.active===job)this.stop('Meshoptimizer job timed out');},20000);
      this.count(job,'mainMs',performance.now()-start);
    }catch(error){this.stop(error.message);}
  }
  receive({id,result,error}){
    const job=this.active;if(!job||id!==job.id)return;
    clearTimeout(job.timeout);
    try{
      if(error){this.count(job,'failed');this.error=error;return;}
      if(!this.current(job)){this.count(job,'cancelled');return;}
      const m=result.metrics;this.count(job,'workerMs',m.workerMs);
      if(result.skipped){this.count(job,'skipped');return;}
      const start=performance.now(),geometry=job.geometry;
      // Preserve the actual geometry object (including bounds, groups, custom
      // data and aliases from instanced trees). Release its old GPU buffers
      // before installing the fully remapped attributes, in a single JS task.
      const next=result.attributes.map(a=>{
        const old=geometry.getAttribute(a.name),attribute=new BufferAttribute(a.array,a.itemSize,old.normalized);
        attribute.name=old.name;attribute.gpuType=old.gpuType;attribute.setUsage(old.usage);return [a.name,attribute];
      });
      const index=new BufferAttribute(result.index,1);
      geometry.removeEventListener('dispose',job.dispose);geometry.dispose();
      for(const [name,attribute] of next)geometry.setAttribute(name,attribute);
      geometry.setIndex(index);
      this.count(job,'optimized');for(const name of ['triangles','beforeVertices','afterVertices','beforeBytes','afterBytes'])this.count(job,name,m[name]);
      this.count(job,'mainMs',performance.now()-start);
    }catch(e){this.count(job,'failed');this.error=e.message;}
    finally{this.finish(job);}
  }
  stop(error){
    this.closed=true;if(error)this.error=error;this.worker?.terminate();this.worker=null;
    if(this.active){this.count(this.active,error?'failed':'cancelled');this.finish(this.active);}
    for(const job of this.queue){this.count(job,'cancelled');job.geometry.removeEventListener('dispose',job.dispose);}
    this.queue=[];
  }
}
export const meshoptExperiment=new MeshoptExperiment({enabled:meshoptEnabled});
