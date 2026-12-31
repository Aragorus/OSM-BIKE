import {TerrainGPU} from './gpu.mjs';
import {TileStreamer} from './streaming.mjs';
import {elevation,TILE_SIZE} from './terrain.mjs';
import {parseAsciiDem,sampleDem} from './dem.mjs';

const $=id=>document.getElementById(id);
const canvas=$('world');
const status=$('status');
let streamer=new TileStreamer({capacity:128,radius:4,maxInFlight:2,uploadBudget:16*1024});
const camera={x:0,z:0,y:elevation(0,0)+5.0,yaw:.72,pitch:-.09};
let dem=null;
const ground=(x,z)=>dem?sampleDem(dem,x,z,elevation):elevation(x,z);
let gpu, running=true, paused=false, stress=false, speed=12;
let workers=[],animation=0,last=0,lastHUD=0,cpuMs=0,uploaded=0,recentUpload=0,workerMs=0;
const times=[], keys=new Set();
let drag=null;
const diagnostics={frames:0,errors:[],get resident(){return streamer.resident.size;},get wanted(){return streamer.desired.size;},get coverage(){return streamer.coverage;},get uploadedTiles(){return streamer.totalUploads;},get staleResults(){return streamer.staleResults;},get gpuMs(){return gpu?.gpuMs??null;},get camera(){return {...camera};}};
window.__wow=diagnostics;

function fail(error){
  if(!running) return;
  running=false;
  cancelAnimationFrame(animation);
  workers.forEach(x=>x.worker.terminate());
  const message=String(error?.message||error);
  diagnostics.errors.push(message);
  $('error').textContent=message;
  $('fatal').hidden=false;
  status.textContent='Engine stopped';
  console.error(error);
}
function workerPool(){
  for(let i=0;i<2;i++){
    const slot={worker:new Worker(new URL('./terrain-worker.mjs',import.meta.url),{type:'module'}),job:null};
    if(dem)slot.worker.postMessage({type:'source',dem});
    slot.worker.onmessage=({data})=>{
      const job=slot.job; slot.job=null;
      if(!job) return;
      if(data.error){fail(data.error);return;}
      if(streamer.complete(job,data)) workerMs=data.ms;
      dispatch();
    };
    slot.worker.onerror=event=>fail(event.message||'Terrain worker failed');
    workers.push(slot);
  }
}
function changeSource(next,label){
  for(const slot of workers)slot.worker.terminate();
  workers=[];
  dem=next;
  gpu.clearTiles();
  streamer=new TileStreamer({capacity:128,radius:4,maxInFlight:2,uploadBudget:16*1024});
  camera.x=0;camera.z=0;camera.y=ground(0,0)+5;
  workerPool();
  $('source-label').textContent=label;
}
$('dem-file').addEventListener('change',async event=>{
  const file=event.target.files?.[0];if(!file)return;
  const input=event.target;
  input.disabled=true;
  try{
    if(file.size>64*1024*1024)throw Error('DEM file exceeds 64 MiB');
    const next=parseAsciiDem(await file.text());
    if(!running||!gpu)throw Error('GPU is not ready');
    changeSource(next,'DEM: '+file.name+' · origin '+next.originX+', '+next.originY);
  }catch(error){$('source-label').textContent='Import failed: '+error.message;}
  finally{input.value='';input.disabled=false;}
});
$('procedural').addEventListener('click',()=>{if(gpu&&running)changeSource(null,'Procedural terrain');});

function dispatch(){
  if(!running) return;
  for(const slot of workers){
    if(slot.job) continue;
    const job=streamer.nextRequest();
    if(!job) break;
    slot.job=job;
    slot.worker.postMessage({...job,delay:$('delay').checked?120:0});
  }
}
function togglePause(){paused=!paused;$('pause').textContent=paused?'Resume':'Pause';}
function setSpeed(value){
  speed=Number(value);
  $('speed').value=String(speed);
  $('speed-value').textContent=`${Math.round(speed*3.6)} km/h`;
}
$('speed').addEventListener('input',e=>{stress=false;$('stress').classList.remove('active');setSpeed(e.target.value);});
$('pause').addEventListener('click',togglePause);
$('stress').addEventListener('click',()=>{
  stress=!stress;$('stress').classList.toggle('active',stress);
  setSpeed(stress?240:12);
  if(stress&&paused) togglePause();
});
window.addEventListener('keydown',e=>{
  if(e.target instanceof HTMLInputElement||e.target instanceof HTMLButtonElement) return;
  if([' ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) e.preventDefault();
  keys.add(e.key.toLowerCase());
  if(e.key===' '&&!e.repeat) togglePause();
});
window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
window.addEventListener('blur',()=>keys.clear());
canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener('pointermove',e=>{
  if(!drag) return;
  camera.yaw+=(e.clientX-drag.x)*.003;
  camera.pitch=Math.max(-.8,Math.min(.6,camera.pitch-(e.clientY-drag.y)*.003));
  drag={x:e.clientX,y:e.clientY};
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>drag=null);

function percentile(p){
  if(!times.length) return 0;
  const arr=[...times].sort((a,b)=>a-b);
  return arr[Math.min(arr.length-1,Math.ceil(p*arr.length)-1)];
}
function graph(){
  const c=$('graph'),ctx=c.getContext('2d'),w=c.width,h=c.height;
  ctx.clearRect(0,0,w,h);
  const ceiling=Math.max(40,percentile(.99));
  const y=ms=>h-Math.min(ms/ceiling,1)*(h-3);
  ctx.strokeStyle='#5e756b';ctx.setLineDash([4,3]);ctx.beginPath();
  ctx.moveTo(0,y(16.67));ctx.lineTo(w,y(16.67));ctx.stroke();ctx.setLineDash([]);
  ctx.strokeStyle='#b4ed94';ctx.beginPath();
  times.forEach((v,i)=>{const x=w-(times.length-1-i)*w/239;if(!i)ctx.moveTo(x,y(v));else ctx.lineTo(x,y(v));});
  ctx.stroke();
}
function hud(now){
  const median=percentile(.5),p95=percentile(.95);
  if(now-lastHUD>0) uploaded=recentUpload/(now-lastHUD)*1000;
  recentUpload=0;
  $('fps').innerHTML=median?`${Math.round(1000/median)} <small>FPS</small>`:'— <small>FPS</small>';
  const items=[
    ['Frame time p50 / p95',`${median.toFixed(1)} / ${p95.toFixed(1)} ms`],
    ['CPU frame submission',`${cpuMs.toFixed(2)} ms`],
    ['GPU compute + draw',gpu.gpuMs===null?'Unavailable':`${gpu.gpuMs.toFixed(2)} ms`],
    ['Coverage',`${streamer.coverage} / ${streamer.desired.size}`],
    ['Resident / pool',`${streamer.resident.size} / ${streamer.capacity}`],
    ['Preparing / ready',`${streamer.inFlight.size} / ${streamer.ready.size}`],
    ['Worker generation',`${workerMs.toFixed(2)} ms`],
    ['Height upload / sec',`${(uploaded/1024).toFixed(1)} KiB`],
    ['Static GPU buffers',`${(gpu.allocatedBytes/1048576).toFixed(2)} MiB`],
    ['Terrain draw submissions','1 indirect']
  ];
  $('metrics').replaceChildren(...items.map(([label,value])=>{
    const row=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=label;dd.textContent=value;row.append(dt,dd);return row;
  }));
  $('position').textContent=`Tile ${Math.floor(camera.x/TILE_SIZE)}, ${Math.floor(camera.z/TILE_SIZE)} · ${(Math.hypot(camera.x,camera.z)/1000).toFixed(2)} km displacement`;
  graph();lastHUD=now;
}
function frame(now){
  if(!running) return;
  const begin=performance.now();
  try{
    if(last>0){
      const dtRaw=now-last;
      if(dtRaw<1000){times.push(dtRaw);if(times.length>240)times.shift();}
      const dt=Math.min(.1,dtRaw/1000);
      if(keys.has('a')||keys.has('arrowleft')) camera.yaw-=dt*1.1;
      if(keys.has('d')||keys.has('arrowright')) camera.yaw+=dt*1.1;
      if(keys.has('arrowup'))camera.pitch=Math.min(.6,camera.pitch+dt*.7);
      if(keys.has('arrowdown'))camera.pitch=Math.max(-.8,camera.pitch-dt*.7);
      if(!paused){
        camera.x+=Math.sin(camera.yaw)*speed*dt;
        camera.z+=Math.cos(camera.yaw)*speed*dt;
        camera.y=ground(camera.x,camera.z)+5;
      }
    }
    last=now;
    streamer.setView(camera.x,camera.z,camera.yaw);
    dispatch();
    const upload=streamer.upload((slot,tile)=>gpu.upload(slot,tile));
    recentUpload+=upload.bytes;
    gpu.draw(camera);
    diagnostics.frames++;
    cpuMs=performance.now()-begin;
    if(now-lastHUD>=300) hud(now);
    animation=requestAnimationFrame(frame);
  }catch(e){fail(e);}
}
try{
  gpu=await TerrainGPU.create(canvas,streamer.capacity);
  gpu.device.addEventListener('uncapturederror',event=>fail(event.error));
  gpu.device.lost.then(info=>fail(`GPU device lost: ${info.message}`));
  workerPool();
  $('dem-file').disabled=false;$('procedural').disabled=false;
  status.textContent='WebGPU active';
  diagnostics.adapter=gpu.adapter.info?.description||gpu.adapter.info?.device||'WebGPU adapter';
  setSpeed(speed);
  animation=requestAnimationFrame(frame);
}catch(error){fail(error);}
