import {createServer} from 'node:http';
import {readFile,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,dirname,join,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../public');
const html=`<!doctype html><meta charset=utf-8><pre id="result">RUNNING</pre><script type="module">
import * as T from '/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {MeshoptExperiment,meshoptEnabled,meshoptTest} from '/meshopt-experiment.js?v=default2';
import {installMeshoptPanel} from '/meshopt-test-panel.js?v=3';
import {COMPARISON_KEY} from '/meshopt-comparison.js?v=3';
const out=document.querySelector('#result');
try{
 if(!meshoptEnabled||meshoptTest)throw Error('normal browser URL did not default to Meshoptimizer');
 const experiment=new MeshoptExperiment({enabled:true});
 const renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});renderer.setSize(480,320);document.body.append(renderer.domElement);
 const errors=[];renderer.debug.onShaderError=(gl,p,v,f)=>errors.push([gl.getProgramInfoLog(p),gl.getShaderInfoLog(v),gl.getShaderInfoLog(f)].join(' '));
 const scene=new T.Scene();scene.background=new T.Color('#b6d2e7');scene.add(new T.HemisphereLight('#fff8dc','#716650',2.4));
 const sun=new T.DirectionalLight('#fff2ce',2);sun.position.set(-5,12,8);scene.add(sun);
 const camera=new T.PerspectiveCamera(48,480/320,.1,100);camera.position.set(13,10,17);camera.lookAt(0,0,0);
 const ground=new T.PlaneGeometry(34,34,32,32).rotateX(-Math.PI/2);const p=ground.getAttribute('position');
 for(let i=0;i<p.count;i++)p.setY(i,Math.sin(p.getX(i)*.45)*Math.cos(p.getZ(i)*.6)*.2);ground.computeVertexNormals();
 const green=new T.MeshLambertMaterial({color:'#77874e'});scene.add(new T.Mesh(ground,green));
 const blocks=new T.BoxGeometry(3,3,3,8,8,8).toNonIndexed();blocks.clearGroups();const brickMat=new T.MeshLambertMaterial({color:'#9b7557'});
 const house=new T.Mesh(blocks,brickMat);house.position.set(-2,1.5,0);scene.add(house);
 const model=new T.PlaneGeometry(1.7,4,10,12);model.translate(0,2,0);const n=model.getAttribute('position').count;model.setAttribute('color',new T.BufferAttribute(Uint8Array.from({length:n*3},(_,i)=>[45,120,56][i%3]),3,true));
 const trees=new T.InstancedMesh(model,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),5);for(let i=0;i<5;i++)trees.setMatrixAt(i,new T.Matrix4().makeTranslation(2+i,0,-3+i*.75));scene.add(trees);
 const gl=renderer.getContext();const capture=()=>{renderer.render(scene,camera);const pixels=new Uint8Array(480*320*4);gl.readPixels(0,0,480,320,gl.RGBA,gl.UNSIGNED_BYTE,pixels);return {pixels,triangles:renderer.info.render.triangles,calls:renderer.info.render.calls};};
 const before=capture();
 if(!experiment.offer(ground,'terrain')||!experiment.offer(blocks,'building')||!experiment.offer(model,'TreeGen'))throw Error('fixture not enrolled');
 const limit=Date.now()+10000;while(experiment.report().pending&&Date.now()<limit)await new Promise(r=>setTimeout(r,10));
 const stats=experiment.report();if(stats.optimized!==3||stats.pending||stats.failed)throw Error('worker results '+JSON.stringify(stats));
 const after=capture();let changed=0,large=0;for(let i=0;i<before.pixels.length;i+=4){const d=Math.max(...[0,1,2].map(c=>Math.abs(before.pixels[i+c]-after.pixels[i+c])));if(d)changed++;if(d>4)large++;}
 if(before.triangles!==after.triangles||before.calls!==after.calls||large>100||gl.isContextLost()||gl.getError()!==gl.NO_ERROR||errors.length)throw Error('render mismatch '+JSON.stringify({before:before.triangles,after:after.triangles,large,errors}));
 if(!blocks.index||!model.getAttribute('color').normalized)throw Error('attributes lost');
 renderer.info.autoReset=false;renderer.info.reset();renderer.render(scene,camera);renderer.render(scene,camera);
 if(renderer.info.render.calls!==2*after.calls||renderer.info.render.triangles!==2*after.triangles)throw Error('whole-frame counters did not accumulate multiple passes');
 // Drive the real comparison panel with a controlled clock/report. The
 // artificial frame intervals below test the UI, not GPU performance.
 let clock=0,tick,resets=0;const realInterval=window.setInterval,nowDescriptor=Object.getOwnPropertyDescriptor(performance,'now');
 Object.defineProperty(performance,'now',{configurable:true,value:()=>clock});window.setInterval=fn=>{tick=fn;return 0;};
 try{
  const fixture=enabled=>({fps:enabled?55:50,graphics:{fps:60},comparison:{ready:true,viewport:[480,320],map:'test',route:'fixture',camera:'first person'},meshoptimizer:enabled?stats:{enabled:false,optimized:0,pending:0,failed:0,workerMs:0,mainMs:0,beforeBytes:0,afterBytes:0},frameCpu:{samples:1000,meanMs:5},frameInterval:{samples:999,meanMs:enabled?18:20,p95Ms:25},gpu:{supported:false,samples:0},render:{frameCalls:3,frameTriangles:4016}});
  for(const enabled of [false,true]){
   history.replaceState(null,'','?meshopt='+(enabled?'1':'0'));
   installMeshoptPanel(()=>fixture(enabled),()=>resets++);
   const panel=document.querySelector('#meshopt-comparison'),measure=[...panel.querySelectorAll('button')].find(b=>b.textContent==='Measure 30s');
   if(!measure||measure.disabled)throw Error('comparison measure button unavailable');measure.click();clock+=30000;tick();
   const saved=JSON.parse(sessionStorage.getItem(COMPARISON_KEY));if(!saved[enabled?'on':'off'])throw Error('comparison capture not retained');
   if(enabled&&(!saved.off||!panel.textContent.includes('+11.1%')||!panel.textContent.includes('42.1%')))throw Error('comparison table failed '+panel.textContent);
   panel.remove();
  }
  if(resets!==2)throw Error('capture did not reset profiling');
 }finally{window.setInterval=realInterval;if(nowDescriptor)Object.defineProperty(performance,'now',nowDescriptor);else delete performance.now;}
 out.textContent='PASS '+JSON.stringify({triangles:before.triangles,drawCalls:before.calls,geometryBeforeBytes:stats.beforeBytes,geometryAfterBytes:stats.afterBytes,verticesBefore:stats.beforeVertices,verticesAfter:stats.afterVertices,changedPixels:changed,largeDifferences:large,workerMs:stats.workerMs,comparisonPanel:'two 30-second captures, retained across mode selection, deltas verified'});experiment.stop();renderer.dispose();
}catch(error){out.textContent='FAIL '+error.stack;}
await fetch('/__meshopt_result',{method:'POST',body:out.textContent});
</script>`;
let resolveResult;const resultReady=new Promise(r=>resolveResult=r);
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/__meshopt_test'){res.setHeader('content-type','text/html');res.end(html);return;}
 if(path==='/__meshopt_result'&&req.method==='POST'){let result='';for await(const chunk of req)result+=chunk.toString();res.end('OK');resolveResult(result);return;}
 const f=resolve(root,'.'+decodeURIComponent(path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}
 res.setHeader('content-type',extname(f)==='.js'?'text/javascript':'application/octet-stream');res.end(await readFile(f));
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const profile=await mkdtemp(join(tmpdir(),'wowbike-meshopt-smoke-'));
const executable=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const args=['--headless=new','--no-first-run','--disable-extensions','--disable-background-networking','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--no-sandbox','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/__meshopt_test'];
const child=spawn(executable,args,{windowsHide:true});let stderr='';child.stderr.on('data',d=>stderr+=d);
const timeout=setTimeout(()=>resolveResult('FAIL browser fixture timeout '+stderr.slice(-1300)),45000);
child.on('error',error=>resolveResult('FAIL '+error.message));child.on('close',code=>resolveResult('FAIL Chrome exited '+code+' '+stderr.slice(-1300)));
const result=await resultReady;clearTimeout(timeout);child.kill();server.closeAllConnections();server.close();console.log(result);if(!result.startsWith('PASS'))process.exitCode=1;
