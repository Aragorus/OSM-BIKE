import {materialStageConfig} from './gpu-material-stages.js';
// Sequential real-world WebGPU stability test. No settings are persisted by this profile.
export const GPU_STAGES=Object.freeze(['CPU scenery / native renderer','GPU terrain + roadbeds','GPU terrain + grass','GPU terrain + grass + trees']);
export function gpuComputeRequested(params=new URLSearchParams()){
  const mode=params.get('gpuCompute');
  if(mode==='off')return false;
  return mode==='on'||params.has('gpuStage')||params.has('gpuLoadTest')||params.has('materialStage');
}
export function gpuStageConfig(params=new URLSearchParams(),native=true){
  const raw=params.get('gpuStage'),stage=native&&['0','1','2','3'].includes(raw)?Number(raw):!native&&params.get('webglBenchmark')==='1'?0:null;
  const compute=native&&gpuComputeRequested(params),materials=materialStageConfig(params);
  return {stage,terrain:compute&&materials.has(13)&&(stage===null||stage>=1)&&params.get('gpuTerrain')!=='off',grass:compute&&materials.has(14)&&(stage===null||stage>=2)&&params.get('gpuGrass')!=='off',trees:compute&&materials.has(15)&&(stage===null||stage>=3)&&params.get('gpuTrees')!=='off'};
}
export const stageConfig=gpuStageConfig(typeof location==='undefined'?new URLSearchParams():new URLSearchParams(location.search),typeof location!=='undefined'&&new URLSearchParams(location.search).get('renderer')!=='webgl');
export const stageActive=stageConfig.stage!==null;
const baselineStageGraphics=Object.freeze({fps:25,resolution:.5,antiAliasing:0,npcs:4,vegetation:250,vegetationAmount:50,renderDistance:500,loadDistance:750,distantImageryRange:0,lowSatelliteBlend:55,shadows:false,shadowMode:'classic',bloom:false,canopyShafts:false,filmGrain:0,motionBlur:false,streetlamps:false,bikeLights:false,wildlife:false,weather:false,dayNightCycle:false,localTime:false,worldTime:720,zoneFog:false});
// Material isolation runs at normal screen resolution and the full frame-rate target.
export function materialGraphicsProfile(params=new URLSearchParams()){
  const range=params.get('traceRange')==='1000'?1000:500;
  return Object.freeze({...baselineStageGraphics,fps:60,resolution:1,renderDistance:range,loadDistance:range+250,shadows:params.get('traceShadows')!=='off',shadowMode:'treegen'});
}
// Load-test 4 retains the staged test's other settings and compute selection.
// This is an opt-in profile, not a change to the user's normal graphics settings.
export function gpuLoadTestProfile(params=new URLSearchParams(),active=true){
  const test=active&&params.get('gpuLoadTest')==='4'?4:null;
  return {test,graphics:Object.freeze({...baselineStageGraphics,...(test===4?{renderDistance:1000,loadDistance:1250,resolution:1,shadows:true,shadowResolution:2048,shadowRadius:100,shadowHz:30}:{})})};
}
export const {test:stageLoadTest,graphics:stageGraphics}=gpuLoadTestProfile(typeof location==='undefined'?new URLSearchParams():new URLSearchParams(location.search),stageActive);
export const gpuWorkStopped=r=>!!(r?.wowbikeGpuFault||r?.wowbikeGpuTestStopped);
export class GpuStageRun{
  constructor({stage,config=gpuStageConfig(new URLSearchParams(`gpuStage=${stage}`)),backend='WebGPU',requireVegetation=false,warmup=6000,duration=10000,timeout=180000,now=()=>performance.now()}={}){this.stage=stage;this.config=config;this.backend=backend;this.requireVegetation=requireVegetation;this.warmup=warmup;this.duration=duration;this.timeout=timeout;this.now=now;this.started=now();this.phase='Preparing';this.frameTimes=[];this.pending=false;this.sampleStart=null;this.last=null;this.result=null;this.routeFrames=null;this.frameCount=0;}
  tick({ready=false,fault=null,faultDetail=null,generation={},trees={},viewport=null,tiles=0,sceneStats=null}={}){
    const t=this.now();if(this.result)return this.result;
    if(fault||t-(this.sampleStart??this.started)>this.timeout)return this.finish(fault?'Failed':'Timed out',{fault:fault??(this.sampleStart===null?'Preparation time limit exceeded':'Measurement time limit exceeded'),faultDetail,generation,trees,viewport,tiles,sceneStats});
    if(!ready)return null;
    if(this.readyAt===undefined){this.readyAt=t;this.phase='Warming up';}
    if(t-this.readyAt>=this.warmup&&this.sampleStart===null&&(!this.routeFrames||!this.pending)){this.phase='Measuring';this.sampleStart=t;this.last=null;this.baseline={...generation,trees:{...trees}};}
    if(this.routeFrames&&this.sampleStart!==null&&!this.routeComplete&&t-(this.last??this.sampleStart)>20000)return this.finish('Timed out',{fault:'No completed frames for 20 seconds',generation,trees,viewport,tiles,sceneStats});
    if(this.sampleStart!==null&&(this.routeFrames?this.routeComplete&&!this.pending:t-this.sampleStart>=this.duration))return this.finish('Finished',{generation,trees,viewport,tiles,sceneStats});
    return null;
  }
  completed(){if(this.result||this.sampleStart===null)return;const t=this.now();if(this.last!==null)this.frameTimes.push(t-this.last);this.last=t;this.frameCount++;}
  get routeComplete(){return this.routeFrames!==null&&this.frameCount>=this.routeFrames;}
  finish(status,extra={}){if(this.result)return this.result;this.phase=status;const a=[...this.frameTimes].sort((a,b)=>a-b),mean=a.length?a.reduce((s,n)=>s+n,0)/a.length:null;
    const g=extra.generation??{},trees=extra.trees??{},errors=(g.computeFailures??0)+(trees.failures??0),coverage={terrain:(g.terrainTiles??0)>0,grass:(g.grassDispatches??0)>0,trees:(trees.dispatches??0)>0},exercised=Object.keys(coverage).every(k=>!this.config[k]||coverage[k]),unexpected=Object.keys(coverage).filter(k=>!this.config[k]&&coverage[k]);
    const vegetation=extra.sceneStats?.vegetation,sceneCoverage={grass:(vegetation?.grass?.cards??0)>0,trees:(vegetation?.procTrees?.forest?.trees??0)>0};
    const durationMs=this.sampleStart===null?0:this.now()-this.sampleStart,completedFrames=a.length+(this.last===null?0:1);
    this.result={stage:this.stage,renderer:this.backend,name:this.backend==='WebGL2'?'CPU scenery / legacy WebGL2 renderer':GPU_STAGES[this.stage],status:status==='Finished'?(errors||unexpected.length?'Failed':(!exercised||a.length<3||(this.requireVegetation&&!Object.values(sceneCoverage).every(Boolean))?'Inconclusive':'Passed')):status,durationMs,completedFrames,windowFps:durationMs>0?1000*completedFrames/durationMs:null,pendingAtEnd:this.pending,completedFrameIntervals:a.length,completedFps:mean?1000/mean:null,p95CompletedFrameMs:a.length?a[Math.ceil(a.length*.95)-1]:null,maxCompletedFrameMs:a.at(-1)??null,exercised,coverage,sceneCoverage,unexpected,errors,...extra};return this.result;
  }
}
