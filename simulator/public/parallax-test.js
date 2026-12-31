import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {localGround,repeatMetres,packRoadMaterial} from './local-ground.js';
import {beachTextureLayers} from './beach-detail.js';
import {loadGroundPbr,loadGroundParallax,groundPbrGLSL} from './parallax-lab-pbr.js?v=1';
import {groundPbrUniforms,groundPbrTextureUniform} from './parallax-lab-controls.js?v=1';
import {asphaltTintGLSL} from './asphalt-finish.js?v=ground-height2';
import {terrainMaterial,coverageTexture} from './dolomites-textures.js';

const $=id=>document.getElementById(id);
let renderer,gl,scene,camera,plane,isolated,full,textureSet,expanded=null,roadMat;
let lost=false,busy=false,active=false,orbit=false,lossCount=0,shaderErrors=0,azimuth=0;
let last=0,frames=0,lastStats=performance.now();
const ids={value:23},repeat={value:repeatMetres[23]};
const log=message=>{$('log').textContent+=new Date().toLocaleTimeString()+'  '+message+'\n';$('log').scrollTop=$('log').scrollHeight;console.info('[parallax-test]',message);};
function status(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
function controls(){
 const ready=!!plane&&!busy&&!lost;
 for(const id of ['pipeline','material','motion'])$(id).disabled=!ready;
 $('upload').disabled=!ready||!!expanded||$('pipeline').value==='terrain';
 $('enable').disabled=!ready||!expanded||$('pipeline').value==='terrain';
 $('reset').disabled=!ready||!expanded;
 $('strength').disabled=!ready||!active;
 $('enable').textContent=active?'2 · Disable parallax shader':'2 · Enable parallax shader';
 $('legend').textContent=($('pipeline').value==='terrain'?'Live terrain (normal maps only)':'Isolated road shader')+' · '+$('material').selectedOptions[0].textContent+' · '+(active?'Parallax ON':'Normal maps only');
}
function cameraView(){
 const dist=Number($('distance').value)/.9144,a=Number($('angle').value)*Math.PI/180;
 camera.position.set(Math.sin(azimuth)*dist*Math.cos(a),dist*Math.sin(a),Math.cos(azimuth)*dist*Math.cos(a));
 camera.lookAt(0,0,0);
}
function changeVariant(on){
 active=on;textureSet.parallaxPbr=on?expanded:null;
 groundPbrUniforms(textureSet).uPbrParallaxStrength.value=on?Number($('strength').value)/100:0;
 isolated.needsUpdate=true;full.needsUpdate=true;controls();
}
function measure(label,compile=false){
 if(lost||gl.isContextLost())throw Error('WebGL context lost');
 const n=shaderErrors,t=performance.now();
 if(compile)renderer.compile(scene,camera);
 renderer.render(scene,camera);gl.finish();
 if(lost||gl.isContextLost())throw Error('WebGL context lost during '+label);
 if(shaderErrors!==n)throw Error('Shader compilation/link failed');
 const e=gl.getError();if(e!==gl.NO_ERROR)throw Error('WebGL error 0x'+e.toString(16));
 log(label+' succeeded ('+(performance.now()-t).toFixed(0)+' ms; '+renderer.info.render.calls+' draw call)');
}
const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
async function stage(message,task){
 if(busy||lost)return;busy=true;controls();status(message);
 try{await nextFrame();await nextFrame();await task();}
 catch(error){log('FAIL: '+error.message);status(error.message,true);}
 finally{busy=false;controls();}
}
function release(){
 if(!textureSet)return;
 changeVariant(false);
 groundPbrTextureUniform(textureSet).value=textureSet.pbr;
 expanded?.dispose();expanded=null;
 textureSet.pbr.needsUpdate=true;
}
function makeIsolated(base){
 const m=base.clone();
 m.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,groundPbrUniforms(textureSet),{uGroundPbr:groundPbrTextureUniform(textureSet),uTestLand:{value:textureSet.terrain},uTestId:ids,uTestRepeat:repeat});
  shader.vertexShader='varying vec2 vTestXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvTestXZ=position.xz*.9144;');
  shader.fragmentShader='#define DOLO_PBR\n'+(textureSet.parallaxPbr?'#define DOLO_PARALLAX\n':'')+asphaltTintGLSL+groundPbrGLSL+'\nuniform highp sampler2DArray uTestLand; uniform int uTestId; uniform float uTestRepeat; varying vec2 vTestXZ;\n'+shader.fragmentShader
   .replace('#include <color_fragment>',`#include <color_fragment>
    vec2 dx=dFdx(vTestXZ),dy=dFdy(vTestXZ);
    float period=uTestRepeat;int id=uTestId;vec4 roadInfo;vec3 roadColour;
    #ifdef DOLO_PARALLAX
     float w=parallaxWeight(length(vViewPosition)*.9144);
     if(w>.001&&parallaxDepth(id)>0.){
      vec3 worldView=transpose(mat3(viewMatrix))*normalize(vViewPosition);
      roadColour=parallaxRoadSurface(uTestLand,vTestXZ,dx,dy,period,id,parallaxRay(worldView,vec3(0.,1.,0.)),w,roadInfo);
     }else
    #endif
    {
     roadColour=id>=17&&id<=20?gravelAlbedo(uTestLand,vTestXZ,dx,dy,period,float(id)):textureGrad(uTestLand,vec3(vTestXZ/period,float(id)),dx/period,dy/period).rgb;
     roadInfo=id>=17&&id<=20?gravelPbr(vTestXZ,dx,dy,period,float(id)):pbrXZ(vTestXZ/period,dx/period,dy/period,float(id),1.);
    }
    if(id>=17&&id<=20)roadColour=gravelColour(roadColour,vec4(0.),0.,float(id));
    diffuseColor.rgb*=roadColour;
   `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    normal=applyGroundPbr(normal,roadInfo.xyz,1.);
    roughnessFactor=clamp(roadInfo.w*uPbrRoughness,.15,1.);
   `);
 };
 m.customProgramCacheKey=()=> 'parallax-test-road-'+Number(!!textureSet.parallaxPbr);
 return m;
}
function makeTerrain(base){
 const pixels=new Uint8Array(512*512*4);for(let i=0;i<pixels.length;i+=4)pixels.set([86,49,57,255],i);
 const roads=coverageTexture(pixels,512);
 const photo=coverageTexture(new Uint8Array(66*66*4),66);
 const cover=new T.DataTexture(new Uint8Array(64*64*2),64,64,T.RGFormat);cover.needsUpdate=true;
 roadMat=new T.DataTexture(new Uint8Array(512*512).fill(packRoadMaterial(ids.value)),512,512,T.RedFormat);roadMat.needsUpdate=true;
 const lanes=new T.DataTexture(new Uint8Array(514*514*4),514,514);lanes.needsUpdate=true;
 return terrainMaterial(base,textureSet,roads,photo,243.84/.9144,243.84/.9144,lanes,cover,null,roadMat,{latitude:55.7,longitude:12.5}).material;
}
async function init(){
 renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
 renderer.setPixelRatio(1);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.NoToneMapping;
 const canvas=renderer.domElement;$('stage').prepend(canvas);gl=renderer.getContext();
 renderer.debug.onShaderError=(g,program,vertex,fragment)=>{
  shaderErrors++;log('SHADER ERROR: '+[g.getProgramInfoLog(program),g.getShaderInfoLog(vertex),g.getShaderInfoLog(fragment)].filter(Boolean).join(' | ').slice(0,2400));
 };
 canvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault();lost=true;lossCount++;$('losses').textContent=lossCount;
  log('WEBGL CONTEXT LOST; pipeline='+$('pipeline').value+', parallax='+active+', uploaded='+!!expanded);
  status('Graphics context lost. Reverting to baseline…',true);orbit=false;
  if(plane)release();controls();
 });
 canvas.addEventListener('webglcontextrestored',()=>{
  lost=false;log('WEBGL CONTEXT RESTORED; experimental shader remains off.');
  status('Context restored · baseline only');controls();
 });
 const ext=gl.getExtension('WEBGL_debug_renderer_info');
 log('WebGL 2 · '+(ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)));
 log('Max array layers: '+gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS));
 scene=new T.Scene();scene.background=new T.Color(0x9ca9aa);
 camera=new T.PerspectiveCamera(54,1,.05,110);
 scene.add(new T.AmbientLight(0xffffff,.55));
 const sun=new T.DirectionalLight(0xfff4df,2.1);sun.position.set(-11,7,5);scene.add(sun);
 const resize=()=>{const el=$('stage');renderer.setSize(el.clientWidth,canvas.clientHeight,false);camera.aspect=el.clientWidth/Math.max(1,canvas.clientHeight);camera.updateProjectionMatrix();};
 new ResizeObserver(resize).observe($('stage'));resize();cameraView();
 const t=performance.now(),[raw,pbr]=await Promise.all([localGround(),loadGroundPbr()]);
 const layers=beachTextureLayers(raw),bytes=new Uint8Array(256*256*4*layers.length);
 layers.forEach((v,i)=>bytes.set(v,i*256*256*4));
 const terrain=new T.DataArrayTexture(bytes,256,256,layers.length);
 const asphalt=new T.DataTexture(layers[16],256,256);
 for(const tex of [terrain,asphalt]){tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.magFilter=T.NearestFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;}
 textureSet={local:true,pbr,terrain,asphalt};log('Normal & albedo data decoded ('+Math.round(performance.now()-t)+' ms)');
 const base=new T.MeshStandardMaterial({color:0xffffff,roughness:.85});
 isolated=makeIsolated(base);full=makeTerrain(base);
 const geo=new T.PlaneGeometry(90,90);geo.rotateX(-Math.PI/2);
 const uv=Array.from(geo.attributes.position.array).filter((_,i)=>i%3!==1).map(v=>.5-v*.9144/487.68);
 geo.setAttribute('terrainUV',new T.Float32BufferAttribute(uv,2));
 plane=new T.Mesh(geo,isolated);scene.add(plane);
 measure('Baseline normal-map render',true);status('Baseline ready · no height maps loaded');controls();
 requestAnimationFrame(loop);
}
function loop(time){
 requestAnimationFrame(loop);
 if(lost||busy||!plane)return;
 if(orbit){azimuth+=(Math.min(time-last,50)||0)*.0004;cameraView();}last=time;
 renderer.render(scene,camera);frames++;
 if(time-lastStats>700){
  $('fps').textContent=Math.round(1000*frames/(time-lastStats));
  $('calls').textContent=renderer.info.render.calls;$('textures').textContent=renderer.info.memory.textures;
  frames=0;lastStats=time;
 }
}
$('upload').onclick=()=>stage('Uploading actual 35-layer ground array…',async()=>{
 const t=performance.now();expanded=await loadGroundParallax(textureSet.pbr);
 log('Height data decoded ('+Math.round(performance.now()-t)+' ms; '+(expanded.image.data.byteLength/1048576).toFixed(0)+' MiB base-level array)');
 textureSet.pbr.dispose();groundPbrTextureUniform(textureSet).value=expanded;
 const start=performance.now();renderer.initTexture(expanded);gl.finish();
 if(gl.isContextLost()||lost)throw Error('Context lost during texture upload');
 const error=gl.getError();if(error!==gl.NO_ERROR)throw Error('Height upload GL error 0x'+error.toString(16));
 log('Height array GPU upload succeeded ('+Math.round(performance.now()-start)+' ms)');
 measure('Normal shader with expanded array');status('Height maps uploaded · shader still off');
});
$('enable').onclick=()=>stage(active?'Switching to normal-map shader…':'Compiling parallax shader…',async()=>{
 const wanted=!active;changeVariant(wanted);
 try{measure(wanted?'Parallax shader first render':'Baseline shader restored',true);status(wanted?'Parallax active · WebGL healthy':'Height maps uploaded · shader off');}
 catch(error){if(!lost)changeVariant(false);throw error;}
});
$('reset').onclick=()=>stage('Releasing height maps…',async()=>{release();measure('Baseline restored',true);status('Baseline ready · height maps released');});
$('pipeline').onchange=()=>stage('Switching shader pipeline…',async()=>{
 if($('pipeline').value==='terrain'&&active)changeVariant(false);
 plane.material=$('pipeline').value==='terrain'?full:isolated;
 measure(($('pipeline').value==='terrain'?'Live terrain':'Isolated road')+' '+(active?'parallax':'baseline'),true);
 status(active?'Parallax active · WebGL healthy':expanded?'Height maps uploaded · shader off':'Baseline ready');
});
$('material').onchange=()=>stage('Changing material…',async()=>{
 ids.value=Number($('material').value);repeat.value=repeatMetres[ids.value];roadMat.image.data.fill(packRoadMaterial(ids.value));roadMat.needsUpdate=true;
 measure($('material').selectedOptions[0].textContent+' '+(active?'parallax':'baseline'));
 status(active?'Parallax active · WebGL healthy':expanded?'Height maps uploaded · shader off':'Baseline ready');
});
$('strength').oninput=()=>{$('strength-value').textContent=$('strength').value+'%';if(textureSet&&active)groundPbrUniforms(textureSet).uPbrParallaxStrength.value=Number($('strength').value)/100;};
for(const [id,suffix] of [['distance',' m'],['angle','°']])$(id).oninput=()=>{$(id+'-value').textContent=$(id).value+suffix;if(camera)cameraView();};
$('motion').onclick=()=>{orbit=!orbit;$('motion').textContent=orbit?'Stop orbit':'Orbit camera';};
$('copy').onclick=()=>navigator.clipboard.writeText($('log').textContent);
window.addEventListener('error',e=>{log('ERROR: '+e.message);status(e.message,true);});
init().catch(error=>{log('INIT FAIL: '+error.message);status(error.message,true);});

