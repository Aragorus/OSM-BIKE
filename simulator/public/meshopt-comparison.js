// Pure helpers shared by the live A/B panel and its regression tests.
export const SAMPLE_SECONDS=30;
export const COMPARISON_VERSION=3;
export const COMPARISON_KEY='wowbike-meshopt-comparison-v3';
const finite=x=>Number.isFinite(x)?x:null;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fields=r=>({graphics:r.graphics,viewport:r.comparison?.viewport,map:r.comparison?.map,route:r.comparison?.route,camera:r.comparison?.camera});

export function sampleConfigurationMatches(a,b){return same(fields(a),fields(b));}

export function makeMeshoptSample(start,end,seconds){
  if(!(seconds>=SAMPLE_SECONDS-0.1)||!start.comparison?.ready||!end.comparison?.ready||!sampleConfigurationMatches(start,end)||start.meshoptimizer?.enabled!==end.meshoptimizer?.enabled||!(end.frameInterval?.samples>=2)||!(end.frameInterval.meanMs>0))return null;
  const m=end.meshoptimizer,interval=end.frameInterval,cpu=end.frameCpu,gpu=end.gpu?.stats?.total;
  // Pending work and lifetime buffer savings are useful context, not VRAM usage.
  return JSON.parse(JSON.stringify({version:COMPARISON_VERSION,mode:m.enabled?'on':'off',seconds,finishedAt:new Date().toISOString(),configuration:fields(end),start:start.comparison,end:end.comparison,
    averages:{fps:1000/interval.meanMs,cpuMs:finite(cpu.meanMs),p95Ms:finite(interval.p95Ms),gpuMs:end.gpu?.supported&&end.gpu.samples>0?finite(gpu?.meanMs):null},
    frames:cpu.samples,gpuSamples:end.gpu?.samples??0,render:end.render,tiles:{terrain:end.terrainTiles,scenery:end.sceneryTiles},meshoptimizer:m,
    sampleJobs:{optimized:m.optimized-start.meshoptimizer.optimized,workerMs:m.workerMs-start.meshoptimizer.workerMs,mainMs:m.mainMs-start.meshoptimizer.mainMs},report:end}));
}

const percent=(baseline,optimized)=>Number.isFinite(baseline)&&baseline>0&&Number.isFinite(optimized)?100*(optimized-baseline)/baseline:null;
export function compareMeshoptSamples(off,on){
  if(!off||!on)return null;
  const warnings=[];
  if(!same(off.configuration,on.configuration))warnings.push('Graphics, viewport, map, route or camera differ. Repeat with matching settings.');
  if(on.meshoptimizer.error||on.meshoptimizer.failed||!on.meshoptimizer.optimized)warnings.push('Optimizer failed or processed no meshes. Check the optimized run.');
  if(on.meshoptimizer.pending||on.sampleJobs.optimized)warnings.push('Optimization continued during the sample; repeat after warm-up for steady-state performance.');
  if(Math.abs(off.seconds-on.seconds)>1)warnings.push('Sample durations differ.');
  const a=off.averages,b=on.averages;
  if(a.fps>=.97*off.configuration.graphics?.fps&&b.fps>=.97*on.configuration.graphics?.fps)warnings.push('Both runs reached the FPS cap. Compare CPU/GPU times instead.');
  const relative=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)>Math.max(x,y)*.15;
  if(relative(off.render?.frameTriangles,on.render?.frameTriangles)||relative(off.render?.frameCalls,on.render?.frameCalls))warnings.push('End-of-sample scene complexity differs by over 15%; repeat the same section.');
  const {beforeBytes,afterBytes}=on.meshoptimizer;
  return {matchedConfiguration:same(off.configuration,on.configuration),warnings,changes:{fps:percent(a.fps,b.fps),cpuMs:percent(a.cpuMs,b.cpuMs),p95Ms:percent(a.p95Ms,b.p95Ms),gpuMs:percent(a.gpuMs,b.gpuMs)},bufferSavingsPercent:beforeBytes>0?100*(beforeBytes-afterBytes)/beforeBytes:null};
}

export function readMeshoptComparison(storage){
  try{const parsed=JSON.parse(storage?.getItem(COMPARISON_KEY));return Object.fromEntries(['off','on'].filter(key=>parsed?.[key]?.version===COMPARISON_VERSION&&parsed[key].mode===key&&parsed[key].averages&&parsed[key].configuration&&parsed[key].meshoptimizer&&parsed[key].sampleJobs).map(key=>[key,parsed[key]]));}catch{return {};}
}
