// Sentinel owns the slowly varying colour. Orthophotos add bounded local
// contrast instead of replacing that colour with a different survey's tint.
// Input and output are display RGB bytes, not texture alpha/material IDs.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function naipDetail(r,g,b,low,reference,out,weight=1){
  const dr=r-low[0],dg=g-low[1],db=b-low[2];
  const l=.30*dr+.55*dg+.15*db;
  const light=clamp(.85*l,-34,34);
  out[0]=clamp(reference[0]+weight*(light+clamp(.16*(dr-l),-8,8)),0,255);
  out[1]=clamp(reference[1]+weight*(light+clamp(.16*(dg-l),-8,8)),0,255);
  out[2]=clamp(reference[2]+weight*(light+clamp(.16*(db-l),-8,8)),0,255);
}

// For the already-loaded middle-distance atlas, do the equivalent in the
// shader using a coarse mip. Return a colour *difference* so a missing
// regional tile never changes the strength of the underlying Sentinel tint.
export const imageryHarmonyGLSL=`
vec3 imageryDisplay(vec3 rgb){
  return mix(12.92*rgb,1.055*pow(max(rgb,vec3(0.)),vec3(1./2.4))-.055,step(vec3(.0031308),rgb));
}
vec3 imageryLinear(vec3 rgb){
  rgb=clamp(rgb,0.,1.);
  return mix(rgb/12.92,pow((rgb+.055)/1.055,vec3(2.4)),step(vec3(.04045),rgb));
}
vec3 naipContrast(vec3 detail,vec3 low,vec3 reference){
  vec3 d=imageryDisplay(detail)-imageryDisplay(low);
  float l=dot(d,vec3(.30,.55,.15));
  vec3 delta=vec3(clamp(.85*l,-34./255.,34./255.))+clamp(.16*(d-vec3(l)),vec3(-8./255.),vec3(8./255.));
  vec3 anchor=imageryDisplay(reference);
  return imageryLinear(anchor+delta)-imageryLinear(anchor);
}
`;
