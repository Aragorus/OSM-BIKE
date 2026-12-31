import {METRES_PER_WORLD_UNIT as M} from './units.js';
export const BENCHMARK_SPEED_KMH=60, BENCHMARK_HZ=25;
export const SUITE_KEY='wowbike-renderer-benchmark-suite-v3';
export const SUITE_STAGES=Object.freeze([
 {id:'gpu0',stage:0,label:'0 · CPU scenery / WebGPU'},
 {id:'gpu1',stage:1,label:'1 · GPU terrain and roadbeds'},
 {id:'gpu2',stage:2,label:'2 · GPU terrain + grass'},
 {id:'gpu3',stage:3,label:'3 · GPU terrain + grass + trees'},
 {id:'gpu4',stage:3,loadTest:4,label:'4 · WebGPU, full resolution, shadows, 1000 m'},
 {id:'gl0',stage:0,webgl:true,label:'WebGL · 500 m, half resolution, no shadows'},
 {id:'gl4',stage:0,webgl:true,loadTest:4,label:'WebGL · 1000 m, full resolution, shadows'}
]);
export function suiteProfiles(mode='all'){
  if(mode==='webgpu')return SUITE_STAGES.filter(p=>!p.webgl);
  if(mode==='webgl')return SUITE_STAGES.filter(p=>p.webgl);
  if(mode==='renderers')return ['gl0','gpu3','gl4','gpu4'].map(id=>SUITE_STAGES.find(p=>p.id===id));
  return SUITE_STAGES;
}
export function profileUrl(profile){const {stage,loadTest,webgl}=profile;return '?mallorca=1&gpuStage='+stage+(loadTest?'&gpuLoadTest='+loadTest:'')+(webgl?'&renderer=webgl&webglBenchmark=1':'');}
export function suiteUrl(i,mode='all'){return profileUrl(suiteProfiles(mode)[i])+'&gpuSuite='+i+'&gpuSuiteMode='+mode;}
// Only publish a percentage for complete, matched runs. Do not silently
// compare a resized tab, changed graphics profile or incomplete replay.
export function matchedPair(webgl,webgpu){
 const reject=reason=>({ok:false,reason});
 if(webgl.renderer!=='WebGL2'||webgpu.renderer!=='WebGPU')return reject('different or missing renderer metadata');
 if([webgl,webgpu].some(r=>r.status!=='Passed'||!Number.isFinite(r.windowFps)||r.windowFps<=0||!r.sceneCoverage?.grass||!r.sceneCoverage?.trees))return reject('incomplete run or vegetation coverage');
 const a=webgl.route,b=webgpu.route;
 if(!a?.sha256||!b?.sha256||['sha256','revision','metres','expectedFrames','speedKmh','poseHz','panDegrees'].some(k=>a[k]!==b[k])||[webgl,webgpu].some(r=>r.completedFrames!==r.route.expectedFrames||Math.abs(r.route.completedMetres-r.route.metres)>.01))return reject('different or incomplete route');
 if(!webgl.viewport?.length||webgl.viewport.join('x')!==webgpu.viewport?.join('x'))return reject('different viewport sizes');
 const ga=webgl.settings,gb=webgpu.settings;
 if(!ga||!gb)return reject('missing settings');
 if([...new Set([...Object.keys(ga),...Object.keys(gb)])].some(k=>ga[k]!==gb[k]))return reject('different graphics settings');
 if(ga.shadows&&[webgl,webgpu].some(r=>!r.sceneStats?.shadows?.enabled))return reject('requested shadows were not active');
 return {ok:true,change:(webgpu.windowFps/webgl.windowFps-1)*100};
}
export function benchmarkMap(map,data){
 if(data.revision!==map.index.values().next().value?.revision||!Array.isArray(data.points)||data.points.length<2||data.metres<=0||!data.points.every((p,i)=>p.length===5&&p.every(Number.isFinite)&&(!i||p[0]>data.points[i-1][0]))||data.points.at(-1)[0]!==data.metres)throw Error('Invalid or obsolete packaged benchmark route');
 const route={...map.route,id:'sa-calobra-gpu-benchmark',title:data.title,points:data.points,metres:data.metres,startIndex:0};
 return {...map,spawn:data.points[0],route,course:{island:true,points:data.points,stops:[{index:0,label:'Benchmark descent'}]},benchmark:data};
}
export function benchmarkFrames(data){return Math.ceil(data.metres/(BENCHMARK_SPEED_KMH/3.6/BENCHMARK_HZ))+1;}
function sample(data,s){
 const p=data.points;s=Math.max(0,Math.min(data.metres,s));let lo=0,hi=p.length-1;
 while(hi-lo>1){const mid=(lo+hi)>>1;if(p[mid][0]<=s)lo=mid;else hi=mid;}
 const a=p[lo],b=p[hi],t=(s-a[0])/(b[0]-a[0]);return a.slice(1,4).map((v,i)=>v+(b[i+1]-v)*t);
}
export function benchmarkPose(data,frame){
 const s=Math.min(data.metres,Math.max(0,frame)*(BENCHMARK_SPEED_KMH/3.6/BENCHMARK_HZ));
 const [x,y,z]=sample(data,s),a=sample(data,s-4),b=sample(data,s+5);
 return {s,x,y,z,heading:Math.atan2(a[0]-b[0],a[2]-b[2]),yaw:.8*Math.sin(2*Math.PI*s/200),pitch:-.08+.035*Math.sin(2*Math.PI*s/125),speed:BENCHMARK_SPEED_KMH/3.6};
}
