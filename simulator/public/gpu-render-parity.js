import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {G,gpuEnabled,makeGPURenderer} from './gpu-runtime.js';
import {terrainMaterial} from './dolomites-textures.js?v=ground-height2';
import {createGroundMaterial} from './ground-material.js';
import {Cover as C} from './earth-cover.js?v=naturalblend1';
import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import {setSatelliteBlend} from './vista-uniforms.js?v=imageryblend1';
const el=document.querySelector('#result'),canvas=document.querySelector('#view');
try{
 const renderer=gpuEnabled?await makeGPURenderer(canvas):new T.WebGLRenderer({canvas});
 renderer.setSize(innerWidth,innerHeight);renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
 const scene=new T.Scene();scene.background=new T.Color('#293b48');scene.add(new T.HemisphereLight('#e3e4ce','#74513a',2.1));const sun=new T.DirectionalLight('#ffe1af',2.6);sun.position.set(-200,300,120);scene.add(sun);
 const aspect=innerWidth/innerHeight,w=Math.max(2.4,aspect*1.35),camera=new T.OrthographicCamera(-w*266,w*266,w*266/aspect,-w*266/aspect,.1,3000);camera.position.set(0,1200,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);
 const size=32,depth=37,pixels=new Uint8Array(size*size*4*depth),palette={0:[105,154,70],1:[154,188,95],2:[48,94,52],3:[154,111,75],4:[153,151,143],5:[91,92,94],6:[222,193,142],7:[133,88,60],8:[161,151,87],16:[95,95,96],28:[185,188,182],35:[130,115,89]};
 for(let k=0;k<depth;k++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=4*(k*size*size+y*size+x),rgb=palette[k]??[130,130,130],delta=((x*7+y*13)%11)-5;pixels.set([...rgb.map(v=>v+delta),255],i);}
 const terrain=new T.DataArrayTexture(pixels,size,size,depth);terrain.colorSpace=T.SRGBColorSpace;terrain.wrapS=terrain.wrapT=T.RepeatWrapping;terrain.magFilter=T.NearestFilter;terrain.minFilter=T.LinearMipmapLinearFilter;terrain.generateMipmaps=true;terrain.needsUpdate=true;
 const pbr=new T.DataArrayTexture(new Uint8Array(size*size*4*33).map((_,i)=>[128,128,255,190][i%4]),size,size,33);pbr.wrapS=pbr.wrapT=T.RepeatWrapping;pbr.magFilter=T.LinearFilter;pbr.minFilter=T.LinearMipmapLinearFilter;pbr.generateMipmaps=true;pbr.needsUpdate=true;
 const data=(w,h,bytes,format=T.RGBAFormat,linear=false)=>{const tex=new T.DataTexture(bytes,w,h,format);tex.magFilter=tex.minFilter=linear?T.LinearFilter:T.NearestFilter;tex.needsUpdate=true;return tex;};
 const asphalt=data(1,1,new Uint8Array([95,95,96,255])),textures={terrain,asphalt,pbr,local:true,island:false};setSatelliteBlend(textures,0,0);assetFadeClock.value=10;
 const keys=[],mats=[];for(let i=0;i<2;i++){
  const land=new Uint8Array(258*258*2),road=new Uint8Array(516*516*4),ids=new Uint8Array(516*516);
  for(let y=0;y<258;y++)for(let x=0;x<258;x++){const p=(y*258+x)*2;land[p]=i===0?(x<125?C.wood:C.grass):(y<138?C.farm:C.sand);land[p+1]=i===1&&y>=138?60:0;}
  for(let y=0;y<516;y++)for(let x=0;x<516;x++)if(i===0?y>220&&y<244:x>280&&x<304){const p=y*516+x;road.set([70,70,70,255],p*4);ids[p]=i===0?17:29;}
  const mapped=data(258,258,land,T.RGFormat),roads=data(516,516,road,T.RGBAFormat,true),rm=data(516,516,ids,T.RedFormat),cover=data(66,66,new Uint8Array(66*66*4),T.RGBAFormat,true);
  const geo=new T.BufferGeometry();const x0=(i-1)*533.333,x1=x0+533.333;geo.setAttribute('position',new T.Float32BufferAttribute([x0,0,-266,x1,0,-266,x0,0,266,x1,0,266],3));geo.setAttribute('terrainUV',new T.Float32BufferAttribute([1,1,0,1,1,0,0,0],2));geo.setAttribute('color',new T.Float32BufferAttribute(Array(12).fill(.35),3));geo.setIndex([0,2,1,1,2,3]);geo.computeVertexNormals();
  const mat=terrainMaterial(createGroundMaterial(),textures,roads,cover,x1,266,null,mapped,null,rm,{east:x1,north:266,latitude:46,longitude:10}).material;keys.push(mat.customProgramCacheKey());mats.push(mat);scene.add(new T.Mesh(geo,mat));
 }
 const errors=[];if(gpuEnabled)renderer.backend.device.addEventListener('uncapturederror',e=>errors.push(e.error.message));
 renderer.render(scene,camera);
 if(gpuEnabled)await renderer.backend.device.queue.onSubmittedWorkDone();
 const unique=keys[0]!==keys[1];el.textContent=`${gpuEnabled?'Native WebGPU':'Original GLSL (WebGL control)'}\n${gpuEnabled?(unique?'PASS: independent node graph/cache keys':'FAIL: shared node cache keys'):'Shared GLSL program, independent uniforms (expected)'}\nLeft: forest/grass, horizontal asphalt. Right: field/sand, vertical slabs.\nBoth geographic patterns must differ.\n${gpuEnabled?errors.length+' validation errors'+(errors.length?'\n'+errors[0].slice(0,2000):''):''}`;
 // Do not run a perpetual render loop for a stationary regression fixture.
 const a=document.createElement('a');a.href=gpuEnabled?'?renderer=webgl':'?renderer=webgpu';a.textContent='Switch renderer';el.append(document.createElement('br'),a);renderer.render(scene,camera);
}catch(error){el.textContent='FAIL: '+error.stack;console.error(error);}
