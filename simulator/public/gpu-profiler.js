// Opt-in with ?profile=1. Never wait for a query or nest TIME_ELAPSED
// queries. A sample covers renderAtmosphere including its world callback.
export class GpuProfiler {
  constructor({sampleLimit=120}={}){this.pending=[];this.samples=[];this.sampleLimit=sampleLimit;this.frame=0;this.discarded=0;}
  dispose(){
    for(const batch of this.pending)for(const {query} of batch)this.gl.deleteQuery(query);
    this.pending=[];this.gl=null;this.ext=null;
  }
  poll(){
    const {gl,ext,pending}=this;
    // Check availability before reading disjoint so invalid results aren't used.
    const ready=pending[0]?.every(({query})=>gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE));
    if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
      this.discarded+=pending.length;
      for(const batch of pending.splice(0))for(const {query} of batch)gl.deleteQuery(query);
      return;
    }
    if(!ready)return;
    const sample={world:0,shadows:0,atmosphere:0,total:0};
    for(const {query,name} of pending.shift()){
      const ms=gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6;
      gl.deleteQuery(query);
      sample[name]+=ms;sample.total+=ms;
    }
    this.samples.push(sample);
    if(this.samples.length>this.sampleLimit)this.samples.shift();
  }
  render(renderer,atmosphere,world){
    if(this.frame++%6)return atmosphere(world);
    const gl=renderer.getContext();
    if(gl.isContextLost()){this.dispose();return atmosphere(world);}
    if(this.gl!==gl){
      this.dispose();this.gl=gl;
      this.ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
      this.samples=[];
    }
    if(!this.ext)return atmosphere(world);
    this.poll();
    const target=this.ext.TIME_ELAPSED_EXT;
    if(this.pending.length>=4||gl.getQuery(target,gl.CURRENT_QUERY))return atmosphere(world);
    const batch=[];
    let active=false,valid=true;
    const stage=name=>{
      if(active){gl.endQuery(target);active=false;}
      if(!name||!valid)return;
      const query=gl.createQuery();
      if(!query){valid=false;return;}
      batch.push({query,name});
      gl.beginQuery(target,query);active=true;
    };
    let completed=false;
    try{
      stage('atmosphere');
      atmosphere(()=>{
        stage('world');
        const shadows=renderer.shadowMap,original=shadows?.render;
        if(original)shadows.render=function(...args){
          stage('shadows');
          try{return original.apply(this,args);}finally{stage('world');}
        };
        try{return world();}
        finally{
          if(original)shadows.render=original;
          stage('atmosphere');
        }
      });
      completed=true;
    }finally{
      stage(null);
      if(valid&&completed)this.pending.push(batch);
      else for(const {query} of batch)gl.deleteQuery(query);
    }
  }
  report(){
    const stats={};
    for(const key of ['world','shadows','atmosphere','total']){
      const a=this.samples.map(row=>row[key]).sort((a,b)=>a-b);
      if(a.length)stats[key]={meanMs:a.reduce((x,y)=>x+y,0)/a.length,p95Ms:a[Math.ceil(.95*a.length)-1],maxMs:a.at(-1)};
    }
    return {supported:!!this.ext,samples:this.samples.length,pending:this.pending.length,discarded:this.discarded,stats};
  }
}
