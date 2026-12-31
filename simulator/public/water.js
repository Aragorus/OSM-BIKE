import {rangeFadeGLSL} from './render-range-fade.js';
import {defaultLiquidColors,hasWaterColor} from './liquid-colors.js?v=0.1.0-alpha.3-outland';
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {SUN_POSITION} from './sky.js?v=ride-balance1';
import {buildLiquidBuffers} from './liquids.js?v=river3';
import {heightAt} from './adt.js?v=river3';
import {gridHeight} from './dolomites-grid.js?v=channel2';
import {twilightStrength,twilightShader} from './sky-twilight.js?v=0.1.0-alpha.3-outland';
import {Waterfalls} from './waterfalls.js?v=river3';
import {decodeAsset} from './asset-decode.js?v=ride-balance1';
import {WATER_PARAMETERS,readWaterSettings,waterSettings} from './water-settings.js?v=0.1.0-alpha.3-outland';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {WATER_SURFACE_GLSL} from './water-surface.js?v=0.1.0-alpha.3-outland';
import {heightFogShader,makeHeightFogUniforms} from './height-fog.js?v=0.1.0-alpha.3-outland';
import {SKY_BACKDROP_GLSL} from './sky-backdrop.js?v=wrap2';
import {HORIZON_HAZE_GLSL} from './horizon-haze.js?v=0.1.0-alpha.3-outland';

// Tuning overrides alpha without changing native lighting colors. Callers without
// explicit tuning retain the original opacity floors and regional alpha values.
export const liquidGroundHeight=(data,x,z)=>data.grid?gridHeight(data.grid,x,z):heightAt(data,x,z);
export function liquidOpacity(kind,params={},settings){
  if(settings)return {shallow:settings[kind==='ocean'?'seaShallowOpacity':'freshShallowOpacity'],deep:settings[kind==='ocean'?'seaDeepOpacity':'freshDeepOpacity']};
  const ocean=kind==='ocean',bounded=(value,min)=>Math.max(min,Math.min(1,Number.isFinite(value)?value:min));
  return {shallow:bounded(params?.[ocean?'OceanShallowAlpha':'WaterShallowAlpha'],ocean?.94:.80),deep:bounded(params?.[ocean?'OceanDeepAlpha':'WaterDeepAlpha'],ocean?1:.98)};
}

// Native geometry and lighting, with separate still, flowing and ocean surfaces.
export class LiquidRenderer{
  constructor(scene,origin,skyUniforms={},decode=decodeAsset,heightFog=makeHeightFogUniforms(),range=null){this.scene=scene;this.origin=origin;this.materials=new Map();this.time=0;this.tiles=new Map();this.waterfallsDirty=false;this.waterfallRevision=0;this.decode=decode;this.settings=readWaterSettings();
    for(const kind of ['lake','river','ocean','magma','slime']){
      const opacity=liquidOpacity(kind);
      const uniforms={uStreamFogFar:{value:scene.fog.streamFar??6400},uLoadVisibility:{value:1},uTime:{value:0},uOrigin:{value:new THREE.Vector2(origin.x,origin.z)},uCamera:{value:new THREE.Vector3()},uNear:{value:new THREE.Color(kind==='ocean'?'#387d8a':'#426b68')},uFar:{value:new THREE.Color('#163c53')},uSky:{value:new THREE.Color('#b8c9cf')},uSun:{value:new THREE.Color('#fff1c4')},uSunDirection:{value:new THREE.Vector3(...SUN_POSITION).normalize()},uShallowAlpha:{value:opacity.shallow},uDeepAlpha:{value:opacity.deep},uFog:{value:scene.fog.color},uFogRange:{value:new THREE.Vector2(scene.fog.near,scene.fog.far)},uKind:{value:{lake:0,river:1,magma:2,slime:3,ocean:4}[kind]}};
      uniforms.uTwilightStrength=skyUniforms.uTwilightStrength||{value:0};uniforms.uTwilightDirection=skyUniforms.uTwilightDirection||uniforms.uSunDirection;
      Object.assign(uniforms,heightFog,range??{});
      uniforms.uUseLiquidColors={value:0};uniforms.uNativeColorLight={value:1};
      const horizon=skyUniforms.uHorizon??uniforms.uFog;
      const backdrop={
        uHorizon:horizon,uBands:{value:Array(5).fill(horizon.value)},uClouds:{value:null},
        uHasClouds:{value:false},uCloudTint:horizon,uCloudShade:horizon,uCloudDensity:{value:0},
        uRegionalWeight:{value:0},uTextureVisibility:{value:new THREE.Vector4()}
      };
      for(const [name,fallback] of Object.entries(backdrop))uniforms[name]=skyUniforms[name]??fallback;
      uniforms.uHazeHorizon=skyUniforms.uHazeHorizon??horizon;
      uniforms.uHazeBands=skyUniforms.uHazeBands??uniforms.uBands;
      uniforms.uSkyTime=skyUniforms.uTime??uniforms.uTime;
      const material=new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:THREE.DoubleSide,
        vertexShader:`attribute float liquidAuthoredTint;varying float vLiquidAuthoredTint;attribute vec3 liquidNearColor;attribute vec3 liquidFarColor;varying vec3 vLiquidNear;varying vec3 vLiquidFar;attribute float liquidDepth;attribute float liquidThickness;attribute float liquidFlowGrade;varying float vFlowGrade;attribute vec2 liquidFlow;attribute float liquidShoreDepth;attribute vec2 liquidShoreGradient;varying vec3 vWorld;varying float vFogDepth;varying float vDepth;varying float vThickness;varying vec2 vFlow;varying float vShoreDepth;varying vec2 vShoreGradient;varying float vSurfaceRise;uniform vec2 uOrigin;uniform float uTime;uniform float uKind;
        ${WATER_SURFACE_GLSL}
        void main(){vLiquidAuthoredTint=liquidAuthoredTint;vLiquidNear=liquidNearColor;vLiquidFar=liquidFarColor;vec4 world=modelMatrix*vec4(position,1.0);vDepth=liquidDepth;vThickness=max(0.0,liquidThickness);vFlow=liquidFlow;vFlowGrade=liquidFlowGrade;vShoreDepth=liquidThickness>0.0?liquidThickness:liquidShoreDepth;vShoreGradient=liquidShoreGradient;vSurfaceRise=0.0;
          vWorld=world.xyz+vec3(uOrigin.x,0.0,uOrigin.y);
          if(uKind>3.5){vSurfaceRise=oceanWaves(vWorld.xz,uTime,vShoreDepth,vShoreGradient).x*waterSwellDamping(vShoreDepth).x;world.y+=vSurfaceRise;vWorld.y=world.y;}
          vec4 mv=viewMatrix*world;vFogDepth=-mv.z;gl_Position=projectionMatrix*mv;}`,
        fragmentShader:`varying float vFlowGrade;varying float vLiquidAuthoredTint;varying vec3 vLiquidNear;varying vec3 vLiquidFar;uniform float uUseLiquidColors;uniform float uNativeColorLight;varying vec3 vWorld;varying float vFogDepth;varying float vDepth;varying float vThickness;varying vec2 vFlow;varying float vShoreDepth;varying vec2 vShoreGradient;varying float vSurfaceRise;uniform float uTime;uniform float uSkyTime;uniform float uLoadVisibility;uniform vec3 uCamera;uniform vec3 uNear;uniform vec3 uFar;uniform vec3 uSky;uniform vec3 uSun;uniform vec3 uSunDirection;uniform float uShallowAlpha;uniform float uDeepAlpha;uniform vec3 uFog;uniform vec2 uFogRange;uniform float uStreamFogFar;uniform float uKind;
        uniform float uChopStrength;uniform float uChopSize;uniform float uChopSpeed;uniform float uRiverSpeed;uniform float uRippleStrength;uniform float uRippleSpeed;uniform float uDepthDistance;uniform float uWaterBrightness;uniform float uReflection;uniform float uSunGlitter;uniform float uGlitterSharpness;uniform float uFoamStrength;uniform float uFoamWidth;uniform float uFoamSize;uniform float uFoamSpeed;uniform float uFoamSoftness;
        ${range?rangeFadeGLSL:""}
        ${twilightShader}
        ${HORIZON_HAZE_GLSL}
        ${SKY_BACKDROP_GLSL}
        ${heightFogShader}
        ${WATER_SURFACE_GLSL}
        float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
        vec2 noiseSlope(vec2 p){vec2 i=floor(p),f=fract(p),s=f*f*(3.0-2.0*f),ds=6.0*f*(1.0-f);float a=hash(i),b=hash(i+vec2(1,0)),c=hash(i+vec2(0,1)),d=hash(i+vec2(1,1));return ds*vec2(mix(b-a,d-c,s.y),mix(c-a,d-b,s.x));}
        void main(){
          vec2 flow=length(vFlow)>0.001?normalize(vFlow):vec2(0.0,-1.0);
          vec2 p=vWorld.xz;
          float rapid=smoothstep(.018,.19,vFlowGrade);
          if(uKind>0.5&&uKind<1.5)p-=flow*uTime*mix(1.1,4.0,rapid)*uRiverSpeed;
          float a=dot(p,vec2(0.31,0.17))+uTime*0.85;
          float b=dot(p,vec2(-0.19,0.37))-uTime*0.63;
          float detail=noise(p*0.65+uTime*0.08)-0.5;
          vec3 normal=normalize(vec3(cos(a)*0.06-cos(b)*0.035+detail*0.06,1.0,cos(a)*0.035+cos(b)*0.065-detail*0.04));
          if(uKind<0.5){
            // Tiny wind ripples, no swell or directional current on lakes.
            float lakeA=dot(p,vec2(1.7,0.35))-uTime*0.22*uRippleSpeed,lakeB=dot(p,vec2(-0.4,2.1))+uTime*0.17*uRippleSpeed;
            normal=normalize(vec3((cos(lakeA)*0.010+cos(lakeB)*0.003)*uRippleStrength,1.0,(cos(lakeA)*0.003-cos(lakeB)*0.009)*uRippleStrength));
          }else if(uKind<1.5){
            vec2 across=vec2(-flow.y,flow.x);
            float ripple=sin(dot(p,flow)*2.4+noise(p*0.12)*3.0);
            float streak=sin(dot(p,across)*3.8+noise(p*0.2)*2.0);
            vec2 slope=(flow*ripple*0.045+across*streak*0.025)*uRippleStrength*mix(1.,2.8,rapid);
            vec3 channelNormal=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
            if(channelNormal.y<0.)channelNormal=-channelNormal;
            normal=normalize(channelNormal+vec3(slope.x,0.,slope.y));
          }else if(uKind>3.5){
            vec3 swell=oceanWaves(p,uTime,vShoreDepth,vShoreGradient);vec2 damping=waterSwellDamping(vShoreDepth);
            // Two moving scales break the swells into the sea's choppy highlights.
            vec2 small=p/uChopSize;
            vec2 q=small*0.72+vec2(noise(small*0.09),noise(small*0.09+17.0))*3.0;
            vec2 shoreDirection=length(vShoreGradient)>0.001?-normalize(vShoreGradient):vec2(0.0);
            vec2 chopDirection=mix(vec2(0.21,0.08),shoreDirection*0.23,waterShoreInfluence(vShoreDepth,vShoreGradient));
            vec2 chop=noiseSlope(q-chopDirection*uTime*uChopSpeed)*0.15;
            vec2 rotated=vec2(dot(small,vec2(0.8,-0.6)),dot(small,vec2(0.6,0.8)));
            vec2 fine=noiseSlope(rotated*2.1+vec2(uTime*0.13,-uTime*0.19)*uChopSpeed);
            chop+=vec2(fine.x*0.8+fine.y*0.6,-fine.x*0.6+fine.y*0.8)*0.055;
            vec2 slope=-(swell.yz*damping.x+swell.x*damping.y*vShoreGradient)+chop*uChopStrength;
            normal=normalize(vec3(slope.x,1.0,slope.y));
          }
          vec3 view=normalize(uCamera-vWorld);if(!gl_FrontFacing)normal=-normal;
          float deep=clamp(max(vDepth*0.65,1.0-exp(-vThickness/uDepthDistance)),0.0,1.0);
          float fresnel=clamp((0.03+0.32*pow(1.0-max(dot(normal,view),0.0),5.0))*uReflection,0.0,1.0);
          float variation=uKind<0.5?0.025:0.10;
          vec3 reflectedDirection=reflect(-view,normal);
          float elevation=asin(clamp(reflectedDirection.y,0.0,1.0));
          vec3 reflectionColor=skyGradient(degrees(elevation));
          if(uKind<1.5||uKind>3.5){
            vec4 cloud=skyCloud(reflectedDirection,elevation,uSkyTime);
            reflectionColor=mix(reflectionColor,cloud.rgb,cloud.a);
          }
          reflectionColor=applyHorizonHaze(reflectionColor*twilightLight(reflectedDirection),reflectedDirection);
          vec3 nearColor=uNear,farColor=uFar;float useNativeTint=max(uUseLiquidColors,vLiquidAuthoredTint);if(useNativeTint>0.5&&dot(vLiquidNear,vLiquidNear)>0.00001){nearColor=vLiquidNear;farColor=vLiquidFar;}
          vec3 color=mix(nearColor,farColor,deep)*mix(1.0,uNativeColorLight,useNativeTint)*uWaterBrightness*(1.0+(noise(p*0.11)-0.5)*variation);color=mix(color,reflectionColor,fresnel);
          float reflectedSun=max(dot(reflect(-uSunDirection,normal),view),0.0);
          float sparkle=smoothstep(0.0,0.12,uSunDirection.y)*pow(reflectedSun,uGlitterSharpness*(uKind>3.5?1.0:2.3158));
          color+=uSun*sparkle*(uKind>3.5?1.8:0.3)*uSunGlitter;
          // A bright, broken wash occupies the shallow band, rather than a faint
          // sky tint. Depth anchors it to the terrain instead of tile boundaries.
          vec2 foamP=vWorld.xz/uFoamSize;
          vec3 shoreline=waterShore(vWorld.xz,vShoreDepth+vSurfaceRise,uTime*uFoamSpeed);
          float foamDepth=max(0.0,shoreline.x),reach=uFoamWidth*shoreline.z;
          float shore=(1.0-smoothstep(reach*0.12,reach,foamDepth))*shoreline.y;
          // Positive depth phase sends foam toward shallower water. Advection
          // carries its texture in the same direction, rather than out to sea.
          float slopeSquared=dot(vShoreGradient,vShoreGradient);
          vec2 foamAnchor=slopeSquared>0.0001?(vWorld.xz-vShoreGradient*vShoreDepth/slopeSquared)/uFoamSize:foamP;
          float wash=waterFoamWash(foamAnchor,foamDepth,uFoamWidth,uTime*uFoamSpeed);
          vec2 shoreDirection=length(vShoreGradient)>0.001?-normalize(vShoreGradient):vec2(0.0);
          vec2 foamUv=foamP*mix(1.15,0.28,uFoamSoftness)-shoreDirection*uTime*0.14*uFoamSpeed;
          float footprint=max(length(dFdx(foamUv)),length(dFdy(foamUv)));
          float fineFilter=1.0-smoothstep(0.2,0.8,footprint*2.03),coarseFilter=1.0-smoothstep(0.35,1.2,footprint);
          float detailFoam=(waterPerlin(foamUv).x*0.75+waterPerlin(foamUv*2.03+vec2(13.7,41.2)).x*0.25*fineFilter)*coarseFilter;
          float coverage=clamp(0.5+detailFoam*0.5,0.0,1.0);
          float lace=mix(smoothstep(0.25,0.75,coverage),0.45+coverage*0.45,uFoamSoftness);
          float foam=shore*(0.35+wash*0.65)*(0.55+lace*0.45)*uFoamStrength*(uKind>3.5?1.0:uKind<0.5?0.12:0.45);
          if(uKind>.5&&uKind<1.5){
            vec2 across=vec2(-flow.y,flow.x);
            float turbulence=noise(vec2(dot(p,flow)*.74,dot(p,across)*2.8))+noise(p*2.7)*.32;
            foam=max(foam,rapid*smoothstep(.72,1.04,turbulence)*.56*uFoamStrength);
          }
          float skyBrightness=max(uSky.r,max(uSky.g,uSky.b));
          // Fade foam itself, independently of water opacity or bathymetry.
          foam*=1.-smoothstep(690.,980.,length(vWorld.xz-uCamera.xz)*.9144);
          vec3 foamColor=mix(uSky,vec3(skyBrightness),0.65)*1.8+uSun*max(0.0,uSunDirection.y)*0.1;
          color=mix(color,foamColor,clamp(foam,0.0,1.0));
          float alpha=mix(mix(uShallowAlpha,uDeepAlpha,deep),1.0,fresnel)*shoreline.y;
          if(uKind>1.5&&uKind<2.5){float flow=sin(a+sin(b)*1.2)*0.5+0.5;color=mix(vec3(0.22,0.015,0.002),vec3(1.5,0.32,0.015),pow(flow,3.0));alpha=1.0;}
          if(uKind>2.5&&uKind<3.5){color=mix(vec3(0.10,0.19,0.015),vec3(0.23,0.39,0.04),sin(a)*sin(b)*0.5+0.5);alpha=max(alpha,0.85);}
          alpha*=uLoadVisibility;
          vec3 fogRay=vWorld-uCamera;
          float edgeFog=smoothstep(abs(uFogRange.x),uFogRange.y,uFogRange.x<0.0?length(fogRay.xz):vFogDepth);
          alpha=mix(alpha,1.0,edgeFog);
          float streamFog=smoothstep(uStreamFogFar*0.84,uStreamFogFar,uFogRange.x<0.0?length(fogRay.xz):vFogDepth);
          float fog=max(streamFog,applyHeightFog(fogRay,edgeFog));
          ${range?`// Inland water fades into the distant photographed surface; the sea remains continuous.
          if(uKind<1.5)alpha*=1.-renderRangeBlend(renderRangeDistance(vWorld.xz*.9144));`:''}
          gl_FragColor=vec4(color,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          if(fog>0.0){
            vec3 directionalFogColor=linearToOutputTexel(vec4(surfaceFogColor(fogRay,streamFog),1.0)).rgb;
            gl_FragColor.rgb=mix(gl_FragColor.rgb,directionalFogColor,fog);
          }
          if(edgeFog<1.0)gl_FragColor.rgb+=linearToOutputTexel(vec4(1.0,0.82,0.58,1.0)).rgb*headlightMist(fogRay)*(1.0-edgeFog);
        }`});material.defaultAttributeValues.liquidAuthoredTint=[0];material.defaultAttributeValues.liquidFlowGrade=[0];this.materials.set(kind,material);
    }
    this.waterfalls=new Waterfalls(scene,origin,this.materials.get('river').uniforms);
    this.setSettings(this.settings);
  }
  setSettings(value){
    this.settings=waterSettings({...this.settings,...value});const s=this.settings;
    for(const [kind,material]of this.materials){
      const foam=kind==='ocean'?'sea':'fresh';
      const values={uWaveHeight:worldUnits(s.waveHeight),uWaveSpacing:s.waveLength/55,uWaveSpeed:s.waveSpeed,uWaveIrregularity:s.waveIrregularity,uShorewardWaves:s.shorewardWaves,uShoreBreakup:s[foam+'ShorelineBreakup'],uShoreSize:s[foam+'ShorelineSize'],uChopStrength:s.chopStrength,uChopSize:s.chopSize,uChopSpeed:s.chopSpeed,uRiverSpeed:s.riverSpeed,uRippleStrength:kind==='lake'?s.lakeRipples:s.riverRipples,uRippleSpeed:s.lakeSpeed,uDepthDistance:worldUnits(s.depthDistance),uWaterBrightness:kind==='ocean'?s.seaBrightness:s.freshBrightness,uReflection:s.reflection,uSunGlitter:s.sunGlitter,uGlitterSharpness:s.glitterSharpness,uFoamStrength:s[foam+'FoamStrength'],uFoamWidth:worldUnits(s[foam+'FoamWidth']),uFoamSize:s[foam+'FoamSize'],uFoamSpeed:s[foam+'FoamSpeed'],uFoamSoftness:s[foam+'FoamSoftness'],uWaterfallSpeed:s.waterfallSpeed,uWaterfallOpacity:s.waterfallOpacity,uSprayStrength:s.sprayStrength};
      const opacity=liquidOpacity(kind,{},s);values.uShallowAlpha=opacity.shallow;values.uDeepAlpha=opacity.deep;
      for(const [key,value]of Object.entries(values)){if(material.uniforms[key])material.uniforms[key].value=value;else material.uniforms[key]={value};}
    }
  }
  createTile(data,visibility){
    const meshes=buildLiquidBuffers(data.liquids,this.origin,(x,z)=>liquidGroundHeight(data,x,z)).map(buffers=>{const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(buffers.positions,3));geometry.setAttribute('liquidAuthoredTint',new THREE.BufferAttribute(buffers.authoredTints,1));geometry.setAttribute('liquidNearColor',new THREE.BufferAttribute(buffers.nearColors,3));geometry.setAttribute('liquidFarColor',new THREE.BufferAttribute(buffers.farColors,3));geometry.setAttribute('liquidDepth',new THREE.BufferAttribute(buffers.depths,1));geometry.setAttribute('liquidThickness',new THREE.BufferAttribute(buffers.thickness,1));geometry.setAttribute('liquidFlow',new THREE.BufferAttribute(buffers.flows,2));geometry.setAttribute('liquidFlowGrade',new THREE.BufferAttribute(buffers.grades,1));geometry.setAttribute('liquidShoreDepth',new THREE.BufferAttribute(buffers.shoreDepths,1));geometry.setAttribute('liquidShoreGradient',new THREE.BufferAttribute(buffers.shoreGradients,2));geometry.setIndex(new THREE.BufferAttribute(buffers.indices,1));geometry.computeBoundingSphere();if(buffers.kind==='ocean')geometry.boundingSphere.radius+=worldUnits(WATER_PARAMETERS.waveHeight.max);const base=this.materials.get(buffers.kind),material=visibility?base.clone():base;if(visibility)material.uniforms={...base.uniforms,uLoadVisibility:visibility};const mesh=new THREE.Mesh(geometry,material);mesh.name=`Classic_${buffers.kind}`;mesh.renderOrder=10;this.scene.add(mesh);return mesh;});
    this.tiles.set(meshes,{data,visibility,hasRiver:data.liquids?.some(l=>!l.live)&&meshes.some(mesh=>mesh.name==='Classic_river')});this.waterfallsDirty=true;this.waterfallRevision++;return meshes;
  }
  setTransportOcean(visible,height=0){
    if(visible&&!this.transportOcean){const geometry=new THREE.PlaneGeometry(12000,12000).rotateX(-Math.PI/2),count=geometry.attributes.position.count;geometry.setAttribute('liquidDepth',new THREE.BufferAttribute(new Float32Array(count).fill(1),1));geometry.setAttribute('liquidThickness',new THREE.BufferAttribute(new Float32Array(count).fill(100),1));geometry.setAttribute('liquidShoreDepth',new THREE.BufferAttribute(new Float32Array(count).fill(100),1));for(const [name,size] of [['liquidAuthoredTint',1],['liquidNearColor',3],['liquidFarColor',3],['liquidFlow',2],['liquidFlowGrade',1],['liquidShoreGradient',2]])geometry.setAttribute(name,new THREE.BufferAttribute(new Float32Array(count*size),size));const mesh=new THREE.Mesh(geometry,this.materials.get('ocean'));mesh.name='Ferry_Ocean';mesh.renderOrder=10;this.scene.add(mesh);this.transportOcean=mesh;}
    if(this.transportOcean){this.transportOcean.visible=visible;this.transportOcean.position.y=height;}
  }
  releaseTile(meshes){if(this.tiles.delete(meshes)){this.waterfallsDirty=true;this.waterfallRevision++;this.waterfalls.clear();}for(const mesh of meshes||[]){this.scene.remove(mesh);mesh.geometry.dispose();if(![...this.materials.values()].includes(mesh.material))mesh.material.dispose();}}
  update(dt,camera,lighting,sunDirection){
    if(this.waterfallsDirty&&!this.waterfallJob&&!this.disposed){
      this.waterfallsDirty=false;const rows=[...this.tiles.values()],revision=this.waterfallRevision;
      if(!rows.some(row=>row.hasRiver))this.waterfalls.clear();
      else{
      // Detection scans wet cells and neighbouring terrain off the render thread.
      // Coalesce streaming changes, and never publish a stale world snapshot.
      this.waterfallController=new AbortController();
      this.waterfallJob=this.decode('waterfalls',[rows.map(({data})=>({chunks:data.chunks,liquids:(data.liquids??[]).filter(l=>!l.live)}))],{signal:this.waterfallController.signal,priority:-1}).then(falls=>{
        if(this.disposed||revision!==this.waterfallRevision)return;
        for(const fall of falls)fall.visibility=fall.visibility.map(index=>rows[index]?.visibility);
        this.waterfalls.rebuild(falls);
      }).catch(error=>{if(error.name!=='AbortError')console.warn('Waterfalls could not load',error);}).finally(()=>{this.waterfallJob=null;});
      }
    }
    this.waterfalls.updateVisibility();
    this.time+=dt;for(const[kind,material]of this.materials){const u=material.uniforms;u.uTime.value=this.time;if(sunDirection){u.uSunDirection.value.copy(sunDirection);u.uTwilightDirection.value.copy(sunDirection);u.uTwilightStrength.value=twilightStrength(sunDirection);}u.uCamera.value.set(camera.position.x+this.origin.x,camera.position.y,camera.position.z+this.origin.z);u.uFogRange.value.set(this.scene.fog.near,this.scene.fog.far);u.uStreamFogFar.value=this.scene.fog.streamFar??camera.far;
    if(!lighting)continue;const ocean=kind==='ocean';const near=lighting[ocean?'OceanCloseColor':'RiverCloseColor'],far=lighting[ocean?'OceanFarColor':'RiverFarColor'],fallback=defaultLiquidColors(kind),missing=!hasWaterColor(near)&&!hasWaterColor(far);u.uUseLiquidColors.value=missing&&fallback?1:0;u.uNativeColorLight.value=.25+.75*THREE.MathUtils.smoothstep(u.uSunDirection.value.y,-.12,.15);if(missing&&fallback){u.uNear.value.fromArray(fallback.near);u.uFar.value.fromArray(fallback.far);}else{u.uNear.value.setRGB(...near,THREE.SRGBColorSpace);u.uFar.value.setRGB(...far,THREE.SRGBColorSpace);}u.uSky.value.setRGB(...lighting.SkyMiddleColor,THREE.SRGBColorSpace);if(lighting.regionalSunColor)u.uSun.value.fromArray(lighting.regionalSunColor);else u.uSun.value.setRGB(...lighting.SunColor,THREE.SRGBColorSpace);
  }}
  dispose(){this.disposed=true;this.waterfallController?.abort();if(this.transportOcean){this.scene.remove(this.transportOcean);this.transportOcean.geometry.dispose();this.transportOcean=null;}this.waterfalls.dispose();this.tiles.clear();for(const material of this.materials.values())material.dispose();this.materials.clear();}
}
