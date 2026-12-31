import {createServer} from 'node:http';
import {readFile,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,dirname,join,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../public');
const html=`<!doctype html><meta charset=utf-8><pre id=result>RUNNING</pre><script type=module>
import * as T from '/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {getArchitectureLibrary,architectureEnabled,PANEL_UVS} from '/architecture.js';
import {batch} from '/vigo.js?v=facade-details1';
import {detailedBuildings} from '/osm-buildings.js';
import {assetFadeClock} from '/asset-fade.js?v=0.1.0-alpha.3-outland';
const out=document.querySelector('#result');
try{
 const errors=[],renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setSize(520,360);
 renderer.debug.onShaderError=(gl,p,v,f)=>errors.push([gl.getProgramInfoLog(p),gl.getShaderInfoLog(v),gl.getShaderInfoLog(f)].join(' '));
 document.body.append(renderer.domElement);
 const scene=new T.Scene();scene.background=new T.Color('#b5c5ce');scene.add(new T.HemisphereLight('#fff4e3','#69746d',2.1));
 const sun=new T.DirectionalLight('#fff1d2',2.0);sun.position.set(-20,40,30);scene.add(sun);
 const camera=new T.PerspectiveCamera(45,520/360,.1,1000);camera.position.set(26,19,43);camera.lookAt(0,4,0);
 const library=await getArchitectureLibrary();if(!library)throw Error('No atlas library');
 const rect=(x,z,w,d)=>[[x,z],[x+w,z],[x+w,z+d],[x,z+d]];
 const houses=[{id:151,p:rect(-14,-4,12,9),h:8,levels:2,kind:'house',explicitHeight:true},
   {id:152,p:rect(1,-5,13,11),h:13.6,levels:4,kind:'apartments',explicitHeight:true}];
 const samples=[];
 for(const [name,latitude,longitude,elevation,relief] of [['Denmark',55.7,12.5,30,7],['Alpine',46.5,11.5,1400,150],['Desert',25.2,55.3,25,8],['Tropical',13.8,100.5,40,8]]){
  const grid={latitude,longitude,buildingEnvironment:{latitude,longitude,elevation,relief}};
  let comparisons=[];
  for(const advanced of [false,true]){
   const group=new T.Group();scene.add(group);const started=performance.now();
   detailedBuildings(group,houses,()=>0,[],false,{...grid,buildingReconstruction:advanced},library);
   const generation=performance.now()-started;await library.ready();
   assetFadeClock.value+=10;renderer.render(scene,camera);
   const gl=renderer.getContext(),pixels=new Uint8Array(520*360*4);gl.readPixels(0,0,520,360,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
   let count=0;for(let i=0;i<pixels.length;i+=4)if(Math.abs(pixels[i]-pixels[0])+Math.abs(pixels[i+1]-pixels[1])+Math.abs(pixels[i+2]-pixels[2])>30)count++;
   if(count<1500||renderer.info.render.calls!==group.children.length||group.children.length>2||(!advanced&&group.children.length!==1))throw Error(name+' missing geometry or draw batching: '+count+'/'+renderer.info.render.calls);
   comparisons.push({tri:renderer.info.render.triangles,generation,pixels,draws:group.children.length,types:group.children[0].userData.buildingArchetypes});
   for(const mesh of group.children){mesh.geometry.dispose();mesh.material.dispose();}scene.remove(group);
  }
  let changed=0;for(let i=0;i<comparisons[0].pixels.length;i+=4)if(Math.abs(comparisons[0].pixels[i]-comparisons[1].pixels[i])+Math.abs(comparisons[0].pixels[i+1]-comparisons[1].pixels[i+1])+Math.abs(comparisons[0].pixels[i+2]-comparisons[1].pixels[i+2])>35)changed++;
  if(changed<150)throw Error(name+' reconstruction did not visibly change');
  samples.push(name+': '+comparisons.map(x=>x.tri).join(' → ')+' triangles, '+comparisons.map(x=>x.draws).join('/')+' draws, '+changed+' changed pixels, '+JSON.stringify(comparisons[1].types));
 }
 const italian=new T.Group();scene.add(italian);
 const italyHouses=Array.from({length:20},(_,i)=>({id:100+i,p:rect((i%4)*19-37,Math.floor(i/4)*16-24,16,13),h:9,levels:3,kind:'house'}));
 detailedBuildings(italian,italyHouses,()=>0,[],false,{latitude:39.921334,longitude:15.763695},library);
 await library.ready();assetFadeClock.value+=10;renderer.render(scene,camera);
 const cutout=italian.children.find(m=>m.userData.facadeCutouts);
 const counts=italian.children[0].userData.facadeDetails;
 if(!cutout||cutout.castShadow||!counts.laundry||!counts.ivy||!counts.flowers||renderer.info.render.calls!==2)throw Error('Missing Italian detail batch '+JSON.stringify(counts));
 for(const m of italian.children){m.geometry.dispose();m.material.dispose();}scene.remove(italian);
 // Isolated cutout, verify real alpha coverage and invisible disabled state.
 const decorative=new T.Group();scene.add(decorative);const q=batch(decorative,'alpha test',true,library);
 q.quad([-2,0,0],[2,0,0],[2,0,4],[-2,0,4],'#ffffff',library.byId.get('proc-petunia-red'),PANEL_UVS);
 q.finish();await library.ready();assetFadeClock.value+=10;
 camera.position.set(0,2,8);camera.lookAt(0,2,0);
 const read=()=>{renderer.render(scene,camera);const gl=renderer.getContext(),pixels=new Uint8Array(520*360*4);gl.readPixels(0,0,520,360,gl.RGBA,gl.UNSIGNED_BYTE,pixels);let fg=0;for(let i=0;i<pixels.length;i+=4)if(Math.abs(pixels[i]-pixels[0])+Math.abs(pixels[i+1]-pixels[1])+Math.abs(pixels[i+2]-pixels[2])>30)fg++;return fg;};
 const colored=read();architectureEnabled.value=0;const disabled=read();architectureEnabled.value=1;
 if(colored<1000||colored>30000||disabled!==0)throw Error('Cutout alpha coverage incorrect: '+colored+'/'+disabled);
 samples.push('Italian details '+JSON.stringify(counts)+', two draws; alpha coverage '+colored+'px, disabled '+disabled+'px');
 scene.remove(decorative);
 // Two surfaces use the exact same source texture and lighting. The actual
 // rendered pixel must retain the per-building gold versus cream tint.
 const tinted=new T.Group();scene.add(tinted);const tint=batch(tinted,'facade tint test',true,library);
 const entry=library.byId.get('t1049');if(!entry)throw Error('Missing fixture brick texture');
 tint.quad([-4,0,0],[0,0,0],[0,0,4],[-4,0,4],'#d3a94c',entry,PANEL_UVS);
 tint.quad([0,0,0],[4,0,0],[4,0,4],[0,0,4],'#f0e9dd',entry,PANEL_UVS);
 tint.finish();await library.ready();assetFadeClock.value+=10;
 const orthographic=new T.OrthographicCamera(-4,4,2.77,-2.77,.1,100);orthographic.position.set(0,2,8);orthographic.lookAt(0,2,0);
 renderer.render(scene,orthographic);
 const gl=renderer.getContext(),averages=[];
 for(const x of [65,325]){
  const pixels=new Uint8Array(130*100*4);gl.readPixels(x,130,130,100,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  const mean=[0,0,0];for(let i=0;i<pixels.length;i+=4)for(let k=0;k<3;k++)mean[k]+=pixels[i+k]/(pixels.length/4);
  averages.push(mean.map(Math.round));
 }
 if(averages[1][2]-averages[0][2]<40)throw Error('Facade tint lost in texture shader: '+JSON.stringify(averages));
 samples.push('same atlas, different facade tints '+JSON.stringify(averages));

 if(errors.length)throw Error(errors.join(' '));
 out.textContent='PASS '+samples.join(' | ');
}catch(e){out.textContent='FAIL '+e.stack;}
</script>`;
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/__architecture_test'){res.setHeader('content-type','text/html');res.end(html);return;}
 const f=resolve(root,'.'+decodeURIComponent(path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}
 const mime={'.js':'text/javascript','.png':'image/png','.webp':'image/webp','.json':'application/json','.html':'text/html','.css':'text/css'};res.setHeader('content-type',mime[extname(f)]??'application/octet-stream');res.end(await readFile(f));
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
if(process.argv.includes('--serve')){console.log('Open http://127.0.0.1:'+server.address().port+'/architecture-preview.html');await new Promise(()=>{});}
const profile=await mkdtemp(join(tmpdir(),'wowbike-architecture-smoke-'));
const executable=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const args=['--headless=new','--no-first-run','--disable-extensions','--disable-background-networking','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--no-sandbox','--user-data-dir='+profile,'--virtual-time-budget=12000','--dump-dom','http://127.0.0.1:'+server.address().port+'/__architecture_test'];
const child=spawn(executable,args,{windowsHide:true});let stdout='',stderr='';child.stdout.on('data',d=>stdout+=d);child.stderr.on('data',d=>stderr+=d);
const timeout=setTimeout(()=>child.kill(),50000);let code;try{code=await new Promise((ok,fail)=>{child.on('close',ok);child.on('error',fail);});}finally{clearTimeout(timeout);server.close();}
const result=stdout.match(/<pre id="result">([^]*?)<\/pre>/)?.[1];console.log(result??('Chrome exit '+code+' without fixture result. '+stderr.slice(-1300)));if(!result?.startsWith('PASS'))process.exitCode=1;
