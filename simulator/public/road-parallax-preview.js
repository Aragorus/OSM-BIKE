import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {localGround,packRoadMaterial,repeatMetres} from './local-ground.js?v=ground-parallax-safe1';
import {loadGroundPbr,groundPbrGLSL} from './parallax-lab-pbr.js?v=1';
import {setGroundPbrSettings,groundPbrUniforms,groundPbrTextureUniform} from './parallax-lab-controls.js?v=1';
import {roadParallaxOverlay} from './road-parallax.js?v=ground-height2';
import {asphaltTintGLSL} from './asphalt-finish.js?v=ground-height2';
import {createGroundMaterial} from './ground-material.js';
const $=id=>document.getElementById(id);
let renderer,scene,camera,mesh,textures,layer,roads,ids,selected=23,enabled=false,busy=false,lost=false,errors=0;
const log=text=>{$('result').textContent+='\n'+text;console.info('[road-test]',text);};
function surface(id){
 selected=id;
 const a=ids.image.data;
 for(let y=0;y<514;y++)for(let x=0;x<514;x++)a[y*514+x]=Math.abs(x-257)<4?packRoadMaterial(id):0;
 ids.needsUpdate=true;
}
function draw(){
 layer.update(mesh,camera.position);
 renderer.render(scene,camera);
}
async function toggle(on,strength=Number($('strength').value)){
 await setGroundPbrSettings(textures,{pbrParallaxStrength:on?strength:0});
 enabled=on;draw();
 $('status').textContent=textures.roadHeight?'Road overlay active · 2 extra height slices':'Baseline normal maps only';
 $('toggle').textContent=enabled?'Disable road parallax':'Enable road parallax';
}
async function init(){
 renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});renderer.setPixelRatio(1);
 renderer.setSize(800,600);$('view').append(renderer.domElement);
 renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;log('FAIL: WebGL context lost');$('status').textContent='Context lost';});
 renderer.debug.onShaderError=(gl,p,v,f)=>{errors++;log('Shader error: '+[gl.getProgramInfoLog(p),gl.getShaderInfoLog(v),gl.getShaderInfoLog(f)].join(' '));};
 scene=new T.Scene();scene.background=new T.Color(0x9ca9aa);
 camera=new T.PerspectiveCamera(54,4/3,.05,110);camera.position.set(0,2.4,6);camera.lookAt(0,0,-1);
 scene.add(new T.AmbientLight(0xffffff,.55));const light=new T.DirectionalLight(0xfff4df,2.1);light.position.set(-11,7,5);scene.add(light);
 const [raw,pbr]=await Promise.all([localGround(),loadGroundPbr()]);
 const bytes=new Uint8Array(256*256*4*raw.length);raw.forEach((v,i)=>bytes.set(v,i*256*256*4));
 const terrain=new T.DataArrayTexture(bytes,256,256,raw.length);terrain.colorSpace=T.SRGBColorSpace;
 terrain.wrapS=terrain.wrapT=T.RepeatWrapping;terrain.magFilter=T.NearestFilter;terrain.minFilter=T.LinearMipmapLinearFilter;terrain.generateMipmaps=true;terrain.needsUpdate=true;
 textures={pbr,terrain,local:true};
 const coverage=new Uint8Array(514*514*4);
 for(let y=0;y<514;y++)for(let x=0;x<514;x++){const i=4*(y*514+x);coverage[i+3]=Math.abs(x-257)<4?255:0;}
 roads=new T.DataTexture(coverage,514,514);roads.magFilter=roads.minFilter=T.LinearFilter;roads.needsUpdate=true;
 ids=new T.DataTexture(new Uint8Array(514*514),514,514,T.RedFormat);surface(23);
 const base=createGroundMaterial();base.vertexColors=false;
 const baseline=base.clone();baseline.onBeforeCompile=shader=>{
  base.onBeforeCompile(shader);
  Object.assign(shader.uniforms,groundPbrUniforms(textures),{uGroundPbr:groundPbrTextureUniform(textures),uLand:{value:terrain},uMask:{value:roads},uIds:{value:ids}});
  shader.vertexShader='varying vec2 vUV; attribute vec2 terrainUV;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvUV=terrainUV;');
  shader.fragmentShader='#define DOLO_PBR\n'+asphaltTintGLSL+groundPbrGLSL+`
   uniform highp sampler2DArray uLand;uniform sampler2D uMask,uIds;varying vec2 vUV;
   const float periods[${repeatMetres.length}]=float[${repeatMetres.length}](${repeatMetres.map(n=>n.toFixed(2)).join(',')});
  `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    vec2 xz=vec2(0.)-vUV*487.68+vec2(243.84);
    vec2 dx=dFdx(xz),dy=dFdy(xz);
    vec2 uv=(vUV-.5)*(512./514.)+.5;
    float cover=texture2D(uMask,uv).a;
    int id=int(texture2D(uIds,uv).r*255.+.5)%40-1;
    vec3 surface=textureGrad(uLand,vec3(xz/3.,0.),dx/3.,dy/3.).rgb;
    vec4 info=pbrXZ(xz/3.,dx/3.,dy/3.,0.,1.);
    if(id>=0&&cover>.001){
      float period=periods[id];vec3 colour;
      float lod=max(1.,1.8/(256.*max(1e-6,max(length(dx/period),length(dy/period)))));
      colour=id>=17&&id<=20?gravelColour(gravelAlbedo(uLand,xz,dx,dy,period,float(id)),vec4(0.),0.,float(id)):textureGrad(uLand,vec3(xz/period,float(id)),dx/period*lod,dy/period*lod).rgb;
      surface=mix(surface,colour,cover);
      info=mix(info,id>=17&&id<=20?gravelPbr(xz,dx,dy,period,float(id)):pbrXZ(xz/period,dx/period,dy/period,float(id),1.),cover);
    }
    diffuseColor.rgb=surface;
  `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   normal=applyGroundPbr(normal,info.xyz,groundPbrFade(length(vViewPosition)*.9144));`);
 };
 baseline.customProgramCacheKey=()=> 'road-test-baseline';
 const geometry=new T.PlaneGeometry(50,90,25,45);geometry.rotateX(-Math.PI/2);
 const uv=[];for(let i=0;i<geometry.attributes.position.count;i++)uv.push(.5-geometry.attributes.position.getX(i)*.9144/487.68,.5-geometry.attributes.position.getZ(i)*.9144/487.68);
 geometry.setAttribute('terrainUV',new T.Float32BufferAttribute(uv,2));geometry.computeBoundingBox();
 mesh=new T.Mesh(geometry,baseline);mesh.userData.singleTerrainMesh=true;scene.add(mesh);
 layer=roadParallaxOverlay({base,textures,roads,roadMaterials:ids,mapped:null,origin:new T.Vector2(243.84,243.84),detailVisibility:{value:1},groundRelief:{value:1},photoUniform:{value:null},photoEnabled:{value:false},photoStart:{value:0}});
 function resize(){const view=$('view');renderer.setSize(view.clientWidth,view.clientHeight);camera.aspect=view.clientWidth/view.clientHeight;camera.updateProjectionMatrix();if(!busy&&!lost)draw();}
 new ResizeObserver(resize).observe($('view'));resize();draw();
 $('status').textContent='Baseline ready';$('result').textContent='WebGL 2 · 33 normal-map layers\nNo height data loaded.';$('toggle').disabled=$('test').disabled=false;
}
function pixels(){
 draw();const gl=renderer.getContext();gl.finish();
 if(lost||gl.isContextLost()||errors||gl.getError()!==gl.NO_ERROR)throw Error('WebGL shader or context error');
 const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,data=new Uint8Array(w*h*4);
 gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;
}
const diff=(a,b)=>a.reduce((s,v,i)=>s+(i%4===3?0:Math.abs(v-b[i])),0)/(a.length*.75);
$('toggle').onclick=async()=>{if(busy)return;busy=true;try{await toggle(!enabled);}catch(e){log('FAIL '+e.message);}finally{busy=false;}};
$('surface').onchange=()=>{surface(Number($('surface').value));draw();};
$('strength').oninput=()=>{$('percent').textContent=$('strength').value+'%';if(enabled&&!busy){setGroundPbrSettings(textures,{pbrParallaxStrength:Number($('strength').value)}).then(()=>{if(!lost){draw();$('status').textContent=textures.roadHeight?'Road overlay active · 2 extra height slices':'Baseline normal maps only';}});}};
$('test').onclick=async()=>{
 if(busy)return;busy=true;$('test').disabled=true;
 try{
  for(const id of [23,18,16]){
   surface(id);await toggle(false);const before=pixels();
   await toggle(true,100);const on=pixels();
   await toggle(true,200);const max=pixels();
   await toggle(false);const reset=pixels();
   const change=diff(before,on),strength=diff(on,max),rollback=diff(before,reset);
   log('Material '+id+' · change '+change.toFixed(3)+' · strength '+strength.toFixed(3)+' · rollback '+rollback.toFixed(3));
   if(id!==16&&(change<.05||strength<.02)||id===16&&change>.01||rollback>.01)throw Error('Comparison failed for '+id);
  }
  surface(23);$('surface').value='23';await toggle(true,100);log('PASS: cobble, gravel, asphalt isolation and exact rollback. '+renderer.info.render.calls+' draw calls.');
 }catch(e){log('FAIL '+e.message);}finally{busy=false;$('test').disabled=false;}
};
init().catch(e=>{log('FAIL '+e.stack);$('status').textContent='Initialization failed';});
