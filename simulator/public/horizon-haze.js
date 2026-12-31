// Dense at the skyline, clear overhead. Heights are angular so the transition
// follows the horizon rather than the distance/size of a native sky model.
export const HORIZON_HAZE_START=2*Math.PI/180;
export const HORIZON_HAZE_END=18*Math.PI/180;
export function horizonHazeWeight(elevation){
 const t=Math.max(0,Math.min(1,(elevation-HORIZON_HAZE_START)/(HORIZON_HAZE_END-HORIZON_HAZE_START)));
 return 1-t*t*(3-2*t);
}

// Requires twilightShader. All colors remain linear until the same output
// conversion used by the sky; terrain fog is mixed after material tone mapping.
export const HORIZON_HAZE_GLSL=`
uniform vec3 uHazeHorizon;
uniform vec3 uHazeBands[5];
float horizonHazeWeight(vec3 direction){
  float elevation=asin(clamp(normalize(direction).y,-1.0,1.0));
  return 1.0-smoothstep(${HORIZON_HAZE_START.toFixed(9)},${HORIZON_HAZE_END.toFixed(9)},elevation);
}
vec3 horizonHazeColor(vec3 direction){
  return uHazeHorizon*twilightLight(vec3(direction.x,0.0,direction.z));
}
vec3 applyHorizonHaze(vec3 color,vec3 direction){
  return mix(color,horizonHazeColor(direction),horizonHazeWeight(direction));
}
vec3 horizonFogColor(vec3 direction){
  vec3 d=normalize(direction);
  float elevation=degrees(asin(clamp(d.y,-1.0,1.0)));
  vec3 sky;
  if(elevation>=30.0)sky=mix(uHazeBands[1],uHazeBands[0],clamp((elevation-30.0)/60.0,0.0,1.0));
  else if(elevation>=15.0)sky=mix(uHazeBands[2],uHazeBands[1],(elevation-15.0)/15.0);
  else if(elevation>=5.0)sky=mix(uHazeBands[3],uHazeBands[2],(elevation-5.0)/10.0);
  else if(elevation>=0.0)sky=mix(uHazeBands[4],uHazeBands[3],elevation/5.0);
  else sky=mix(uHazeHorizon,uHazeBands[4],clamp((elevation+30.0)/30.0,0.0,1.0));
  return applyHorizonHaze(sky*twilightLight(d),d);
}
// Local haze has a steady regional color: do not paint the sky gradient onto
// occluding hills and trees. Only the actual stream boundary blends to the sky.
vec3 surfaceFogColor(vec3 direction,float streamFog){
  return mix(horizonHazeColor(direction),horizonFogColor(direction),streamFog);
}
`;
