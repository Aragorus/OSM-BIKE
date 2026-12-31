import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {fogTransitionAmount} from './stream-fog.js?v=0.1.0-alpha.3-outland';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';

const MIST_LIMIT=4;
const wetland=/swamp|marsh|wetlands|bog|fen\b|marshland/i;

export function heightFogProfile(profiles,height,density,sunHeight=1){
  const defaultBase=worldUnits(15);
  let visibility=0,weight=0,base=0;
  for(const profile of profiles||[]){
    visibility+=profile.weight*(profile.end>0?THREE.MathUtils.clamp(worldUnits(400)/profile.end,.6,1.9):1);
    base+=profile.weight*THREE.MathUtils.clamp((profile.elevation||0)-worldUnits(45),defaultBase,worldUnits(220));
    weight+=profile.weight;
  }
  const regional=weight>0?visibility/weight:1;
  const twilight=1-THREE.MathUtils.smoothstep(Math.abs(sunHeight),.02,.35);
  return {
    density:density*.01*regional*(1+twilight*.28)/worldUnits(560),
    height:worldUnits(height*Math.sqrt(regional)),
    base:weight>0?base/weight:defaultBase
  };
}

export function makeHeightFogUniforms(){
  return {
    uHeightFog:{value:new THREE.Vector3(0,worldUnits(45),worldUnits(15))},
    uMistCount:{value:0},
    uMistCenterRadius:{value:Array.from({length:MIST_LIMIT},()=>new THREE.Vector4())},
    uMistHeightDensity:{value:Array.from({length:MIST_LIMIT},()=>new THREE.Vector2())},
    uFogBeam:{value:new THREE.Vector4()},
    uFogBeamDirection:{value:new THREE.Vector4()}
  };
}

export class HeightFog {
  constructor(){
    this.uniforms=makeHeightFogUniforms();
    this.beamDirection=new THREE.Vector3();
    this.marshMist=[];
  }
  update(dt,{profiles,height,density,sunHeight,camera,beam,waterfalls=[],riverFalls=[],spray=1,area='',origin,waterHeight}){
    const uniforms=this.uniforms,profile=heightFogProfile(profiles,height,density,sunHeight),haze=uniforms.uHeightFog.value;
    const blend=fogTransitionAmount(dt);
    haze.x+=blend*(profile.density-haze.x);
    haze.y+=blend*(profile.height-haze.y);
    haze.z+=blend*(profile.base-haze.z);
    if(density===0||!camera){
      haze.x=0;
      haze.y=profile.height;
      haze.z=profile.base;
      uniforms.uMistCount.value=0;
      uniforms.uFogBeam.value.w=0;
      return;
    }

    this.updateMarsh(dt,area,origin,waterHeight,camera);
    const maxRange=worldUnits(100),fadeStart=worldUnits(68);
    const visible=[];
    for(const sources of [waterfalls,riverFalls,this.marshMist]){
      for(const volume of sources){
        const distance=Math.max(0,camera.distanceTo(volume.center)-volume.radius);
        const fade=1-THREE.MathUtils.smoothstep(distance,fadeStart,maxRange);
        const strength=volume.strength()*fade*(sources===this.marshMist?1:spray)*density*.01;
        if(strength>0)visible.push({volume,distance,strength});
      }
    }
    visible.sort((a,b)=>a.distance-b.distance);
    uniforms.uMistCount.value=Math.min(MIST_LIMIT,visible.length);
    for(let i=0;i<uniforms.uMistCount.value;i++){
      const {volume,strength}=visible[i],{center,height,radius}=volume;
      uniforms.uMistCenterRadius.value[i].set(center.x,center.y,center.z,radius);
      uniforms.uMistHeightDensity.value[i].set(height,strength);
    }

    const source=uniforms.uFogBeam.value;
    source.w=0;
    if(beam?.intensity>0){
      const {position,target,distance,angle}=beam;
      const direction=this.beamDirection.subVectors(target.position,position);
      if(direction.lengthSq()>0){
        direction.normalize();
        source.set(position.x,position.y,position.z,distance);
        uniforms.uFogBeamDirection.value.set(direction.x,direction.y,direction.z,Math.cos(angle));
      }
    }
  }
  updateMarsh(dt,area,origin,waterHeight,camera){
    if(!origin||!waterHeight||!wetland.test(area)){
      this.marshMist=[];
      this.marshKey=null;
      return;
    }
    const step=worldUnits(22);
    const cellX=Math.floor((camera.x+origin.x)/step),cellZ=Math.floor((camera.z+origin.z)/step);
    const key=`${origin.x}/${origin.z}/${cellX}/${cellZ}`;
    this.marshRefresh=(this.marshRefresh??0)-dt;
    if(key===this.marshKey&&this.marshRefresh>0)return;
    this.marshKey=key;
    this.marshRefresh=.5;
    this.marshMist=[];
    for(let dx=-2;dx<=2;dx++)for(let dz=-2;dz<=2;dz++){
      const x=(cellX+dx+.5)*step-origin.x,z=(cellZ+dz+.5)*step-origin.z;
      const surface=waterHeight(x,z);
      if(!Number.isFinite(surface))continue;
      this.marshMist.push({
        center:new THREE.Vector3(x,surface+worldUnits(1),z),
        radius:worldUnits(18),height:worldUnits(2.4),strength:()=>.022/worldUnits(1)
      });
    }
  }
}

export const heightFogShader=`
uniform vec3 uHeightFog;
uniform int uMistCount;
uniform vec4 uMistCenterRadius[${MIST_LIMIT}];
uniform vec2 uMistHeightDensity[${MIST_LIMIT}];
uniform vec4 uFogBeam;
uniform vec4 uFogBeamDirection;

float heightFogAverage(float start, float end) {
  float lo=min(start,end),hi=max(start,end);
  if(hi<=0.0)return 1.0;
  float span=hi-lo;
  if(span<0.001)return exp(-max(lo,0.0));
  float below=max(0.0,-lo);
  return (below+exp(-max(0.0,lo))-exp(-hi))/span;
}

// Integrate a smooth, quadratic density along the portion of the ray in a mist volume.
float mistOpticalDepth(vec3 ray, float reach, vec4 volume, vec2 shape) {
  vec3 axes=vec3(volume.w,shape.x,volume.w);
  vec3 origin=(cameraPosition-volume.xyz)/axes;
  vec3 direction=ray/axes;
  float a=dot(direction,direction);
  float midpoint=-dot(origin,direction)/a;
  vec3 nearest=origin+direction*midpoint;
  float crest=1.0-dot(nearest,nearest);
  if(crest<=0.0)return 0.0;
  float halfSpan=sqrt(crest/a);
  float t0=max(-halfSpan,-midpoint),t1=min(halfSpan,reach-midpoint);
  if(t1<=t0)return 0.0;
  return shape.y*(t1-t0)*max(0.0,crest-a*(t1*t1+t1*t0+t0*t0)/3.0);
}

float applyHeightFog(vec3 viewRay, float edgeFog) {
  float reach=length(viewRay);
  if(uHeightFog.x<=0.0||reach<0.001||edgeFog>=1.0)return edgeFog;
  float fromHeight=(cameraPosition.y-uHeightFog.z)/uHeightFog.y;
  float toHeight=fromHeight+viewRay.y/uHeightFog.y;
  float opticalDepth=reach*uHeightFog.x*(0.12+heightFogAverage(fromHeight,toHeight));
  vec3 ray=viewRay/reach;
  for(int i=0;i<${MIST_LIMIT};i++){
    if(i>=uMistCount)break;
    opticalDepth+=mistOpticalDepth(ray,reach,uMistCenterRadius[i],uMistHeightDensity[i]);
  }
  return 1.0-(1.0-edgeFog)*exp(-opticalDepth);
}

float headlightMist(vec3 viewRay) {
  if(uFogBeam.w<=0.0||uHeightFog.x<=0.0)return 0.0;
  float reach=length(viewRay);
  if(reach<0.001)return 0.0;
  vec3 ray=viewRay/reach;
  float stepLength=min(reach,uFogBeam.w+length(cameraPosition-uFogBeam.xyz))/6.0;
  vec3 offset=cameraPosition-uFogBeam.xyz;
  float scatter=0.0;
  for(int i=0;i<6;i++){
    vec3 p=offset+ray*(float(i)+0.5)*stepLength;
    float d=length(p);
    float angle=dot(p,uFogBeamDirection.xyz)/max(d,0.001);
    float cone=smoothstep(uFogBeamDirection.w,mix(uFogBeamDirection.w,1.0,0.46),angle);
    float falloff=1.0-smoothstep(uFogBeam.w*0.1,uFogBeam.w,d);
    float altitude=(p.y+uFogBeam.y-uHeightFog.z)/uHeightFog.y;
    scatter+=cone*falloff*falloff*(0.12+exp(-max(altitude,0.0)));
  }
  return min(0.13,scatter*stepLength*uHeightFog.x*3.0);
}
`;
