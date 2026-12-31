// Shared by the surface vertex/fragment programs and the GPU movement checks.
// Quintic gradient Perlin noise returns value and analytic x/z derivatives.
export const WATER_SURFACE_GLSL=`
uniform float uWaveHeight;uniform float uWaveSpacing;uniform float uWaveSpeed;
uniform float uWaveIrregularity;uniform float uShorewardWaves;
uniform float uShoreBreakup;uniform float uShoreSize;
vec2 waterGradient(vec2 p){
  vec3 q=fract(vec3(p.xyx)*0.1031);q+=dot(q,q.yzx+33.33);
  vec2 g=fract((q.xx+q.yz)*q.zy)*2.0-1.0;return normalize(g+vec2(0.0001));
}
vec3 waterPerlin(vec2 p){
  vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.0-15.0)+10.0),du=30.0*f*f*(f-1.0)*(f-1.0);
  vec2 ga=waterGradient(i),gb=waterGradient(i+vec2(1,0)),gc=waterGradient(i+vec2(0,1)),gd=waterGradient(i+vec2(1,1));
  float a=dot(ga,f),b=dot(gb,f-vec2(1,0)),c=dot(gc,f-vec2(0,1)),d=dot(gd,f-vec2(1,1));
  float value=mix(mix(a,b,u.x),mix(c,d,u.x),u.y);
  vec2 gradient=mix(mix(ga,gb,u.x),mix(gc,gd,u.x),u.y)+du*vec2(mix(b-a,d-c,u.y),mix(c-a,d-b,u.x));
  return vec3(value,gradient)*1.41421356;
}
float waterShoreInfluence(float depth,vec2 depthGradient){
  // Blend by the continuous depth field, not per-tile slope estimates. Shared
  // vertices must have identical heights even if their one-sided slopes differ.
  return uShorewardWaves*(1.0-smoothstep(8.0,24.0,depth));
}
vec2 waterSwellDamping(float depth){float t=clamp((depth-0.15)/4.85,0.0,1.0);return vec2(t*t*(3.0-2.0*t),6.0*t*(1.0-t)/4.85);}
vec3 oceanWaves(vec2 p,float time,float depth,vec2 depthGradient){
  vec2 a=vec2(0.095,0.035)/uWaveSpacing,b=vec2(-0.045,0.145)/uWaveSpacing;
  float nf=0.018/uWaveSpacing,mf=0.043/uWaveSpacing;
  vec3 n=waterPerlin(p*nf+vec2(time*0.008,-time*0.006)*uWaveSpeed),m=waterPerlin(p*mf+vec2(37.2,71.8));
  n.yz*=nf;m.yz*=mf;
  vec3 warp=(n+m*0.5)*uWaveIrregularity;
  float ea=1.0-uWaveIrregularity*0.15+uWaveIrregularity*0.15*m.x,eb=1.0-uWaveIrregularity*0.15+uWaveIrregularity*0.15*n.x;
  vec2 gea=m.yz*uWaveIrregularity*0.15,geb=n.yz*uWaveIrregularity*0.15;
  float pa=dot(p,a)+warp.x*3.0-time*1.05*uWaveSpeed,pb=dot(p,b)-warp.x*2.3-time*1.43*uWaveSpeed;
  vec2 gpa=a+warp.yz*3.0,gpb=b-warp.yz*2.3;
  vec3 offshore=vec3(sin(pa)*ea*0.32+sin(pb)*eb*0.16,(gpa*cos(pa)*ea+gea*sin(pa))*0.32+(gpb*cos(pb)*eb+geb*sin(pb))*0.16);
  // Depth increases offshore. Positive time in this phase moves each crest
  // toward decreasing depth, wrapping around local beach contours.
  float ka=1.4/uWaveSpacing,kb=2.1/uWaveSpacing;
  pa=depth*ka+warp.x*2.2+time*1.05*uWaveSpeed;pb=depth*kb-warp.x*1.7+time*1.43*uWaveSpeed;
  gpa=depthGradient*ka+warp.yz*2.2;gpb=depthGradient*kb-warp.yz*1.7;
  vec3 inshore=vec3(sin(pa)*ea*0.32+sin(pb)*eb*0.16,(gpa*cos(pa)*ea+gea*sin(pa))*0.32+(gpb*cos(pb)*eb+geb*sin(pb))*0.16);
  float blend=waterShoreInfluence(depth,depthGradient),t=clamp((depth-8.0)/16.0,0.0,1.0);
  vec2 blendGradient=-6.0*t*(1.0-t)/16.0*uShorewardWaves*depthGradient;
  vec3 result=mix(offshore,inshore,blend);result.yz+=(inshore.x-offshore.x)*blendGradient;
  return result*(uWaveHeight/0.48);
}
// x: signed depth after shoreline breakup; y: soft wet mask; z: foam reach.
vec3 waterShore(vec2 p,float depth,float time){
  vec2 q=p/uShoreSize;
  float n=waterPerlin(q*0.13).x,m=waterPerlin(q*0.39+vec2(27.3,11.7)).x;
  float coast=n*0.7+m*0.3;
  float incoming=sin(depth*2.0+time*1.05+coast*1.8)*0.5+0.5;
  float indentation=uShoreBreakup*(0.06+0.30*(coast*0.5+0.5)+0.08*incoming);
  float d=depth-indentation;
  return vec3(d,smoothstep(0.0,mix(0.4,0.16,uShoreBreakup),d),1.0+uShoreBreakup*m*0.35);
}
float waterFoamWash(vec2 p,float depth,float width,float time){return sin(time*1.05+max(0.0,depth)/width*8.0+waterPerlin(p*0.15).x*1.4)*0.5+0.5;}
`;
