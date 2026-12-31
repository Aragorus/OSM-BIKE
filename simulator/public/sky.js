import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {tintSky} from './earth-sky.js';
import {decodeAsset} from './asset-decode.js?v=ride-balance1';
import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {solarCycleMinute,sunDirectionAt,SUN_POSITION} from './world-clock.js?v=real-time-shadows1';
import {ClassicLighting,SKY_COLORS} from './classic-lighting.js?v=0.1.0-alpha.3-outland';
import {RegionalSky} from './regional-sky.js?v=ride-balance1';
import {twilightStrength,twilightShader} from './sky-twilight.js?v=0.1.0-alpha.3-outland';
import {LOAD_FADE_SECONDS,fadeProgress} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import {fogTransitionAmount} from './stream-fog.js?v=0.1.0-alpha.3-outland';
import {SKY_BACKDROP_GLSL} from './sky-backdrop.js?v=wrap2';
import {HORIZON_HAZE_GLSL} from './horizon-haze.js?v=0.1.0-alpha.3-outland';

export {SUN_POSITION};
const fallbackZenithNight=new THREE.Color('#0a1329'),fallbackHorizonNight=new THREE.Color('#222e46');
const fallbackZenithDay=new THREE.Color('#477fb3'),fallbackHorizonDay=new THREE.Color('#c4d3c5');
const fallbackSunColor=new THREE.Color('#ffe1af');
const moonlightColor=new THREE.Color('#a8c8ff');
const skyTextures=[['clouds','Clouds'],['sun','Sun'],['moon','Moon'],['stars','Stars']];

// Blend sunlit patches halfway toward the regional horizon throughout daylight,
// preserving direct-light luminance instead of darkening it with the fog color.
export function tintSunlightToHorizon(color,horizon){
  const luma=c=>.2126*c.r+.7152*c.g+.0722*c.b;
  const light=luma(color),regional=luma(horizon);if(regional<1e-5)return color;
  const tint=horizon.clone().multiplyScalar(light/regional);color.lerp(tint,.5);return color;
}

export function fogAmbientScale(color,sunHeight){
  const daylight=THREE.MathUtils.smoothstep(sunHeight,-.12,.16);
  const luminance=.2126*color.r+.7152*color.g+.0722*color.b;
  return THREE.MathUtils.lerp(THREE.MathUtils.clamp(luminance/.54,.12,1),1,daylight);
}

function keepShadowsReadable(color,sunHeight){
  const daylight=THREE.MathUtils.smoothstep(sunHeight,-.12,.02);
  const minimum=THREE.MathUtils.lerp(.198,.54,daylight);
  const luminance=.2126*color.r+.7152*color.g+.0722*color.b;
  // Only lift the ambient colors that would otherwise leave shaded roads near black.
  const fill=Math.max(0,minimum-luminance);
  color.r+=fill;
  color.g+=fill;
  color.b+=fill;
}

export class ClassicSky{
  constructor(scene){
    this.scene=scene;this.controller=new AbortController();this.baseBytes=0;this.textures=[];this.horizonColor=new THREE.Color('#c4d3c5');this.lighting=null;this.mapId=1;
    this.textureFades=new Map();this.targetFogColor=this.horizonColor.clone();
    this.targetSkylineColor=this.horizonColor.clone();
    this.empty=new THREE.DataTexture(new Uint8Array([255,255,255,0]),1,1);this.empty.needsUpdate=true;
    this.uniforms={uTime:{value:0},uSunVisibility:{value:1},uClouds:{value:this.empty},uSun:{value:this.empty},uHasClouds:{value:false},uHasSun:{value:false},uHorizon:{value:this.horizonColor},uZenith:{value:new THREE.Color('#477fb3')},uSunDirection:{value:new THREE.Vector3(...SUN_POSITION).normalize()}};
    this.uniforms.uBands={value:Array.from({length:5},(_,i)=>new THREE.Color(i<2?'#477fb3':'#c4d3c5'))};this.uniforms.uCloudTint={value:new THREE.Color('white')};this.uniforms.uCloudShade={value:new THREE.Color('#a9b5c3')};this.uniforms.uCloudDensity={value:.5};this.uniforms.uRegionalWeight={value:0};this.uniforms.uSunTint={value:new THREE.Color('white')};
    this.targetBands=this.uniforms.uBands.value.slice(0,4).map(color=>color.clone());
    this.uniforms.uHazeHorizon=this.uniforms.uHorizon;
    this.uniforms.uHazeBands=this.uniforms.uBands;
    this.targetCloudTint=this.uniforms.uCloudTint.value.clone();
    this.targetCloudShade=this.uniforms.uCloudShade.value.clone();
    this.targetCloudDensity=.5;
    Object.assign(this.uniforms,{
      uMoon:{value:this.empty},uStars:{value:this.empty},uHasMoon:{value:false},uHasStars:{value:false},
      uMoonDirection:{value:new THREE.Vector3()},uMoonVisibility:{value:0},uStarVisibility:{value:0}
    });
    this.uniforms.uTextureVisibility={value:new THREE.Vector4(0,0,0,0)};
    this.uniforms.uTwilightStrength={value:0};
    this.uniforms.uTwilightDirection=this.uniforms.uSunDirection;
    this.regional=new RegionalSky(scene,this.controller.signal,{
      uTwilightStrength:this.uniforms.uTwilightStrength,uTwilightDirection:this.uniforms.uTwilightDirection,
      moonDirection:this.uniforms.uMoonDirection,moonVisibility:this.uniforms.uMoonVisibility,
      uHazeHorizon:this.uniforms.uHazeHorizon,uHazeBands:this.uniforms.uHazeBands
    });
    this.lightDirection=this.uniforms.uSunDirection.value.clone();
    this.cloudColor=new THREE.Color();
    this.material=new THREE.ShaderMaterial({uniforms:this.uniforms,side:THREE.BackSide,depthWrite:false,depthTest:false,toneMapped:false,
      vertexShader:`varying vec3 vDirection;void main(){vDirection=position;vec4 clip=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.0);gl_Position=clip.xyww;}`,
      fragmentShader:`
      varying vec3 vDirection;
      uniform float uTime;uniform float uSunVisibility;uniform sampler2D uSun;
      uniform bool uHasSun;uniform vec3 uSunDirection;uniform vec3 uSunTint;
      uniform sampler2D uMoon;uniform sampler2D uStars;uniform bool uHasMoon;uniform bool uHasStars;
      uniform vec3 uMoonDirection;uniform float uMoonVisibility;uniform float uStarVisibility;
      ${twilightShader}
      ${HORIZON_HAZE_GLSL}
      ${SKY_BACKDROP_GLSL}
      void main(){
        vec3 d=normalize(vDirection);float elevation=asin(clamp(d.y,-1.0,1.0));
        vec3 twilight=twilightLight(d);
        vec3 color=skyGradient(degrees(elevation))*twilight;
        vec4 cloud=skyCloud(d,elevation,uTime);
        vec3 cloudColor=cloud.rgb*twilight;
        float cloudOpacity=cloud.a;
        float sunFacing=max(dot(d,uSunDirection),0.0);
        color+=uSunVisibility*uSunTint*0.12*pow(sunFacing,32.0);
        color+=uSunVisibility*uSunTint*0.46*pow(sunFacing,420.0);
        if(uHasSun&&uSunVisibility>0.0&&sunFacing>0.0){vec3 right=normalize(cross(uSunDirection,vec3(0.0,0.0,1.0)));vec3 up=cross(uSunDirection,right);vec2 uv=vec2(dot(d,right),dot(d,up))/0.045+0.5;if(all(greaterThanEqual(uv,vec2(0.0)))&&all(lessThanEqual(uv,vec2(1.0)))){vec4 sun=texture2D(uSun,uv);float mask=1.0-smoothstep(0.3,0.5,length(uv-0.5));color=mix(color,sun.rgb*uSunTint*1.4,sun.a*mask*uSunVisibility*uTextureVisibility.y);}}
        if(uHasStars&&uStarVisibility>0.0&&elevation>0.0){
          // The native texture is a flat tile. Stereographic projection
          // preserves star shapes at the zenith and has no azimuth seam.
          vec2 uv=d.xz*(3.25/(1.0+d.y))+vec2(0.31,0.67);
          float horizonFade=smoothstep(0.0,0.16,elevation);
          vec3 stars=pow(texture2D(uStars,uv).rgb,vec3(1.2));
          color+=stars*uStarVisibility*uTextureVisibility.w*horizonFade*1.2;
        }
        float moonFacing=max(dot(d,uMoonDirection),0.0);
        // Visible wisps transmit some moonlight, but a cloud can block the
        // disc completely even when its shading blends into the sky.
        float moonVisibility=uMoonVisibility*uTextureVisibility.z*(1.0-smoothstep(0.015,0.135,cloudOpacity));
        if(uHasMoon&&moonVisibility>0.0&&moonFacing>0.0){
          color+=vec3(.48,.64,1.0)*moonVisibility*.12*pow(moonFacing,200.0);
          vec3 right=normalize(cross(uMoonDirection,vec3(0.0,0.0,1.0)));
          vec3 up=cross(uMoonDirection,right);
          vec2 moonUV=vec2(dot(d,right),dot(d,up))/.068+.5;
          float edge=1.0-smoothstep(.47,.50,length(moonUV-.5));
          if(edge>0.0){
            vec4 moon=texture2D(uMoon,moonUV);
            color=mix(color,moon.rgb*1.1,moon.a*edge*moonVisibility);
          }
        }
        color=mix(color,cloudColor,cloudOpacity);
        color+=uSunVisibility*uSunTint*1.85*pow(sunFacing,2200.0);
        gl_FragColor=vec4(applyHorizonHaze(color,d),1.0);
        #include <colorspace_fragment>
      }`});
    this.geometry=new THREE.SphereGeometry(1,32,16);this.mesh=new THREE.Mesh(this.geometry,this.material);this.mesh.frustumCulled=false;this.mesh.renderOrder=-1000;scene.add(this.mesh);
  }
  async load(manifest,source){
    this.loadController?.abort();this.loadController=new AbortController();const signal=this.loadController.signal;
    this.controller.signal.addEventListener('abort',()=>this.loadController?.abort(),{once:true});
    this.source=source;this.lighting=null;this.currentDefinition=null;
    for(const [name,key]of skyTextures){this.uniforms['u'+key].value=this.empty;this.uniforms['uHas'+key].value=false;}
    for(const texture of this.textures)texture.dispose();this.textures=[];this.baseBytes=0;this.textureFades.clear();
    this.regional.setFiles(manifest.sky?.regionalFiles,source);
    const definitionLoad=(source?.lighting?Promise.resolve(ClassicLighting.fromTables(source.lighting,this.mapId)):ClassicLighting.load(signal)).then(lighting=>{if(!signal.aborted){lighting.setMap(this.mapId);this.lighting=lighting;}}).catch(error=>{if(error.name!=='AbortError')console.error('Regional lighting definitions unavailable; using fallback sky',error);});
    await Promise.all([definitionLoad,...skyTextures.map(([name,key])=>this.loadTexture(manifest,name,key,signal,source))]);
  }
  async loadTexture(manifest,name,key,signal=this.controller.signal,source){
    if(!manifest.sky?.[name])return;
    try{
      const response=await fetchAsset(source?source.assetUrl(manifest.sky[name].fileDataID):'/api/sky/'+name,signal);
      if(!response.ok)throw Error('Sky texture '+name+': '+response.status);
      const image=await decodeAsset('blp',[await response.arrayBuffer()],{signal});
      signal.throwIfAborted();
      const texture=new THREE.DataTexture(image.data,image.width,image.height,THREE.RGBAFormat);
      texture.colorSpace=THREE.SRGBColorSpace;
      texture.magFilter=THREE.LinearFilter;
      texture.minFilter=THREE.LinearMipmapLinearFilter;
      texture.wrapS=name==='clouds'||name==='stars'?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping;
      texture.wrapT=name==='stars'?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping;
      texture.flipY=name==='moon';
      texture.generateMipmaps=true;
      texture.needsUpdate=true;
      this.textures.push(texture);
      this.baseBytes+=image.data.byteLength;
      this.uniforms['u'+key].value=texture;
      this.uniforms['uHas'+key].value=true;this.textureFades.set(name,0);
    }catch(error){if(error.name!=='AbortError')console.warn(error.message);}
  }
  setMap(map){this.mapId=map;this.lighting?.setMap(map);this.currentDefinition=null;this.regional.setLayers([],0);}
  applyLocation(x,y,z,sun,ambient,minute=720,zoneFog=true,palette=null,solarDirection=null){
    const direction=this.uniforms.uSunDirection.value.set(...(solarDirection??sunDirectionAt(minute)));
    this.uniforms.uTwilightStrength.value=twilightStrength(direction);
    const daylight=THREE.MathUtils.smoothstep(direction.y,-.12,.16);
    this.uniforms.uSunVisibility.value=THREE.MathUtils.smoothstep(direction.y,-.045,.08);
    const moonDirection=this.uniforms.uMoonDirection.value.copy(direction).negate();
    const moonlit=direction.y<0;
    this.uniforms.uMoonVisibility.value=THREE.MathUtils.smoothstep(moonDirection.y,0,.07);
    this.uniforms.uStarVisibility.value=THREE.MathUtils.smoothstep(moonDirection.y,.015,.19);
    this.lightDirection.copy(moonlit?moonDirection:direction);
    sun.intensity=moonlit?.38*THREE.MathUtils.smoothstep(moonDirection.y,0,.15):
      2.6*THREE.MathUtils.smoothstep(direction.y,0,.16);
    const lightTime=solarCycleMinute(minute)*2;
    const sample=this.lighting?.sample(x,y,z,lightTime);
    this.regional.setLayers(sample?.skyboxLayers||[],direction.y);
    if(moonlit)sun.color.copy(moonlightColor);
    else if(sample)sun.color.setRGB(...sample.DirectColor,THREE.SRGBColorSpace);
    else sun.color.copy(fallbackSunColor);
    if(!sample){
      const bands=this.targetBands;
      for(let i=0;i<4;i++)bands[i].copy(i<2?fallbackZenithNight:fallbackHorizonNight).lerp(i<2?fallbackZenithDay:fallbackHorizonDay,daylight);
      this.targetSkylineColor.copy(fallbackHorizonNight).lerp(fallbackHorizonDay,daylight);
      this.targetFogColor.copy(this.targetSkylineColor);
      this.uniforms.uSunTint.value.set('white');
      this.targetCloudTint.set('white');
      this.targetCloudShade.set('#a9b5c3');
      this.targetCloudDensity=.5;
      this.currentDefinition=null;
      tintSky(this,palette,daylight,zoneFog);
      ambient.intensity=.85+1.25*daylight;
      return null;
    }
    ambient.intensity=2.1;
    for(let i=0;i<4;i++)this.targetBands[i].setRGB(...sample[SKY_COLORS[i]],THREE.SRGBColorSpace);
    this.targetSkylineColor.setRGB(...sample.SkySmogColor,THREE.SRGBColorSpace);
    // The fog and visible horizon share the same color when region fog is enabled.
    const fallbackFog=zoneFog?null:this.lighting?.defaultFogColor?.(lightTime);
    if(fallbackFog)this.targetFogColor.setRGB(...fallbackFog,THREE.SRGBColorSpace);
    else this.targetFogColor.copy(this.targetSkylineColor);
    this.uniforms.uSunTint.value.setRGB(...sample.SunColor,THREE.SRGBColorSpace);
    const cloudTint=this.targetCloudTint.setRGB(...sample.CloudSunColor,THREE.SRGBColorSpace);
    this.targetCloudShade.setRGB(...sample.CloudLayer1AmbientColor,THREE.SRGBColorSpace);
    if(sample.CloudEmissiveColor)cloudTint.add(this.cloudColor.setRGB(...sample.CloudEmissiveColor,THREE.SRGBColorSpace));
    this.targetCloudDensity=sample.CloudDensity;
    ambient.color.setRGB(...sample.AmbientColor,THREE.SRGBColorSpace);
    // Native zone smog can remain saturated and bright overnight. Match its
    // brightness to the unboosted ambient light, including the visible horizon.
    const fogLight=fogAmbientScale(ambient.color,direction.y);
    this.targetFogColor.multiplyScalar(fogLight);
    this.targetSkylineColor.multiplyScalar(fogLight);
    tintSky(this,palette,daylight,zoneFog);
    if(!moonlit){tintSunlightToHorizon(sun.color,this.targetSkylineColor);tintSunlightToHorizon(this.uniforms.uSunTint.value,this.targetSkylineColor);}
    sample.regionalSunColor=sun.color.toArray();
    keepShadowsReadable(ambient.color,direction.y);
    ambient.groundColor.copy(ambient.color).multiplyScalar(.55);
    this.currentDefinition=sample;return sample;
  }
  update(dt){
    this.uniforms.uTime.value+=dt;
    for(const [i,name]of ['clouds','sun','moon','stars'].entries()){if(!this.textureFades.has(name))continue;const t=Math.min(LOAD_FADE_SECONDS,this.textureFades.get(name)+Math.max(0,dt));this.textureFades.set(name,t);this.uniforms.uTextureVisibility.value.setComponent(i,fadeProgress(t));}
    this.uniforms.uRegionalWeight.value=this.regional.update(dt);
    const blend=fogTransitionAmount(dt);
    for(let i=0;i<4;i++)this.uniforms.uBands.value[i].lerp(this.targetBands[i],blend);
    this.uniforms.uCloudTint.value.lerp(this.targetCloudTint,blend);
    this.uniforms.uCloudShade.value.lerp(this.targetCloudShade,blend);
    this.uniforms.uCloudDensity.value=THREE.MathUtils.lerp(this.uniforms.uCloudDensity.value,this.targetCloudDensity,blend);
    this.uniforms.uBands.value[4].lerp(this.targetSkylineColor,blend);
    this.horizonColor.lerp(this.targetFogColor,blend);
    this.scene.fog?.color.copy(this.horizonColor);
  }
  get bytes(){return this.baseBytes+this.regional.bytes;}
  dispose(){this.loadController?.abort();this.controller.abort();this.regional.dispose();this.scene.remove(this.mesh);this.geometry.dispose();this.material.dispose();this.empty.dispose();for(const t of this.textures)t.dispose();}
}
