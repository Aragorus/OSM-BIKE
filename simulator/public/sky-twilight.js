import {MathUtils} from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

export function twilightStrength(direction){
  // Keep the horizon contrast through sunrise/sunset, easing to the normal
  // palette in full daylight and deep night. The sun direction handles east/west.
  return MathUtils.smoothstep(direction.y,-.5,-.12)*
    (1-MathUtils.smoothstep(direction.y,.02,.3));
}

// Shared by the background sky and both cloud renderers. Project onto the
// horizon so the glow stays where the sun rises/sets even below the horizon.
export const twilightShader=`
  uniform float uTwilightStrength;
  uniform vec3 uTwilightDirection;
  vec3 twilightLight(vec3 direction){
    float horizontal=max(length(direction.xz)*length(uTwilightDirection.xz),0.0001);
    float facing=clamp(dot(direction.xz,uTwilightDirection.xz)/horizontal,-1.0,1.0);
    float towardSun=pow(0.5+0.5*facing,1.5);
    float horizon=1.0-smoothstep(0.05,0.95,abs(direction.y));
    // Retain the regional palette, with a warmer sunward horizon and a
    // darker, cooler opposite sky. Fade the azimuth contrast at the zenith.
    vec3 tint=mix(vec3(0.22,0.30,0.45),vec3(1.2,1.02,0.82),towardSun);
    return mix(vec3(1.0),tint,uTwilightStrength*horizon);
  }
`;
