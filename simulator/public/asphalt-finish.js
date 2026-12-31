// Satellite data is display RGB; alpha carries vegetation presence, not opacity.
// Clamp unreliable bright shadows/green/water spill and keep the original asphalt grain.
export const asphaltTintGLSL=`
float asphaltConfidence(vec4 photo,float fade){
  float y=dot(photo.rgb,vec3(.30,.55,.15));
  float presence=clamp((photo.a*255.-1.)/254.,0.,1.);
  float chroma=max(max(photo.r,photo.g),photo.b)-min(min(photo.r,photo.g),photo.b);
  return fade*smoothstep(0.,1./255.,photo.a)*(1.-smoothstep(.12,.54,presence))
    *smoothstep(.065,.15,y)*(1.-smoothstep(.82,.98,y))*(1.-smoothstep(.12,.28,chroma));
}
vec3 asphaltTint(vec4 photo,float fade){
  float y=dot(photo.rgb,vec3(.30,.55,.15));
  float confidence=asphaltConfidence(photo,fade);
  // Photo luminance is sRGB while the atlas is sampled in linear light.
  // Aged sun-bleached roads need considerably more range than +/- 65%.
  float brightness=clamp(pow(max(y,.065)/.29,2.1),.58,5.6);
  vec3 pigment=mix(vec3(1.),clamp(photo.rgb/max(y,.065),vec3(.83),vec3(1.17)),.45);
  return mix(vec3(1.16),brightness*pigment,confidence);
}
vec3 gravelTint(vec4 photo,float fade){
  float y=dot(photo.rgb,vec3(.30,.55,.15));
  float presence=clamp((photo.a*255.-1.)/254.,0.,1.);
  float confidence=fade*smoothstep(0.,1./255.,photo.a)*(1.-smoothstep(.20,.65,presence))
    *smoothstep(.065,.17,y)*(1.-smoothstep(.76,.91,y))*(1.-smoothstep(.025,.11,photo.b-photo.r));
  float brightness=clamp(pow(max(y,.065)/.46,1.05),.66,1.55);
  vec3 pigment=clamp(photo.rgb/max(y,.065),vec3(.67),vec3(1.38));
  return mix(vec3(1.),brightness*pigment,.85*confidence);
}
// Calibrate the darker brown source textures toward sun-bleached, pale
// beige gravel. Preserve each texel's contrast and local satellite evidence.
vec3 gravelColour(vec3 surface,vec4 photo,float fade,float layer){
  vec3 tinted=surface*gravelTint(photo,fade);
  float luminance=dot(tinted,vec3(.30,.55,.15));
  vec3 golden=luminance*vec3(1.12,1.04,.72);
  float gain=layer<17.5?1.18:layer<18.5?1.45:layer<19.5?2.80:2.30;
  return mix(tinted,golden,.76)*gain;
}
// Lift only intact binder/aggregate. Condition is categorical and determines
// the probability and local extent of damage, not just crack opacity.
const float asphaltBaseLift=1.40;
float asphaltHash(vec2 p){
  vec3 q=fract(vec3(p.xyx)*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float asphaltNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(asphaltHash(i),asphaltHash(i+vec2(1.,0.)),f.x),
    mix(asphaltHash(i+vec2(0.,1.)),asphaltHash(i+1.),f.x),f.y);
}
// Staggered repeat projections, not mirrored tiles. Three diagonal phase
// offsets ensure that at least one projection is clear of any texture seam.
// The third sample is needed only where the first two seam fades intersect.
// All three rotations have determinant +1: no reflected stone silhouettes.
const mat2 gravelRotation=mat2(.9659258,.2588190,-.2588190,.9659258);
vec2 gravelGrid(vec2 xz,float period){return gravelRotation*xz/period+vec2(.273,.619);}
float gravelSeam(vec2 q){
  vec2 f=fract(q),edge=min(f,1.-f);
  return min(edge.x,edge.y);
}
vec3 gravelWeights(vec2 xz,float period){
  vec2 q=gravelGrid(xz,period);
  float a=smoothstep(.018,.105,gravelSeam(q));
  float b=smoothstep(.018,.105,gravelSeam(q+vec2(1./3.)));
  float w=smoothstep(.29,.71,asphaltNoise(xz/(period*1.35)+vec2(23.,71.)));
  // Sum is exactly one, even when both principal projections cross a seam.
  return vec3(a*(1.-w*b),b*(1.-(1.-w)*a),(1.-a)*(1.-b));
}
void gravelCoordinates(int variant,vec2 xz,vec2 dx,vec2 dy,float period,out vec2 uv,out vec2 du,out vec2 dv,out vec3 uAxis,out vec3 vAxis){
  mat2 orient=variant==0?mat2(1.,0.,0.,1.):variant==1?mat2(0.,1.,-1.,0.):mat2(-1.,0.,0.,-1.);
  mat2 r=orient*gravelRotation;
  uv=orient*(gravelGrid(xz,period)+vec2(float(variant)/3.));
  du=r*dx/period;dv=r*dy/period;
  uAxis=vec3(r[0].x,0.,r[1].x);vAxis=vec3(r[0].y,0.,r[1].y);
}
vec3 gravelProjection(highp sampler2DArray layers,int variant,vec2 xz,vec2 dx,vec2 dy,float period,float layer){
  vec2 uv,du,dv;vec3 uAxis,vAxis;gravelCoordinates(variant,xz,dx,dy,period,uv,du,dv,uAxis,vAxis);
  float filterScale=max(1.,1.8/(float(textureSize(layers,0).x)*max(1e-6,max(length(du),length(dv)))));
  return textureGrad(layers,vec3(uv,layer),du*filterScale,dv*filterScale).rgb;
}
vec3 gravelAlbedo(highp sampler2DArray layers,vec2 xz,vec2 dx,vec2 dy,float period,float layer){
  vec3 w=gravelWeights(xz,period),colour=vec3(0.);
  if(w.x>.001)colour+=gravelProjection(layers,0,xz,dx,dy,period,layer)*w.x;
  if(w.y>.001)colour+=gravelProjection(layers,1,xz,dx,dy,period,layer)*w.y;
  if(w.z>.001)colour+=gravelProjection(layers,2,xz,dx,dy,period,layer)*w.z;
  return colour*mix(.96,1.04,asphaltNoise(xz/7.7+vec2(37.,5.)));
}
vec3 asphaltFinish(highp sampler2DArray layers,vec3 surface,vec2 xz,vec2 dx,vec2 dy,vec4 photo,float fade,int wear,float distanceM,float alpine,out float crackHeight){
  crackHeight=0.;
  vec3 tint=asphaltTint(photo,fade);
  // Bright aerial pixels can suggest oxidation, but cannot resolve cracking.
  // Keep the color evidence separate from the damage mask.
  float pale=smoothstep(.32,.68,dot(photo.rgb,vec3(.30,.55,.15)))*asphaltConfidence(photo,fade);
  float patches=.5+.24*sin(dot(xz,vec2(.085,.061)))+.16*cos(dot(xz,vec2(.27,-.17)));
  float weather=clamp(.035+.22*pale+(wear==2?.20:wear==1?.11:wear==4?.07:wear==3?0.:.025),0.,.48);
  surface*=tint*asphaltBaseLift*(1.+.38*alpine)*(1.+weather*(patches-.29));
  surface=mix(surface,vec3(dot(surface,vec3(.30,.55,.15))),weather*.58);
  // Explicitly good/excellent asphalt has no damage. Untagged major roads
  // receive the most conservative inference. Bad and severe tags are evidence
  // for increasing coverage, but still leave sound pavement between clusters.
  if(wear==3)return surface;
  bool confirmed=wear==1||wear==2;
  if(distanceM>(confirmed?220.:135.))return surface;
  float fadeWear=confirmed?1.-smoothstep(105.,220.,distanceM):1.-smoothstep(45.,135.,distanceM);
  // Stable metre-space age patches on different scales; they cross mesh and
  // tile boundaries rather than repeating with the four-metre crack artwork.
  float damage=.64*asphaltNoise(xz/46.+vec2(17.,31.))+.36*asphaltNoise(xz/10.5+vec2(43.,89.));
  vec2 limits=wear==2?vec2(.20,.47):wear==1?vec2(.34,.60):wear==4?vec2(.46,.66):wear==5?vec2(.66,.80):vec2(.54,.69);
  float coverage=smoothstep(limits.x,limits.y,damage);
  if(coverage<.002)return surface;
  // Break the tiled network into short discontinuous cracks. This independent
  // mask leaves islands of undamaged binder even inside a distressed area.
  float breakup=mix(.12,1.,smoothstep(.26,.64,asphaltNoise(xz/2.7+vec2(87.,13.))));
  float strength=wear==2?.90:wear==1?.74:wear==4?.65:wear==5?.42:.57;
  if(wear==2){
    float period=6.5;
    vec4 patchSample=textureGrad(layers,vec3(xz/period,34.),dx/period,dy/period);
    surface=mix(surface,patchSample.rgb*tint,clamp(patchSample.a*.85,0.,.72)*fadeWear*coverage);
  }
  // Modest distortion and rotation vary the apparent cells without adding a
  // second crack sample or another texture sampler. Finer scale means smaller
  // crack cells, and the opacity is intentionally lower on uncertain roads.
  mat2 rotateCracks=mat2(.956,.292,-.292,.956);
  vec2 warp=.21*vec2(sin(dot(xz,vec2(.44,.19)))+.45*sin(dot(xz,vec2(.91,-.75))),sin(dot(xz,vec2(-.24,.39)))+.45*cos(dot(xz,vec2(.59,.93))));
  float period=3.25;
  vec2 crackUV=(rotateCracks*xz+warp)/period;
  vec4 cracks=textureGrad(layers,vec3(crackUV,33.),rotateCracks*dx/period,rotateCracks*dy/period);
  vec3 crevice=min(cracks.rgb*tint*.8,surface*.26);
  float opacity=clamp(cracks.a*1.65,0.,.83)*fadeWear*strength*coverage*breakup;
  surface=mix(surface,crevice,opacity);
  crackHeight=-.004*opacity;
  return surface;
}
`;
