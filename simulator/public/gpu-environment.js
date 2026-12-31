import {materialLab} from './gpu-material-stages.js';
import {G,N} from './gpu-runtime.js';
import {waterNodes} from './gpu-water-surface.js';
import {HeightFog} from './height-fog.js?v=0.1.0-alpha.3-outland';
import {HORIZON_HAZE_START,HORIZON_HAZE_END} from './horizon-haze.js?v=0.1.0-alpha.3-outland';
const live=(u,k,fallback=0,type)=>N.uniform(u[k]?.value??fallback,type).onRenderUpdate(()=>u[k]?.value??fallback);
const skyCache=new WeakMap(),waterCache=new WeakMap(),fogCache=new WeakMap();
const oneMinus=x=>N.float(1).sub(x);
function twilight(u,d){const sun=live(u,'uTwilightDirection'),horizontal=d.xz.length().mul(sun.xz.length()).max(.0001),facing=N.dot(d.xz,sun.xz).div(horizontal).clamp(-1,1),toward=facing.mul(.5).add(.5).pow(1.5),horizon=oneMinus(N.smoothstep(.05,.95,d.y.abs()));return N.mix(N.vec3(1),N.mix(N.vec3(.22,.30,.45),N.vec3(1.2,1.02,.82),toward),live(u,'uTwilightStrength').mul(horizon));}
function skyGradient(u,d){const e=d.y.clamp(-1,1).asin().mul(180/Math.PI),band=i=>N.uniform(u.uBands.value[i]).onRenderUpdate(()=>u.uBands.value[i]);let sky=N.mix(live(u,'uHorizon'),band(4),e.add(30).div(30).clamp(0,1));for(const [lo,hi,i] of [[0,5,3],[5,15,2],[15,30,1],[30,90,0]])sky=N.mix(sky,band(i),e.sub(lo).div(hi-lo).clamp(0,1));return sky;}
function horizonColor(u,d){return live(u,'uHorizon').mul(twilight(u,N.vec3(d.x,0,d.z)));}
function horizonHaze(u,color,d){return N.mix(color,horizonColor(u,d),oneMinus(N.smoothstep(HORIZON_HAZE_START,HORIZON_HAZE_END,d.y.clamp(-1,1).asin())));}
export function nativeSkyMaterial(source){
  if(skyCache.has(source))return skyCache.get(source).material;
  const u=source.uniforms,material=new G.MeshBasicNodeMaterial({side:G.BackSide,depthWrite:false,depthTest:true,fog:false,toneMapped:false});
  // Match the sampling type of the streamed textures even before they arrive.
  for(const key of ['uClouds','uSun','uMoon','uStars']){const tex=u[key].value;if(tex.image?.width===1){tex.magFilter=tex.minFilter=G.LinearFilter;tex.needsUpdate=true;}}
  material.name='WOW sky';material.userData.gpuSky=true;
  const d=N.positionLocal.normalize(),e=d.y.clamp(-1,1).asin(),t=twilight(u,d),sun=N.dot(d,live(u,'uSunDirection')).max(0),sunTint=live(u,'uSunTint'),sunVisible=live(u,'uSunVisibility');
  const lon=N.atan(d.z,d.x).div(2*Math.PI),cloudUV0=N.vec2(lon,N.float(1).sub(e.div(1.15))),cloudUV=cloudUV0.add(N.vec2(live(u,'uTime').mul(.0009).fract(),0));
  const grad=v=>N.vec2(v.x.sub(v.x.round()),v.y),cloud=N.texture(u.uClouds.value,cloudUV).grad(grad(cloudUV0.dFdx()),grad(cloudUV0.dFdy())),stars=N.texture(u.uStars.value,d.xz.mul(N.float(3.25).div(d.y.add(1).max(.08))).add(N.vec2(.31,.67)));
  const visible=live(u,'uTextureVisibility'),cloudAlpha=cloud.a.mul(2).mul(live(u,'uCloudDensity')).clamp(0,1).mul(N.smoothstep(.01,.12,e)).mul(oneMinus(N.smoothstep(.9,1.2,e))).mul(visible.x).mul(oneMinus(live(u,'uRegionalWeight'))).mul(live(u,'uHasClouds',false,'bool').toFloat());
  const cloudTint=N.mix(live(u,'uCloudShade'),live(u,'uCloudTint'),N.smoothstep(.04,.82,N.dot(cloud.rgb,N.vec3(.2126,.7152,.0722)))).mul(t);
  const celestial=stars.rgb.pow(1.2).mul(live(u,'uStarVisibility')).mul(visible.w).mul(N.smoothstep(0,.16,e)).mul(1.2).mul(live(u,'uHasStars',false,'bool').toFloat());
  const disc=(direction,scale)=>{const right=N.cross(direction,N.vec3(0,0,1)).normalize(),up=N.cross(direction,right);return N.vec2(N.dot(d,right),N.dot(d,up)).div(scale).add(.5);};
  const sunUV=disc(live(u,'uSunDirection'),.045),sunMap=N.texture(u.uSun.value,sunUV.clamp(0,1)),moonDir=live(u,'uMoonDirection'),moonUV=disc(moonDir,.068),moonMap=N.texture(u.uMoon.value,moonUV.clamp(0,1));
  const sky=N.Fn(()=>{const c=skyGradient(u,d).mul(t).add(sunTint.mul(sunVisible).mul(sun.pow(32).mul(.12).add(sun.pow(420).mul(.46)))).toVar();
    const sunMask=oneMinus(N.smoothstep(.3,.5,sunUV.sub(.5).length())).mul(sunMap.a).mul(sunVisible).mul(visible.y).mul(live(u,'uHasSun',false,'bool').toFloat()).mul(N.step(.00001,sun));c.assign(N.mix(c,sunMap.rgb.mul(sunTint).mul(1.4),sunMask));c.addAssign(celestial);
    const moonFacing=N.dot(d,moonDir).max(0),moonVisibility=live(u,'uMoonVisibility').mul(visible.z).mul(oneMinus(N.smoothstep(.015,.135,cloudAlpha))).mul(live(u,'uHasMoon',false,'bool').toFloat()).mul(N.step(.00001,moonFacing));c.addAssign(N.vec3(.48,.64,1).mul(moonVisibility).mul(.12).mul(moonFacing.pow(200)));c.assign(N.mix(c,moonMap.rgb.mul(1.1),moonMap.a.mul(oneMinus(N.smoothstep(.47,.50,moonUV.sub(.5).length()))).mul(moonVisibility)));c.assign(N.mix(c,cloudTint,cloudAlpha));c.addAssign(sunTint.mul(sunVisible).mul(sun.pow(2200)).mul(1.85));return N.vec4(horizonHaze(u,c,d),1);})();
  material.colorNode=sky;
  source.addEventListener('dispose',()=>{material.dispose();skyCache.delete(source);});skyCache.set(source,{material,cloud,stars,sunMap,moonMap});return material;
}
export function updateNativeSky(source){const data=skyCache.get(source);if(data){data.cloud.value=source.uniforms.uClouds.value;data.stars.value=source.uniforms.uStars.value;data.sunMap.value=source.uniforms.uSun.value;data.moonMap.value=source.uniforms.uMoon.value;}}
// Water in the original renderer computes the outgoing light itself; a lit
// standard material would apply the sun a second time and change the colors.
let emptyWaterCloud;
export function nativeWaterMaterial(source){
  const u=source.uniforms;
  if(!u?.uNear?.value?.isColor||!u.uKind||!source.vertexShader?.includes('liquidThickness'))return null;
  const old=waterCache.get(source);
  if(old){if(old.cloud)old.cloud.value=u.uClouds?.value??emptyWaterCloud;return old.material;}
  const kind=u.uKind.value,ocean=kind===4,river=kind===1,lake=kind===0;
  const material=new G.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:G.DoubleSide});
  material.name='WOW water '+kind;material.userData.gpuWater=true;
  const f=(k,d=0)=>live(u,k,d),{noise,waves,shore,chop,foam:coastFoam}=waterNodes();
  const origin=f('uOrigin',new G.Vector2()),time=f('uTime'),world=N.positionWorld,absolute=world.add(N.vec3(origin.x,0,origin.y)),p0=absolute.xz;
  const packedDepth=N.attribute('liquidPackedDepth','vec4'),packedFlow=N.attribute('liquidPackedFlow','vec4'),packedNear=N.attribute('liquidPackedNear','vec4');
  const thickness=packedDepth.y.max(0),shoreDepth=N.select(thickness.greaterThan(0),thickness,packedDepth.z),gradient=packedFlow.zw;
  const settings=N.vec4(f('uWaveHeight',.44/.9144),f('uWaveSpacing',1),f('uWaveSpeed',1),f('uWaveIrregularity',.8)),shoreward=f('uShorewardWaves',1);
  const dampingT=shoreDepth.sub(.15).div(4.85).clamp(0,1),damping=dampingT.mul(dampingT).mul(N.float(3).sub(dampingT.mul(2))),dampingSlope=dampingT.mul(oneMinus(dampingT)).mul(6/4.85);
  let rise=N.float(0);
  if(ocean){
    const pos=N.attribute('position','vec3'),original=N.modelWorldMatrix.mul(N.vec4(pos,1)).xyz.xz.add(origin);
    const displacement=waves({p:original,time,depth:shoreDepth,depthGradient:gradient,settings,shoreward}).x.mul(damping);
    material.positionNode=pos.add(N.vec3(0,displacement,0));rise=N.varying(displacement);
  }
  const flow0=packedFlow.xy,flow=N.select(flow0.length().greaterThan(.001),flow0.div(flow0.length().max(.001)),N.vec2(0,-1)),across=N.vec2(flow.y.negate(),flow.x),rapid=N.smoothstep(.018,.19,packedDepth.w);
  const p=(river?p0.sub(flow.mul(time).mul(N.mix(1.1,4,rapid)).mul(f('uRiverSpeed',1))):p0).toVar();
  const a=N.dot(p,N.vec2(.31,.17)).add(time.mul(.85)),b=N.dot(p,N.vec2(-.19,.37)).sub(time.mul(.63));
  let normal;
  if(lake){
    const la=N.dot(p,N.vec2(1.7,.35)).sub(time.mul(.22).mul(f('uRippleSpeed',1))).cos(),lb=N.dot(p,N.vec2(-.4,2.1)).add(time.mul(.17).mul(f('uRippleSpeed',1))).cos(),strength=f('uRippleStrength',1);
    normal=N.vec3(la.mul(.01).add(lb.mul(.003)).mul(strength),1,la.mul(.003).sub(lb.mul(.009)).mul(strength)).normalize();
  }else if(river){
    const ripple=N.dot(p,flow).mul(2.4).add(noise({p:p.mul(.12)}).mul(3)).sin(),streak=N.dot(p,across).mul(3.8).add(noise({p:p.mul(.2)}).mul(2)).sin();
    const slope=flow.mul(ripple.mul(.045)).add(across.mul(streak.mul(.025))).mul(f('uRippleStrength',1)).mul(N.mix(1,2.8,rapid));
    const channel=N.cross(world.dFdx(),world.dFdy()).normalize();normal=N.select(channel.y.lessThan(0),channel.negate(),channel).add(N.vec3(slope.x,0,slope.y)).normalize();
  }else if(ocean){
    const swell=waves({p,time,depth:shoreDepth,depthGradient:gradient,settings,shoreward}).toVar();
    const slope=swell.yz.mul(damping).add(gradient.mul(swell.x).mul(dampingSlope)).negate().add(chop({p,time,depth:shoreDepth,depthGradient:gradient,shoreward,settings:N.vec3(f('uChopStrength',1),f('uChopSize',1),f('uChopSpeed',1))}));
    normal=N.vec3(slope.x,1,slope.y).normalize();
  }else{
    const detail=noise({p:p.mul(.65).add(time.mul(.08))}).sub(.5);
    normal=N.vec3(a.cos().mul(.06).sub(b.cos().mul(.035)).add(detail.mul(.06)),1,a.cos().mul(.035).add(b.cos().mul(.065)).sub(detail.mul(.04))).normalize();
  }
  normal=N.select(N.frontFacing,normal,normal.negate()).toVar();
  const view=N.cameraPosition.sub(world).normalize().toVar();
  const deep=packedDepth.x.mul(.65).max(oneMinus(thickness.div(f('uDepthDistance',9).max(.001)).negate().exp())).clamp(0,1).toVar();
  const fresnel=N.float(.03).add(oneMinus(N.dot(normal,view).max(0)).pow(5).mul(.32)).mul(f('uReflection',1)).clamp(0,1).toVar();
  const reflected=N.reflect(view.negate(),normal).toVar(),elevation=reflected.y.clamp(0,1).asin(),d=N.vec3(reflected.x,reflected.y.max(0),reflected.z);
  let reflection=skyGradient(u,d),cloudNode=null;
  if(lake||river||ocean){
    if(!emptyWaterCloud){emptyWaterCloud=new G.DataTexture(new Uint8Array(4),1,1);emptyWaterCloud.minFilter=emptyWaterCloud.magFilter=G.LinearFilter;emptyWaterCloud.needsUpdate=true;}
    const map=u.uClouds?.value??emptyWaterCloud;
    if(map.image?.width===1){map.minFilter=map.magFilter=G.LinearFilter;map.needsUpdate=true;}
    const uv=N.vec2(N.atan(reflected.z,reflected.x).div(2*Math.PI),oneMinus(elevation.div(1.15))),gradientUV=v=>N.vec2(v.x.sub(v.x.round()),v.y);
    cloudNode=N.texture(map,uv.add(N.vec2(f('uSkyTime').mul(.0009).fract(),0))).grad(gradientUV(uv.dFdx()),gradientUV(uv.dFdy()));
    const cloudAlpha=cloudNode.a.mul(2).mul(f('uCloudDensity')).clamp(0,1).mul(N.smoothstep(.01,.12,elevation)).mul(oneMinus(N.smoothstep(.9,1.2,elevation))).mul(f('uTextureVisibility',new G.Vector4()).x).mul(oneMinus(f('uRegionalWeight'))).mul(live(u,'uHasClouds',false,'bool').toFloat());
    const cloudColor=N.mix(f('uCloudShade'),f('uCloudTint'),N.smoothstep(.04,.82,N.dot(cloudNode.rgb,N.vec3(.2126,.7152,.0722))));reflection=N.mix(reflection,cloudColor,cloudAlpha);
  }
  reflection=horizonHaze(u,reflection.mul(twilight(u,reflected)),reflected);
  const authored=packedNear.xyz,nativeTint=f('uUseLiquidColors').max(packedNear.w),useTint=nativeTint.greaterThan(.5).and(N.dot(authored,authored).greaterThan(.00001));
  const near=N.select(useTint,authored,f('uNear')),far=N.select(useTint,N.attribute('liquidFarColor','vec3'),f('uFar'));
  let color=N.mix(near,far,deep).mul(N.mix(1,f('uNativeColorLight',1),nativeTint)).mul(f('uWaterBrightness',1)).mul(noise({p:p.mul(.11)}).sub(.5).mul(lake?.025:.10).add(1));
  color=N.mix(color,reflection,fresnel);const sun=f('uSunDirection'),sparkle=N.smoothstep(0,.12,sun.y).mul(N.dot(N.reflect(sun.negate(),normal),view).max(0).pow(f('uGlitterSharpness',95).mul(ocean?1:2.3158)));
  color=color.add(f('uSun').mul(sparkle).mul(ocean?1.8:.3).mul(f('uSunGlitter',1)));
  // Match the original terrain-anchored shoreline, moving wash and distance-
  // filtered foam. Expensive lace detail is only evaluated in the wet band.
  const foamTime=time.mul(f('uFoamSpeed',1)),width=f('uFoamWidth',1.2).max(.001),size=f('uFoamSize',1).max(.01),softness=f('uFoamSoftness',.75);
  const shoreline=shore({p:p0,depth:shoreDepth.add(rise),time:foamTime,breakup:f('uShoreBreakup',.7),size:f('uShoreSize',1)}).toVar();
  const foamDepth=shoreline.x.max(0),reach=width.mul(shoreline.z),wet=oneMinus(N.smoothstep(reach.mul(.12),reach,foamDepth)).mul(shoreline.y);
  const strength=f('uFoamStrength',.9),foamP=p0.div(size),slopeSquared=N.dot(gradient,gradient),anchor=N.select(slopeSquared.greaterThan(.0001),p0.sub(gradient.mul(shoreDepth).div(slopeSquared.max(.0001))).div(size),foamP),shoreDir=gradient.negate().div(gradient.length().max(.001));
  const foamUV=foamP.mul(N.mix(1.15,.28,softness)).sub(shoreDir.mul(foamTime).mul(.14)),footprint=foamUV.dFdx().length().max(foamUV.dFdy().length()).toVar();
  let foam=coastFoam({uv:foamUV,anchor,depth:foamDepth,width,time:foamTime,softness,footprint,wet,strength,kindScale:N.float(ocean?1:lake?.12:.45)});
  if(river){const turbulence=noise({p:N.vec2(N.dot(p,flow).mul(.74),N.dot(p,across).mul(2.8))}).add(noise({p:p.mul(2.7)}).mul(.32));foam=foam.max(rapid.mul(N.smoothstep(.72,1.04,turbulence)).mul(.56).mul(strength));}
  foam=foam.mul(oneMinus(N.smoothstep(690,980,world.xz.sub(N.cameraPosition.xz).length().mul(.9144))));
  const sky=f('uSky'),white=N.mix(sky,N.vec3(sky.x.max(sky.y.max(sky.z))),.65).mul(1.8).add(f('uSun').mul(sun.y.max(0)).mul(.1));
  color=N.mix(color,white,foam.clamp(0,1));
  let alpha=N.mix(N.mix(f('uShallowAlpha',.8),f('uDeepAlpha',.98),deep),1,fresnel).mul(shoreline.y);
  if(kind===2){color=N.mix(N.vec3(.22,.015,.002),N.vec3(1.5,.32,.015),a.add(b.sin().mul(1.2)).sin().mul(.5).add(.5).pow(3));alpha=N.float(1);}
  if(kind===3){color=N.mix(N.vec3(.10,.19,.015),N.vec3(.23,.39,.04),a.sin().mul(b.sin()).mul(.5).add(.5));alpha=alpha.max(.85);}
  alpha=alpha.mul(f('uLoadVisibility',1));
  const fogRange=f('uFogRange',new G.Vector2(300,460)),distance=N.select(fogRange.x.lessThan(0),world.xz.sub(N.cameraPosition.xz).length(),N.positionView.z.negate()),edgeFog=N.smoothstep(fogRange.x.abs(),fogRange.y,distance);
  alpha=N.mix(alpha,1,edgeFog);
  if((lake||river)&&u.uRenderMetres){const range=f('uRenderMetres');alpha=alpha.mul(oneMinus(N.smoothstep(range.mul(.7),range,p0.mul(.9144).sub(f('uRangeCentre')).length())));}
  material.colorNode=N.vec4(color,1);material.opacityNode=alpha;
  source.addEventListener('dispose',()=>{material.dispose();waterCache.delete(source);});waterCache.set(source,{material,cloud:cloudNode});return material;
}
// Use the very same CPU height/mist volume profile as DirectionalFog. The
// GPU evaluates the original optical-depth integral rather than axial fog.
export class NativeDirectionalFog{
  constructor(scene,camera,sky){this.heightFog=new HeightFog();this.scene=scene;this.camera=camera;this.sky=sky;fogCache.set(scene,this);if(materialLab.has(3))this.bind();}
  bind(){const scene=this.scene,u=this.sky,profile=this.heightFog.uniforms;
    const near=N.uniform(0).onRenderUpdate(()=>scene.fog?.near??0),far=N.uniform(460).onRenderUpdate(()=>scene.fog?.far??460),streamFar=N.uniform(460).onRenderUpdate(()=>scene.fog?.streamFar??this.camera.far),ray=N.positionWorld.sub(N.cameraPosition),reach=ray.length(),dir=ray.div(reach.max(.001)),distance=N.select(near.lessThan(0),ray.xz.length(),N.positionView.z.negate());
    const edge=N.smoothstep(near.abs(),far.max(near.abs().add(1)),distance),stream=N.smoothstep(streamFar.mul(.84),streamFar.max(1),distance),h=live(profile,'uHeightFog'),count=live(profile,'uMistCount',0,'int'),centers=N.uniformArray(profile.uMistCenterRadius.value,'vec4'),shapes=N.uniformArray(profile.uMistHeightDensity.value,'vec2');
    const fogFactor=N.Fn(()=>{const fog=edge.toVar();N.If(h.x.greaterThan(0).and(reach.greaterThan(.001)).and(edge.lessThan(1)),()=>{const from=N.cameraPosition.y.sub(h.z).div(h.y.max(.001)),to=from.add(ray.y.div(h.y.max(.001))),lo=from.min(to),hi=from.max(to),span=hi.sub(lo),avg=N.select(hi.lessThanEqual(0),N.float(1),N.select(span.lessThan(.001),lo.max(0).negate().exp(),lo.negate().max(0).add(lo.max(0).negate().exp()).sub(hi.negate().exp()).div(span.max(.001))));const optical=reach.mul(h.x).mul(avg.add(.12)).toVar();
      N.Loop(4,({i})=>{N.If(i.lessThan(count),()=>{const volume=centers.element(i),shape=shapes.element(i),axes=N.vec3(volume.w,shape.x,volume.w).max(.001),origin=N.cameraPosition.sub(volume.xyz).div(axes),direction=dir.div(axes),a=N.dot(direction,direction).max(1e-8),mid=N.dot(origin,direction).negate().div(a),nearest=origin.add(direction.mul(mid)),crest=N.float(1).sub(N.dot(nearest,nearest)),half=crest.max(0).div(a).sqrt(),t0=half.negate().max(mid.negate()),t1=half.min(reach.sub(mid));N.If(crest.greaterThan(0).and(t1.greaterThan(t0)),()=>{optical.addAssign(shape.y.mul(t1.sub(t0)).mul(crest.sub(a.mul(t1.mul(t1).add(t1.mul(t0)).add(t0.mul(t0))).div(3)).max(0)));});});});fog.assign(N.float(1).sub(oneMinus(edge).mul(optical.negate().exp())));});return fog.max(stream);})();
    const color=N.mix(horizonColor(u,dir),horizonHaze(u,skyGradient(u,dir).mul(twilight(u,dir)),dir),stream);scene.fogNode=N.fog(color,fogFactor);
  }
  dispose(){fogCache.delete(this.scene);this.scene.fogNode=null;}
}
export function nativeFog(scene){if(!scene.fog?.isFog||fogCache.has(scene))return;const f=scene.fog,color=N.uniform(f.color).onRenderUpdate(()=>scene.fog.color),near=N.uniform(Math.abs(f.near)).onRenderUpdate(()=>Math.abs(scene.fog.near)),far=N.uniform(f.far).onRenderUpdate(()=>Math.abs(scene.fog.far));scene.fogNode=N.fog(color,N.smoothstep(near,far.max(near.add(1)),N.positionWorld.xz.sub(N.cameraPosition.xz).length()));fogCache.set(scene,scene.fogNode);}
