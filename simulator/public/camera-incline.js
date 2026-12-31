const MAX_TILT=60*Math.PI/180;
const RESPONSE_SECONDS=.32;

export function smoothCameraIncline(previous,degrees,dt){
  const radians=Number.isFinite(degrees)?degrees*Math.PI/180:0;
  const target=Math.max(-MAX_TILT,Math.min(MAX_TILT,radians));
  return previous+(target-previous)*(1-Math.exp(-Math.max(0,dt)/RESPONSE_SECONDS));
}
