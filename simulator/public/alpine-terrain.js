// Temperate high mountain terrain, not a global altitude-only desert rule.
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export function alpineClimate(latitude=46){
  const lat=Math.abs(Number.isFinite(latitude)?latitude:46);
  return smooth(31,39,lat)*(1-smooth(60,68,lat));
}
export function alpineTurf(latitude,height){
  return alpineClimate(latitude)*smooth(1650,2250,height);
}
// Above the treeline, short wind-exposed turf persists well above 2450 m
// but progressively gives way to bare scree. Never hard-cut it at 2450 m.
export function alpineGrassSurvival(latitude,height){
  if(height<=2450)return 1;
  return alpineClimate(latitude)*(1-smooth(2450,3230,height));
}
export function alpineTurfPatch(x,z){
  return .5+.26*Math.sin(x*.073+z*.049)+.24*Math.cos(z*.117-x*.041);
}
