// WGSL counterparts of water-surface.js. Shared by displacement and shading;
// keep the exact world-space wave coefficients and analytic noise derivatives.
import {G,N} from './gpu-runtime.js';

// WebGPU guarantees at least eight vertex buffers. The original independent
// attributes plus position consume ten. Pack all values into five bindings,
// preserving the existing legacy attributes for the WebGL comparison.
export function packNativeWaterGeometry(geometry){
 if(geometry.attributes.liquidPackedDepth)return;
 const a=geometry.attributes,count=a.position.count;
 const depth=new Float32Array(count*4),flow=new Float32Array(count*4),near=new Float32Array(count*4);
 const get=(name,i,k=0)=>a[name]?.getComponent(i,k)??0;
 for(let i=0;i<count;i++){const o=i*4;
  depth.set([get('liquidDepth',i),get('liquidThickness',i),get('liquidShoreDepth',i),get('liquidFlowGrade',i)],o);
  flow.set([get('liquidFlow',i),get('liquidFlow',i,1),get('liquidShoreGradient',i),get('liquidShoreGradient',i,1)],o);
  near.set([get('liquidNearColor',i),get('liquidNearColor',i,1),get('liquidNearColor',i,2),get('liquidAuthoredTint',i)],o);
 }
 geometry.setAttribute('liquidPackedDepth',new G.BufferAttribute(depth,4));
 geometry.setAttribute('liquidPackedFlow',new G.BufferAttribute(flow,4));
 geometry.setAttribute('liquidPackedNear',new G.BufferAttribute(near,4));
 if(!a.liquidFarColor)geometry.setAttribute('liquidFarColor',new G.BufferAttribute(new Float32Array(count*3),3));
}
let functions;
export function waterNodes(){
 if(functions)return functions;
 const gradient=N.wgslFn(`fn wowWaterGradient(p:vec2<f32>)->vec2<f32>{
  var q=fract(p.xyx*0.1031);q+=vec3<f32>(dot(q,q.yzx+vec3<f32>(33.33)));
  return normalize(fract((q.xx+q.yz)*q.zy)*2.0-vec2<f32>(1.0)+vec2<f32>(0.0001));
 }`);
 const perlin=N.wgslFn(`fn wowWaterPerlin(p:vec2<f32>)->vec3<f32>{
  let i=floor(p);let f=fract(p);let u=f*f*f*(f*(f*6.0-vec2<f32>(15.0))+vec2<f32>(10.0));let du=30.0*f*f*(f-vec2<f32>(1.0))*(f-vec2<f32>(1.0));
  let ga=wowWaterGradient(i);let gb=wowWaterGradient(i+vec2<f32>(1.,0.));let gc=wowWaterGradient(i+vec2<f32>(0.,1.));let gd=wowWaterGradient(i+vec2<f32>(1.));
  let a=dot(ga,f);let b=dot(gb,f-vec2<f32>(1.,0.));let c=dot(gc,f-vec2<f32>(0.,1.));let d=dot(gd,f-vec2<f32>(1.));
  let v=mix(mix(a,b,u.x),mix(c,d,u.x),u.y);let g=mix(mix(ga,gb,u.x),mix(gc,gd,u.x),u.y)+du*vec2<f32>(mix(b-a,d-c,u.y),mix(c-a,d-b,u.x));return vec3<f32>(v,g)*1.41421356;
 }`,[gradient]);
 const hash=N.wgslFn(`fn wowWaterHash(p:vec2<f32>)->f32{return fract(sin(dot(p,vec2<f32>(127.1,311.7)))*43758.5453);}`);
 const noise=N.wgslFn(`fn wowWaterNoise(p:vec2<f32>)->f32{let i=floor(p);var f=fract(p);f=f*f*(vec2<f32>(3.)-2.*f);return mix(mix(wowWaterHash(i),wowWaterHash(i+vec2<f32>(1.,0.)),f.x),mix(wowWaterHash(i+vec2<f32>(0.,1.)),wowWaterHash(i+vec2<f32>(1.)),f.x),f.y);}`,[hash]);
 const noiseSlope=N.wgslFn(`fn wowWaterNoiseSlope(p:vec2<f32>)->vec2<f32>{let i=floor(p);let f=fract(p);let s=f*f*(vec2<f32>(3.)-2.*f);let ds=6.*f*(vec2<f32>(1.)-f);let a=wowWaterHash(i);let b=wowWaterHash(i+vec2<f32>(1.,0.));let c=wowWaterHash(i+vec2<f32>(0.,1.));let d=wowWaterHash(i+vec2<f32>(1.));return ds*vec2<f32>(mix(b-a,d-c,s.y),mix(c-a,d-b,s.x));}`,[hash]);
 const waves=N.wgslFn(`fn wowOceanWaves(p:vec2<f32>,time:f32,depth:f32,depthGradient:vec2<f32>,settings:vec4<f32>,shoreward:f32)->vec3<f32>{
  let height=settings.x;let spacing=max(.01,settings.y);let speed=settings.z;let irregular=settings.w;
  let a=vec2<f32>(.095,.035)/spacing;let b=vec2<f32>(-.045,.145)/spacing;
  let nf=.018/spacing;let mf=.043/spacing;
  var n=wowWaterPerlin(p*nf+vec2<f32>(time*.008,-time*.006)*speed);var m=wowWaterPerlin(p*mf+vec2<f32>(37.2,71.8));n=vec3<f32>(n.x,n.yz*nf);m=vec3<f32>(m.x,m.yz*mf);
  let warp=(n+m*.5)*irregular;
  let ea=1.-irregular*.15+irregular*.15*m.x;let eb=1.-irregular*.15+irregular*.15*n.x;
  let gea=m.yz*irregular*.15;let geb=n.yz*irregular*.15;
  var pa=dot(p,a)+warp.x*3.-time*1.05*speed;var pb=dot(p,b)-warp.x*2.3-time*1.43*speed;
  var gpa=a+warp.yz*3.;var gpb=b-warp.yz*2.3;
  let offshore=vec3<f32>(sin(pa)*ea*.32+sin(pb)*eb*.16,(gpa*cos(pa)*ea+gea*sin(pa))*.32+(gpb*cos(pb)*eb+geb*sin(pb))*.16);
  let ka=1.4/spacing;let kb=2.1/spacing;
  pa=depth*ka+warp.x*2.2+time*1.05*speed;pb=depth*kb-warp.x*1.7+time*1.43*speed;
  gpa=depthGradient*ka+warp.yz*2.2;gpb=depthGradient*kb-warp.yz*1.7;
  let inshore=vec3<f32>(sin(pa)*ea*.32+sin(pb)*eb*.16,(gpa*cos(pa)*ea+gea*sin(pa))*.32+(gpb*cos(pb)*eb+geb*sin(pb))*.16);
  let blend=shoreward*(1.-smoothstep(8.,24.,depth));let t=clamp((depth-8.)/16.,0.,1.);let grad=-6.*t*(1.-t)/16.*shoreward*depthGradient;
  let value=mix(offshore,inshore,blend);return vec3<f32>(value.x,value.yz+(inshore.x-offshore.x)*grad)*(height/.48);
 }`,[perlin]);
 const shore=N.wgslFn(`fn wowWaterShore(p:vec2<f32>,depth:f32,time:f32,breakup:f32,size:f32)->vec3<f32>{
  let q=p/max(.01,size);let n=wowWaterPerlin(q*.13).x;let m=wowWaterPerlin(q*.39+vec2<f32>(27.3,11.7)).x;let coast=n*.7+m*.3;
  let incoming=sin(depth*2.+time*1.05+coast*1.8)*.5+.5;let d=depth-breakup*(.06+.30*(coast*.5+.5)+.08*incoming);
  return vec3<f32>(d,smoothstep(0.,mix(.4,.16,breakup),d),1.+breakup*m*.35);
 }`,[perlin]);
 const chop=N.wgslFn(`fn wowOceanChop(p:vec2<f32>,time:f32,depth:f32,depthGradient:vec2<f32>,shoreward:f32,settings:vec3<f32>)->vec2<f32>{
  let small=p/max(.01,settings.y);let q=small*.72+vec2<f32>(wowWaterNoise(small*.09),wowWaterNoise(small*.09+vec2<f32>(17.)))*3.;
  let shoreDir=-depthGradient/max(.001,length(depthGradient));let dir=mix(vec2<f32>(.21,.08),shoreDir*.23,shoreward*(1.-smoothstep(8.,24.,depth)));
  var ch=wowWaterNoiseSlope(q-dir*time*settings.z)*.15;
  let rot=vec2<f32>(dot(small,vec2<f32>(.8,-.6)),dot(small,vec2<f32>(.6,.8)));
  let fine=wowWaterNoiseSlope(rot*2.1+vec2<f32>(time*.13,-time*.19)*settings.z);
  ch+=vec2<f32>(fine.x*.8+fine.y*.6,-fine.x*.6+fine.y*.8)*.055;return ch*settings.x;
 }`,[noise,noiseSlope]);
 // The footprint is a caller-computed derivative, so the conditional can
 // safely avoid expensive lace sampling outside the coast band.
 const foam=N.wgslFn(`fn wowWaterFoam(uv:vec2<f32>,anchor:vec2<f32>,depth:f32,width:f32,time:f32,softness:f32,footprint:f32,wet:f32,strength:f32,kindScale:f32)->f32{
  if(wet<=.0001){return 0.;}
  let wash=sin(time*1.05+depth/width*8.+wowWaterPerlin(anchor*.15).x*1.4)*.5+.5;
  let fine=1.-smoothstep(.2,.8,footprint*2.03);let coarse=1.-smoothstep(.35,1.2,footprint);
  let detail=(wowWaterPerlin(uv).x*.75+wowWaterPerlin(uv*2.03+vec2<f32>(13.7,41.2)).x*.25*fine)*coarse;
  let coverage=clamp(.5+detail*.5,0.,1.);let lace=mix(smoothstep(.25,.75,coverage),.45+coverage*.45,softness);
  return wet*(.35+wash*.65)*(.55+lace*.45)*strength*kindScale;
 }`,[perlin]);
 functions={perlin,noise,waves,shore,chop,foam};return functions;
}
