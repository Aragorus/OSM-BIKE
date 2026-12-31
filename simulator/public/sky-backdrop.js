// Shared by the visible sky and directional water reflections.
export const SKY_BACKDROP_GLSL=`
uniform sampler2D uClouds;
uniform bool uHasClouds;
uniform vec3 uHorizon;
uniform vec3 uBands[5];
uniform vec3 uCloudTint;
uniform vec3 uCloudShade;
uniform float uCloudDensity;
uniform float uRegionalWeight;
uniform vec4 uTextureVisibility;

vec3 skyGradient(float degrees) {
  if(degrees>=30.0)return mix(uBands[1],uBands[0],clamp((degrees-30.0)/60.0,0.0,1.0));
  if(degrees>=15.0)return mix(uBands[2],uBands[1],(degrees-15.0)/15.0);
  if(degrees>=5.0)return mix(uBands[3],uBands[2],(degrees-5.0)/10.0);
  if(degrees>=0.0)return mix(uBands[4],uBands[3],degrees/5.0);
  return mix(uHorizon,uBands[4],clamp((degrees+30.0)/30.0,0.0,1.0));
}

vec4 skyCloud(vec3 direction,float elevation,float time) {
  if(!uHasClouds)return vec4(0.0);
  // Longitude jumps a full turn at atan's branch cut. RepeatWrapping
  // joins the texels but implicit derivatives select the coarsest mip
  // along that meridian. Use the shortest signed angular difference.
  vec2 axis=direction.xz;
  float longitude=dot(axis,axis)>1e-10?atan(axis.y,axis.x)/6.28318530718:0.0;
  vec2 uv=vec2(longitude,1.0-elevation/1.15);
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  dx.x-=round(dx.x);
  dy.x-=round(dy.x);
  uv.x+=fract(time*0.0009);
  vec4 cloud=textureGrad(uClouds,uv,dx,dy);
  float band=smoothstep(0.01,0.12,elevation)*(1.0-smoothstep(0.9,1.2,elevation));
  float light=smoothstep(0.04,0.82,dot(cloud.rgb,vec3(0.2126,0.7152,0.0722)));
  float opacity=clamp(cloud.a*2.0*uCloudDensity,0.0,1.0)*band*uTextureVisibility.x*(1.0-uRegionalWeight);
  return vec4(mix(uCloudShade,uCloudTint,light),opacity);
}
`;
