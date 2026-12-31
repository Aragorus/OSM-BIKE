import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {sections} from './object-formats.js?v=0.1.0-alpha.3-outland';

// Native M2 material tracks for waterfall sheets and lighthouse light effects.
// These stay separate from skeletal motion, including the rotating beam rig.
export function parseWaterfallMaterials(buffer,skinBuffer,batches,{strict=true}={}){
 const md=sections(buffer,0,buffer.byteLength,false).find(c=>c.tag==='MD21');if(!md)throw Error('Missing waterfall MD21');
 const m=new DataView(buffer,md.at,md.size),skin=new DataView(skinBuffer);
 const range=(view,offset,count,stride)=>{if(!Number.isInteger(count)||count<0||count>100000||offset<0||offset+count*stride>view.byteLength)throw Error('Truncated waterfall animation');};
 const lookup=(header,index)=>{const count=m.getUint32(header,true),offset=m.getUint32(header+4,true);range(m,offset,count,2);return index===65535||index<0?-1:index<count?m.getUint16(offset+index*2,true):-1;};
 const loopsCount=m.getUint32(20,true),loopsOffset=m.getUint32(24,true);range(m,loopsOffset,loopsCount,4);
 const sequences=m.getUint32(28,true),sequenceOffset=m.getUint32(32,true);range(m,sequenceOffset,sequences,64);const sequenceDuration=sequences?m.getUint32(sequenceOffset+4,true)/1000:0;
 function track(at,size,opacity=false){
  range(m,at,1,20);const interpolation=m.getUint16(at,true),global=m.getUint16(at+2,true),nt=m.getUint32(at+4,true),to=m.getUint32(at+8,true),nv=m.getUint32(at+12,true),vo=m.getUint32(at+16,true);
  range(m,to,nt,8);range(m,vo,nv,8);if(!nt||!nv)return null;
  const count=m.getUint32(to,true),valuesCount=m.getUint32(vo,true),timesOffset=m.getUint32(to+4,true),valuesOffset=m.getUint32(vo+4,true);
  if(count!==valuesCount)throw Error('Mismatched waterfall keyframes');if(!count)return null;if(interpolation>1)throw Error('Unsupported waterfall track interpolation');
  range(m,timesOffset,count,4);range(m,valuesOffset,count,size*(opacity?2:4));const times=new Float32Array(count),values=new Float32Array(count*size);
  for(let i=0;i<count;i++){times[i]=m.getUint32(timesOffset+i*4,true)/1000;if(i&&times[i]<times[i-1])throw Error('Unsorted waterfall keyframes');for(let c=0;c<size;c++){const value=opacity?m.getInt16(valuesOffset+(i*size+c)*2,true)/32767:m.getFloat32(valuesOffset+(i*size+c)*4,true);if(!Number.isFinite(value))throw Error('Invalid waterfall keyframe');values[i*size+c]=value;}}
  const period=global!==65535&&global<loopsCount?m.getUint32(loopsOffset+global*4,true)/1000:sequenceDuration;
  return {size,interpolation,times,values,period:period||times[count-1]};
 }
 function transform(index){const count=m.getUint32(96,true),offset=m.getUint32(100,true);range(m,offset,count,60);if(index<0||index===65535||index>=count)return null;const at=offset+index*60;return {translation:track(at,3),rotation:track(at+20,4),scale:track(at+40,3)};}
 const textureCount=m.getUint32(128,true),textureOffset=m.getUint32(132,true);range(m,textureOffset,textureCount,2);
 return batches.map((batch,i)=>{try{
  const unit=batch.nativeBatch??i,at=skin.getUint32(40,true)+unit*24;range(skin,at,1,24);
  const count=skin.getUint16(at+14,true),combo=skin.getUint16(at+16,true),shader=skin.getUint16(at+2,true),weight=lookup(144,skin.getUint16(at+20,true)),tx=skin.getUint16(at+22,true),color=skin.getInt16(at+8,true);
  if(count<1||count>2||combo+count>textureCount)throw Error('Unsupported waterfall texture layers');
  if(count===2&&shader!==0x4014&&shader!==0x8021)throw Error('Unsupported native effect combiner '+shader);
  // 0x4014 is Mod_Mod2x / T1_T2: the stationary mask uses the second UV set.
  const layers=Array.from({length:count},(_,j)=>({texture:m.getUint16(textureOffset+(combo+j)*2,true),uv:count===2?j:shader&0x4000?1:0,transform:transform(lookup(152,tx+j))}));
  let opacity=null;if(weight>=0&&weight<m.getUint32(88,true)){range(m,m.getUint32(92,true),m.getUint32(88,true),20);opacity=track(m.getUint32(92,true)+weight*20,1,true);}
  let tint=null,colorOpacity=null;if(color>=0&&color<m.getUint32(72,true)){range(m,m.getUint32(76,true),m.getUint32(72,true),40);const p=m.getUint32(76,true)+color*40;tint=track(p,3);colorOpacity=track(p+20,1,true);}
  return {layers,opacity,tint,colorOpacity,edgeFade:shader===0x8021};
 }catch(error){if(strict)throw error;return null;}
 });
}

export function sampleWaterfallTrack(track,time,fallback){
 if(!track)return fallback;const {times,values,size,interpolation}=track;
 const t=track.period>0?((time%track.period)+track.period)%track.period:Math.max(0,time);let low=0,high=times.length-1;
 while(low<high){const middle=Math.ceil((low+high)/2);if(times[middle]<=t)low=middle;else high=middle-1;}
 const next=Math.min(low+1,times.length-1),span=times[next]-times[low],f=interpolation&&span>0?THREE.MathUtils.clamp((t-times[low])/span,0,1):0;
 return Array.from({length:size},(_,i)=>values[low*size+i]+(values[next*size+i]-values[low*size+i])*f);
}

export function bindWaterfallMaterial(material,animation,secondary){
 const state={animation,first:{value:new THREE.Matrix3()},second:{value:new THREE.Matrix3()},secondary:{value:secondary||material.map},hasSecondary:{value:secondary?1:0},edgeFade:{value:animation.edgeFade?1:0},channels:{value:new THREE.Vector2(animation.layers[0]?.uv||0,animation.layers[1]?.uv||0)}};
 material.userData.nativeWaterfall=state;const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
 material.onBeforeCompile=shader=>{
  compile.call(material,shader);Object.assign(shader.uniforms,{nativeFallMatrix:state.first,nativeFallSecondMatrix:state.second,nativeFallSecondary:state.secondary,nativeFallHasSecondary:state.hasSecondary,nativeFallEdgeFade:state.edgeFade,nativeFallChannels:state.channels});
  shader.vertexShader='attribute vec2 nativeFallUv2;uniform mat3 nativeFallMatrix;uniform mat3 nativeFallSecondMatrix;uniform vec2 nativeFallChannels;varying vec2 vNativeFallUv;varying vec3 vNativeFallView;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvNativeFallView=mvPosition.xyz;');
  shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
   #ifdef USE_MAP
    vMapUv=(nativeFallMatrix*vec3(mix(uv,nativeFallUv2,nativeFallChannels.x),1.0)).xy;
    vNativeFallUv=(nativeFallSecondMatrix*vec3(mix(uv,nativeFallUv2,nativeFallChannels.y),1.0)).xy;
   #endif`);
  shader.fragmentShader='uniform sampler2D nativeFallSecondary;uniform float nativeFallHasSecondary;uniform float nativeFallEdgeFade;varying vec2 vNativeFallUv;varying vec3 vNativeFallView;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
   if(nativeFallHasSecondary>0.5){vec4 layer=texture2D(nativeFallSecondary,vNativeFallUv);diffuseColor*=layer*2.0;}
   if(nativeFallEdgeFade>0.5){vec3 n=normalize(cross(dFdx(vNativeFallView),dFdy(vNativeFallView)));float edge=abs(dot(n,normalize(-vNativeFallView)));diffuseColor.a*=edge*edge;}`);
 };
 material.customProgramCacheKey=()=>key+':native-effect-uv-v2';return state;
}
export function updateWaterfallMaterial(material,time,opacity=1){
 const state=material.userData.nativeWaterfall;if(!state)return;
 state.animation.layers.forEach((layer,i)=>{const transform=layer.transform,t=sampleWaterfallTrack(transform?.translation,time,[0,0,0]),s=sampleWaterfallTrack(transform?.scale,time,[1,1,1]),q=sampleWaterfallTrack(transform?.rotation,time,[0,0,0,1]);(i?state.second:state.first).value.setUvTransform(t[0],t[1],s[0],s[1],2*Math.atan2(q[2],q[3]),0,0);});
 const tint=sampleWaterfallTrack(state.animation.tint,time,[1,1,1]);material.color.setRGB(...tint);
 material.opacity=THREE.MathUtils.clamp(sampleWaterfallTrack(state.animation.opacity,time,[1])[0]*sampleWaterfallTrack(state.animation.colorOpacity,time,[1])[0]*opacity,0,1);
}
