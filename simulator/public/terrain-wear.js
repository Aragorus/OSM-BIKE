import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';

// A single traveled strip within a grass path, never a separate verge texture.
export const grassyTrailCover=kind=>kind===0||kind===C.grass||kind===C.meadow||kind===C.heath||kind===C.scrub||kind===C.grassPitch;
export function grassTrackProfile(x,z,width){
  const offset=Math.min(.065,width*.07)*Math.sin(.59*x+.43*z)+Math.min(.035,width*.04)*Math.sin(.91*x-.63*z);
  const half=Math.min(.49,width*.39)*(.87+.11*Math.sin(.68*x-.31*z)+.075*Math.cos(1.43*x+.68*z)+.035*Math.sin(5.3*x-3.1*z));
  const feather=Math.min(.14,Math.max(.035,width*.115));
  return {offset,half,feather};
}
export const singleTrackWearGLSL=`
vec3 grassSingleTrack(float signedDistance,float pathWidth,vec2 xz){
  float metric=signedDistance*pathWidth/7.3;
  float offset=min(.065,pathWidth*.07)*sin(dot(xz,vec2(.59,.43)))+min(.035,pathWidth*.04)*sin(dot(xz,vec2(.91,-.63)));
  float halfWidth=min(.49,pathWidth*.39)*(.87+.11*sin(dot(xz,vec2(.68,-.31)))+.075*cos(dot(xz,vec2(1.43,.68)))+.035*sin(dot(xz,vec2(5.3,-3.1))));
  float feather=min(.14,max(.035,pathWidth*.115));
  float aa=clamp(fwidth(metric)*.45,.005,.14);
  float lateral=abs(metric-offset);
  float worn=1.-smoothstep(max(.005,halfWidth-feather*.5-aa),min(pathWidth*.49,halfWidth+feather)+aa,lateral);
  // Continuous, shallow compression; not twin vehicle grooves, nor displaced mesh.
  float trough=worn*(1.-smoothstep(halfWidth*.30,halfWidth+feather,lateral));
  float edge=smoothstep(halfWidth-feather*.5,halfWidth,lateral)*(1.-smoothstep(halfWidth,halfWidth+feather,lateral));
  return vec3(worn,0.,-.024*trough+.003*edge);
}
`;
