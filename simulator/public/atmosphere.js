import {BLOOM_SAFETY_GLSL,guardBloomPass} from './bloom-safety.js?v=0.1.0-alpha.3-outland';
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {UnrealBloomPass} from './vendor/UnrealBloomPass.js?v=0.1.0-alpha.3-outland';
import {MotionBlurExclusion} from './motion-blur-exclusion.js?v=ride-balance1';
import {CameraMotionBlur,CAMERA_MOTION_BLUR_GLSL} from './camera-motion-blur.js?v=ride-balance1';
import {BLOOM_DEFAULTS} from './render-settings.js?v=motionblur1';
import {advanceWorldTime,SUNRISE_MINUTE,sunDirectionAt} from './world-clock.js?v=real-time-shadows1';
import {tintSunlightToHorizon} from './sky.js?v=ride-balance1';

const horizonColor=new THREE.Color('#ffad54');
const daylightColor=new THREE.Color('#ffffff');
// Translate five real seconds into elevation so the fade follows the clock rate.
const fadeAltitude=THREE.MathUtils.radToDeg(Math.asin(sunDirectionAt(advanceWorldTime(SUNRISE_MINUTE,5))[1]));
const daylightAltitude=50;
const daylightIntensity=.10;
const volumetricBrightness=1.2;

export function volumetricSunProfile(elevation){
  const aboveHorizon=THREE.MathUtils.smoothstep(elevation,0,fadeAltitude);
  const daylight=THREE.MathUtils.clamp(elevation/daylightAltitude,0,1);
  const warmth=1-daylight;
  const falloff=THREE.MathUtils.clamp((elevation-fadeAltitude)/(daylightAltitude-fadeAltitude),0,1);
  const intensity=THREE.MathUtils.lerp(daylightIntensity,1,(1-falloff)**3);
  return {intensity:aboveHorizon*intensity,neutralColor:1-warmth**2};
}
export function volumetricLightColor(profile,sky,target=new THREE.Color()){
  target.copy(horizonColor).lerp(daylightColor,profile.neutralColor);
  if(sky?.currentDefinition&&sky.targetSkylineColor)tintSunlightToHorizon(target,sky.targetSkylineColor);
  return target;
}

const BLOOM_MASK_LIMIT=32;
const bloomMaskShader=`
  uniform sampler2D bloomWorldDepth;
  uniform mat4 bloomInverseViewProjection;
  uniform vec4 bloomMaskSpheres[32];
  uniform int bloomMaskCount;
  float bloomKeep(vec2 uv){
    if(bloomMaskCount==0)return 1.0;
    float depth=texture2D(bloomWorldDepth,uv).r;
    if(depth>=0.999999)return 1.0;
    vec4 world=bloomInverseViewProjection*vec4(uv*2.0-1.0,depth*2.0-1.0,1.0);
    if(abs(world.w)<0.000001)return 1.0;
    vec3 point=world.xyz/world.w;float keep=1.0;
    for(int i=0;i<32;i++){
      if(i>=bloomMaskCount)break;
      vec4 sphere=bloomMaskSpheres[i];
      if(!(sphere.w>0.0001))continue;
      keep=min(keep,smoothstep(sphere.w*0.85,sphere.w,length(point-sphere.xyz)));
    }
    return keep;
  }
`;

const fullscreenVertex=`
  varying vec2 vUv;
  void main(){
    vUv=uv;
    gl_Position=vec4(position.xy,0.0,1.0);
  }
`;

const lightFragment=`
  varying vec2 vUv;
  uniform sampler2D worldDepth;
  uniform vec3 canopyColor;
  uniform float canopyIntensity;
  uniform sampler2D canopyDepth;
  uniform mat4 canopyMatrix;
  uniform sampler2D terrainDepth;
  uniform mat4 terrainMatrix;
  uniform bool hasTerrain;
  uniform mat4 inverseViewProjection;
  uniform vec3 eyePosition;
  uniform vec3 sunDirection;
  #include <packing>

  float terrainVisibility(vec4 point){
    if(!hasTerrain)return 1.0;
    vec3 coord=(terrainMatrix*point).xyz;
    vec3 edge=min(coord,1.0-coord);
    if(min(edge.x,min(edge.y,edge.z))<=0.0)return 1.0;
    return step(coord.z-0.00001,texture2D(terrainDepth,coord.xy).r);
  }

  float canopyScattering(vec2 uv){
    float depth=texture2D(worldDepth,uv).r;
    vec4 endpoint=inverseViewProjection*vec4(uv*2.0-1.0,depth*2.0-1.0,1.0);
    vec3 offset=endpoint.xyz/endpoint.w-eyePosition;
    float spacing=min(length(offset),58.0)/24.0;
    vec3 ray=normalize(offset);
    float phase=0.32+0.68*pow(max(dot(ray,sunDirection),0.0),3.0);
    // Offset the samples across pixels to soften bands from discrete ray steps.
    float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
    float litAir=0.0;
    for(int i=0;i<24;i++){
      float travel=(float(i)+0.2+jitter*0.6)*spacing;
      vec4 point=vec4(eyePosition+ray*travel,1.0);
      vec4 shadow=canopyMatrix*point;
      vec3 coord=shadow.xyz/shadow.w;
      vec3 edge=min(coord,1.0-coord);
      float coverage=smoothstep(0.0,0.06,min(edge.x,min(edge.y,edge.z)));
      if(coverage>0.0){
        float blocker=unpackRGBAToDepth(texture2D(canopyDepth,coord.xy));
        float visible=step(coord.z-0.00035,blocker);
        litAir+=coverage*visible*terrainVisibility(point)*exp(-travel*0.026);
      }
    }
    return phase*litAir*spacing*0.0044;
  }

  void main(){
    gl_FragColor=vec4(canopyColor*canopyIntensity*canopyScattering(vUv),1.0);
  }
`;

const compositeFragment=`
  ${BLOOM_SAFETY_GLSL}
  varying vec2 vUv;
  uniform sampler2D worldColor;
  uniform sampler2D lightColor;
  uniform sampler2D bloomColor;
  uniform bool hasCanopy;
  uniform bool hasBloom;
  uniform float grainStrength;
  uniform float grainPhase;
  // Screen-space monochrome grain. Hash integer pixels without texture reads.
  float filmNoise(vec2 pixel){
    vec3 p=fract(vec3(pixel,grainPhase)*vec3(0.1031,0.1030,0.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z)-0.5;
  }
  vec3 sceneColor(vec2 uv){
    vec3 color=texture2D(worldColor,uv).rgb;
    if(hasCanopy)color+=finiteBloomLight(texture2D(lightColor,uv).rgb);
    if(hasBloom)color+=finiteBloomLight(texture2D(bloomColor,uv).rgb);
    return color;
  }
  ${CAMERA_MOTION_BLUR_GLSL}
  void main(){
    vec3 color=cameraMotionColor(vUv);
    gl_FragColor=vec4(color,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    if(grainStrength>0.0){
      vec3 rgb=gl_FragColor.rgb;
      float luma=clamp(dot(rgb,vec3(0.2126,0.7152,0.0722)),0.0,1.0);
      float weight=4.0*luma*(1.0-luma);
      float noise=filmNoise(floor(gl_FragCoord.xy))*grainStrength*weight;
      gl_FragColor.rgb=clamp(rgb+vec3(noise),0.0,1.0);
    }
  }
`;

function fullscreenMaterial(fragmentShader,uniforms,toneMapped){
  return new THREE.ShaderMaterial({
    vertexShader:fullscreenVertex,fragmentShader,uniforms,toneMapped,
    depthWrite:false,depthTest:false
  });
}

// Terrain depth is sampled by the fog pass only. Putting it into the
// surface shadow maps would reintroduce self-shadowing on grazing slopes.
class TerrainOcclusion{
  constructor(){
    const depthTexture=new THREE.DepthTexture(1024,1024,THREE.UnsignedIntType);
    this.target=new THREE.WebGLRenderTarget(1024,1024,{depthTexture});
    this.scene=new THREE.Scene();
    this.material=new THREE.MeshDepthMaterial({side:THREE.DoubleSide,colorWrite:false});
    this.meshes=new Map();
    this.matrix=new THREE.Matrix4();
    this.valid=false;
  }

  render(renderer,shadow,receivers){
    const terrain=new Set();
    let dirty=!this.valid||!this.matrix.equals(shadow.matrix);
    for(const source of receivers){
      if(source.userData.shadowCategory!=='terrain'||!source.parent)continue;
      terrain.add(source);
      let mesh=this.meshes.get(source);
      if(!mesh){
        mesh=new THREE.Mesh(source.geometry,this.material);
        mesh.matrixAutoUpdate=false;
        this.meshes.set(source,mesh);
        this.scene.add(mesh);
        dirty=true;
      }
      if(!mesh.matrix.equals(source.matrixWorld)){
        mesh.matrix.copy(source.matrixWorld);
        mesh.matrixWorldNeedsUpdate=true;
        dirty=true;
      }
    }
    for(const [source,mesh] of this.meshes){
      if(terrain.has(source))continue;
      this.scene.remove(mesh);
      this.meshes.delete(source);
      dirty=true;
    }
    if(!terrain.size){this.valid=false;return false;}
    if(dirty){
      renderer.setRenderTarget(this.target);
      renderer.clear(false,true,false);
      renderer.render(this.scene,shadow.camera);
      this.matrix.copy(shadow.matrix);
      this.valid=true;
    }
    return true;
  }

  dispose(){
    this.scene.clear();
    this.meshes.clear();
    this.material.dispose();
    this.target.dispose();
  }
}

export class Atmosphere{
  constructor(renderer,{hdr=renderer.extensions.has('EXT_color_buffer_float')}={}){
    this.renderer=renderer;
    this.hdr=hdr;
    const type=hdr?THREE.HalfFloatType:THREE.UnsignedByteType;
    this.size=new THREE.Vector2();
    this.camera=new THREE.OrthographicCamera();
    const depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
    depthTexture.minFilter=depthTexture.magFilter=THREE.NearestFilter;
    this.world=new THREE.WebGLRenderTarget(1,1,{
      type,depthTexture,samples:0
    });
    this.light=new THREE.WebGLRenderTarget(1,1,{type,depthBuffer:false});
    this.terrainOcclusion=new TerrainOcclusion();
    this.bloomPass=new UnrealBloomPass(new THREE.Vector2(1,1),
      BLOOM_DEFAULTS.bloomStrength,BLOOM_DEFAULTS.bloomRadius,BLOOM_DEFAULTS.bloomThreshold,type);
    guardBloomPass(this.bloomPass);
    this.bloomMask={
      bloomWorldDepth:{value:depthTexture},bloomInverseViewProjection:{value:new THREE.Matrix4()},
      bloomMaskSpheres:{value:Array.from({length:BLOOM_MASK_LIMIT},()=>new THREE.Vector4())},bloomMaskCount:{value:0}
    };
    Object.assign(this.bloomPass.highPassUniforms,this.bloomMask);
    const extraction=this.bloomPass.materialHighPassFilter;
    extraction.fragmentShader=extraction.fragmentShader.replace('varying vec2 vUv;', 'varying vec2 vUv;'+bloomMaskShader).replace(
      'gl_FragColor = mix( outputColor, texel, alpha );',
      'gl_FragColor = mix( outputColor, texel, alpha ) * bloomKeep(vUv);');
    this.bloomResolution=new THREE.Vector2();
    this.lighting=fullscreenMaterial(lightFragment,{
      worldDepth:{value:depthTexture},
      canopyColor:{value:new THREE.Color()},canopyIntensity:{value:0},
      canopyDepth:{value:null},canopyMatrix:{value:new THREE.Matrix4()},
      terrainDepth:{value:this.terrainOcclusion.target.depthTexture},
      terrainMatrix:{value:this.terrainOcclusion.matrix},hasTerrain:{value:false},
      inverseViewProjection:{value:new THREE.Matrix4()},
      eyePosition:{value:new THREE.Vector3()},sunDirection:{value:new THREE.Vector3()}
    },false);
    this.motionBlur=new CameraMotionBlur();
    this.motionExclusion=new MotionBlurExclusion(renderer,depthTexture);
    this.composite=fullscreenMaterial(compositeFragment,{
      ...this.motionBlur.uniforms,motionDepth:{value:depthTexture},motionHasExclusion:{value:false},motionExclusionMask:{value:null},
      grainStrength:{value:0},grainPhase:{value:0},
      worldColor:{value:this.world.texture},lightColor:{value:this.light.texture},
      bloomColor:{value:this.bloomPass.bloomTexture},hasBloom:{value:false},hasCanopy:{value:false}
    },true);
    this.geometry=new THREE.PlaneGeometry(2,2);
    this.quad=new THREE.Mesh(this.geometry,this.lighting);
    this.quad.frustumCulled=false;
    this.scene=new THREE.Scene();
    this.scene.add(this.quad);
  }

  render(camera,sky,settings,drawWorld,shadows,lamps,{now=performance.now(),cutKey=null,protectedRoots=[]}={}){
    const strength=settings.bloomStrength??BLOOM_DEFAULTS.bloomStrength;
    const bloomEnabled=settings.bloom&&strength>0;
    const sunDirection=sky?.uniforms.uSunDirection.value;
    const profile=settings.canopyShafts&&shadows?.enabled&&sunDirection
      ?volumetricSunProfile(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(sunDirection.y,-1,1))))
      :null;
    const canopyEnabled=profile?.intensity>.0001;
    const renderer=this.renderer,exposure=renderer.toneMappingExposure,target=renderer.getRenderTarget();
    if(settings.bloom)renderer.toneMappingExposure=(settings.bloomExposure??BLOOM_DEFAULTS.bloomExposure)**4;
    try{
      const samples=Math.min(settings.antiAliasing??2,renderer.capabilities.maxSamples??0);
      if(this.world.samples!==samples){this.world.dispose();this.world.samples=samples;}
      const grain=settings.filmGrain??0;
      const motionIntensity=settings.motionBlur?(settings.motionBlurIntensity??50):0;
      if(!motionIntensity){this.motionBlur.reset();if(this.motionExclusion.target)this.motionExclusion.dispose();}
      if(!grain&&!bloomEnabled&&!canopyEnabled&&!samples&&!motionIntensity){drawWorld();return;}
      const uniforms=this.lighting.uniforms,composite=this.composite.uniforms;
      // Match a film cadence independently of the display refresh rate.
      composite.grainStrength.value=grain*(0.24/100);
      composite.grainPhase.value=grain?Math.floor(performance.now()*0.024)%4096:0;
      const {x:width,y:height}=renderer.getDrawingBufferSize(this.size);
      this.world.setSize(width,height);
      renderer.setRenderTarget(this.world);
      drawWorld();
      this.motionBlur.update(camera,now,motionIntensity,width,height,cutKey);
      composite.motionHasExclusion.value=this.motionBlur.uniforms.motionExposure.value>0&&this.motionExclusion.render(camera,protectedRoots,width,height,samples);
      composite.motionExclusionMask.value=this.motionExclusion.target?.texture??null;

      composite.hasBloom.value=Boolean(bloomEnabled);
      if(bloomEnabled){
        const bloomWidth=Math.max(1,Math.ceil(width/2)),bloomHeight=Math.max(1,Math.ceil(height/2));
        if(this.bloomResolution.x!==bloomWidth||this.bloomResolution.y!==bloomHeight){
          this.bloomResolution.set(bloomWidth,bloomHeight);
          this.bloomPass.setSize(bloomWidth,bloomHeight);
        }
        // Exclude lantern glass and the surfaces reached by lamp spill using
        // the existing world depth. The world, lights and sky render only once.
        const masks=lamps?.bloomMasks||[];
        this.bloomMask.bloomMaskCount.value=Math.min(BLOOM_MASK_LIMIT,masks.length);
        this.bloomMask.bloomInverseViewProjection.value.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse);
        for(let i=0;i<this.bloomMask.bloomMaskCount.value;i++){
          const {point,radius}=masks[i];this.bloomMask.bloomMaskSpheres.value[i].set(point.x,point.y,point.z,radius);
        }
        this.bloomPass.threshold=settings.bloomThreshold??BLOOM_DEFAULTS.bloomThreshold;
        this.bloomPass.strength=strength;
        this.bloomPass.radius=settings.bloomRadius??BLOOM_DEFAULTS.bloomRadius;
        this.bloomPass.render(renderer,null,this.world,0,false,false);
      }

      const shadow=canopyEnabled?shadows.light.shadow:null;
      composite.hasCanopy.value=Boolean(shadow?.map);
      if(shadow?.map){
        const terrainShadow=shadows.farLight?.shadow;
        uniforms.hasTerrain.value=Boolean(terrainShadow?.map&&
          this.terrainOcclusion.render(renderer,terrainShadow,shadows.receivers));
        this.light.setSize(Math.max(1,Math.ceil(width/3)),Math.max(1,Math.ceil(height/3)));
        volumetricLightColor(profile,sky,uniforms.canopyColor.value);
        uniforms.canopyIntensity.value=profile.intensity*volumetricBrightness;
        uniforms.canopyDepth.value=shadow.map.texture;
        uniforms.canopyMatrix.value.copy(shadow.matrix);
        uniforms.inverseViewProjection.value.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse);
        uniforms.eyePosition.value.setFromMatrixPosition(camera.matrixWorld);
        uniforms.sunDirection.value.copy(sunDirection);
        renderer.setRenderTarget(this.light);
        this.quad.material=this.lighting;
        renderer.render(this.scene,this.camera);
      }else uniforms.canopyDepth.value=null;
      renderer.setRenderTarget(target);
      this.quad.material=this.composite;
      renderer.render(this.scene,this.camera);
    }finally{renderer.toneMappingExposure=exposure;renderer.setRenderTarget(target);}
  }

  dispose(){
    this.motionExclusion.dispose();
    this.world.dispose();
    this.light.dispose();
    this.terrainOcclusion.dispose();
    this.bloomPass.dispose();
    this.geometry.dispose();
    this.lighting.dispose();
    this.composite.dispose();
  }
}
