import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const base=fileURLToPath(new URL('../public/',import.meta.url)),chrome=process.env.CHROME_PATH??'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const html=`<!doctype html><meta charset="utf-8"><body>pending<script type="module">
import * as T from '/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {Cover as C} from '/earth-cover.js?v=alpine-realism1';
import {buildAgriculture} from '/osm-agriculture.js';
import {assetFadeClock} from '/asset-fade.js?v=0.1.0-alpha.3-outland';
try{
 const scene=new T.Scene(),group=new T.Group();
 scene.background=new T.Color(0x73684c);scene.add(group,new T.AmbientLight(0xffffff,3));
 const grid={east:0,north:0,cover:new Uint8Array(256**2).fill(C.meadow),
 fields:[{bounds:[-85,-85,-5,-5],code:C.farm,osmId:'way/123',rings:[[[-85,-85],[-5,-85],[-5,-5],[-85,-5]]],t:{crop:'wheat'}}]};
 for(let j=3;j<44;j++)for(let i=3;i<44;i++)grid.cover[j*256+i]=C.farm;
 for(const _ of buildAgriculture(group,grid,()=>0)){}
 assetFadeClock.value=5;
 const renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});renderer.setSize(400,300);
 let shaderError='';renderer.debug.onShaderError=(gl,program,vs,fs)=>{shaderError=gl.getProgramInfoLog(program)+' '+gl.getShaderInfoLog(vs)+' '+gl.getShaderInfoLog(fs);};
 const camera=new T.PerspectiveCamera(60,4/3,.1,150);camera.position.set(-45,9,3);camera.lookAt(-45,.5,-35);
 renderer.render(scene,camera);
 const gl=renderer.getContext(),pixels=new Uint8Array(400*300*4);gl.readPixels(0,0,400,300,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
 const colors=new Set();for(let i=0;i<pixels.length;i+=4)colors.add(pixels[i]*65536+pixels[i+1]*256+pixels[i+2]);
 if(shaderError||colors.size<2||!renderer.info.render.triangles||gl.getError())throw Error(shaderError||'No crop rendering');
 document.body.textContent='PASS WebGL: '+renderer.info.render.calls+' draw calls, '+renderer.info.render.triangles+' triangles, '+colors.size+' colors';
}catch(e){document.body.textContent='FAIL '+e.stack;}
</script>`;
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/'){res.setHeader('Content-Type','text/html');res.end(html);return;}
  const file=resolve(base,'.'+decodeURIComponent(path));
  if(!file.startsWith(resolve(base)+sep))throw Error('Invalid path');
  res.setHeader('Content-Type',extname(file)==='.js'?'text/javascript':extname(file)==='.png'?'image/png':'application/octet-stream');res.end(await readFile(file));
 }catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const profile=await mkdtemp(join(tmpdir(),'wowbike-crop-chrome-'));
try{
 const result=await new Promise((ok,bad)=>{
  const cp=spawn(chrome,['--headless=new','--disable-extensions','--no-first-run','--disable-background-networking','--enable-unsafe-swiftshader','--use-angle=swiftshader','--user-data-dir='+profile,'--dump-dom','--virtual-time-budget=5000','http://127.0.0.1:'+server.address().port+'/'],{windowsHide:true});
  let out='',err='';cp.stdout.on('data',d=>out+=d);cp.stderr.on('data',d=>err+=d);const timer=setTimeout(()=>{cp.kill();bad(Error('Chrome test timeout'));},25000);
  cp.on('error',e=>{clearTimeout(timer);bad(e)});cp.on('exit',(code,signal)=>{clearTimeout(timer);code===0?ok(out):bad(Error('Headless browser exited '+String(code)+' '+String(signal??'')+' '+err));});
 });
 const verdict=result.match(/<body>(PASS WebGL:[^<]+)/)?.[1];
 if(!verdict)throw Error(result.slice(0,1800));console.log(verdict);
}finally{server.close();if(resolve(profile).startsWith(resolve(tmpdir())+sep+'wowbike-crop-chrome-'))await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(()=>{});}
