// Actual Chrome WebGL2 pixel regression, no online scenery or data required.
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,dirname,join,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const base=resolve(dirname(fileURLToPath(import.meta.url)),'../public');
const chrome=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const html=`<!doctype html><meta charset=utf-8><body>RUNNING<script type="module">
import * as T from '/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {Atmosphere} from '/atmosphere.js';
try{
 const renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});renderer.setSize(240,160);renderer.toneMapping=T.NoToneMapping;
 const gl=renderer.getContext();let shaderError='';renderer.debug.onShaderError=(gl,p,v,f)=>shaderError=gl.getProgramInfoLog(p)+' '+gl.getShaderInfoLog(v)+' '+gl.getShaderInfoLog(f);
 const scene=new T.Scene();scene.background=new T.Color(0x051019);
 const geo=new T.PlaneGeometry(.12,12),mat=new T.MeshBasicMaterial({color:0xffffff});
 for(let k=-30;k<=30;k++){const mesh=new T.Mesh(geo,mat);mesh.position.set(k*.4,0,-6);scene.add(mesh);}
 const camera=new T.PerspectiveCamera(60,1.5,.1,1000);
 const atmo=new Atmosphere(renderer);
 const settings={filmGrain:0,bloom:false,canopyShafts:false,antiAliasing:0,motionBlur:true,motionBlurIntensity:50};
 const protectedRoots=[];
 const frame=(now)=>atmo.render(camera,null,settings,()=>renderer.render(scene,camera),null,null,{now,cutKey:'test',protectedRoots});
 const read=()=>{const p=new Uint8Array(240*160*4);gl.readPixels(0,0,240,160,gl.RGBA,gl.UNSIGNED_BYTE,p);return p;};
 const diff=(a,b)=>{let sum=0;for(let i=0;i<a.length;i+=4)sum+=Math.abs(a[i]-b[i]);return sum/(a.length/4);};
 function run(intensity,aa=0,bloom=false){
  settings.motionBlurIntensity=intensity;settings.antiAliasing=aa;settings.bloom=bloom;atmo.motionBlur.reset();camera.position.x=0;for(const root of protectedRoots)root.position.x=0;frame(0);
  camera.position.x=.8;for(const root of protectedRoots)root.position.x=.8;frame(1000/30);return read();
 }
 const off=run(0),medium=run(50),strong=run(100),mediumDiff=diff(off,medium),strongDiff=diff(off,strong);
 if(mediumDiff<4||strongDiff<=mediumDiff+2)throw Error('Blur not increasing: '+mediumDiff+' '+strongDiff);
 frame(2000/30);const stationary=read();if(diff(off,stationary)>2)throw Error('Stationary frame still blurred: '+diff(off,stationary));
 settings.motionBlur=false;frame(100);if(diff(off,read())>2)throw Error('Disabled frame still blurred');
 settings.motionBlur=true;
 // Check the production multisampled HDR/bloom composite path as well.
 const msaaSamples=Math.min(2,renderer.capabilities.maxSamples);const msaaOff=run(0,msaaSamples,true),msaaOn=run(100,msaaSamples,true);
 if(diff(msaaOff,msaaOn)<3)throw Error('MSAA/bloom blur absent: '+diff(msaaOff,msaaOn));
 // A wheel-like red body, nested computer, and actually skinned rider all
 // follow the camera. The landscape still blurs, but their pixels never do.
 const rig=new T.Group();scene.add(rig);protectedRoots.push(rig);
 const red=new T.MeshBasicMaterial({color:0xff0000}),green=new T.MeshBasicMaterial({color:0x00ff00});
 const wheel=new T.Mesh(new T.PlaneGeometry(.6,.65),red);wheel.position.set(-.35,-.2,-2);rig.add(wheel);
 const nested=new T.Group();rig.add(nested);const computer=new T.Mesh(new T.PlaneGeometry(.24,.22),green);computer.position.set(.35,-.2,-2);nested.add(computer);
 const skinGeo=new T.PlaneGeometry(.55,.55);const count=skinGeo.attributes.position.count;
 skinGeo.setAttribute('skinIndex',new T.Uint16BufferAttribute(new Uint16Array(count*4),4));
 const weights=new Float32Array(count*4);for(let i=0;i<count;i++)weights[i*4]=1;skinGeo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
 const rider=new T.SkinnedMesh(skinGeo,red),bone=new T.Bone();rider.add(bone);rider.bind(new T.Skeleton([bone]));rider.position.set(0,.35,-2);rig.add(rider);bone.position.x=.07;
 // A foreground blue object crosses the protected red surface. It is not part
 // of the player and must never be treated as a protected pixel.
 const occluder=new T.Mesh(new T.PlaneGeometry(.08,.50),new T.MeshBasicMaterial({color:0x0000ff}));occluder.position.set(.8-.27,-.13,-1.7);scene.add(occluder);
 function protectionTest(aa){
   const clear=run(0,aa),blurred=run(100,aa);let sharp=0,changed=0,bleed=0,background=0,blue=0,blueMasked=0;
   const debugMaterial=new T.ShaderMaterial({uniforms:{mask:{value:atmo.motionExclusion.target.texture}},vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'uniform sampler2D mask;varying vec2 vUv;void main(){gl_FragColor=vec4(vec3(texture2D(mask,vUv).r),1.);}',depthTest:false,depthWrite:false});
   const debugScene=new T.Scene(),debugGeo=new T.PlaneGeometry(2,2);debugScene.add(new T.Mesh(debugGeo,debugMaterial));renderer.render(debugScene,new T.OrthographicCamera());const mask=read();debugMaterial.dispose();debugGeo.dispose();
   for(let i=0;i<clear.length;i+=4){
     const r=clear[i],g=clear[i+1],b=clear[i+2];const local=(r>210&&g<30&&b<30)||(g>210&&r<30&&b<30);
     if(local){sharp++;if(Math.abs(r-blurred[i])+Math.abs(g-blurred[i+1])+Math.abs(b-blurred[i+2])>8)changed++;}
     if(Math.max(r,g,b)-Math.min(r,g,b)<15){background++;if(blurred[i]>blurred[i+1]+35&&blurred[i]>blurred[i+2]+35)bleed++;}
     if(b>210&&r<30&&g<30){blue++;if(mask[i]>30)blueMasked++;}
   }
   if(sharp<500||changed>sharp*.018||bleed>background*.015||blue<20||blueMasked>blue*.12||diff(clear,blurred)<4)throw Error('Protected rig or occlusion failed: '+JSON.stringify({aa,sharp,changed,bleed,background,blue,blueMasked,diff:diff(clear,blurred)}));
   return sharp-changed;
 }
 const protectedNoAA=protectionTest(0),protectedMSAA=protectionTest(msaaSamples);
 if(shaderError||gl.getError())throw Error(shaderError||'GL error');
 document.body.textContent='PASS WebGL: motion blur pixel differences medium='+mediumDiff.toFixed(2)+', strong='+strongDiff.toFixed(2)+', MSAA+bloom='+diff(msaaOff,msaaOn).toFixed(2)+'; stationary and disabled remain sharp; local rig protected pixels '+protectedNoAA+'/'+protectedMSAA+'.';
}catch(e){document.body.textContent='FAIL '+e.stack;}
</script>`;
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/'){res.setHeader('Content-Type','text/html');res.end(html);return;}
 const file=resolve(base,'.'+decodeURIComponent(path));if(!file.startsWith(base+sep))throw Error('Invalid path');
 res.setHeader('Content-Type','text/javascript');res.end(await readFile(file));
}catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const profile=await mkdtemp(join(tmpdir(),'wowbike-motion-chrome-'));
try{
 const result=await new Promise((ok,bad)=>{
  const cp=spawn(chrome,['--headless=new','--disable-extensions','--no-first-run','--disable-background-networking','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--no-sandbox','--user-data-dir='+profile,'--dump-dom','--virtual-time-budget=5000','http://127.0.0.1:'+server.address().port+'/'],{windowsHide:true});
  let out='',err='';cp.stdout.on('data',d=>out+=d);cp.stderr.on('data',d=>err+=d);const timer=setTimeout(()=>{cp.kill();bad(Error('Chrome test timeout'));},25000);
  cp.on('error',e=>{clearTimeout(timer);bad(e)});cp.on('exit',(code,signal)=>{clearTimeout(timer);code===0?ok(out):bad(Error('Chrome exited '+code+' '+signal+' '+err));});
 });
 const verdict=result.match(/<body>(PASS WebGL:[^<]+)/)?.[1];if(!verdict)throw Error(result.slice(0,2000));console.log(verdict);
}finally{server.close();if(resolve(profile).startsWith(resolve(tmpdir())+sep+'wowbike-motion-chrome-'))await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(()=>{});}

