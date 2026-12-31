import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
const MAP_BASE=1600/3*32;
export const RACE_MARKER_FILE=202709;
// Native racingflag01 spans local Y, so its converted Z axis runs across the road.
export function raceMarkerPlacement(location,definition,height=location.height){
  const anchor=location.finishLine,heading=anchor?.heading??location.heading,scale=.7,b=definition.bounds,yaw=heading+Math.PI/2,cx=(b[0]+b[3])/2*scale,cz=-(b[1]+b[4])/2*scale;
  const centerX=anchor?.x??location.x-Math.sin(heading)*worldUnits(7),centerZ=anchor?.z??location.z-Math.cos(heading)*worldUnits(7),x=centerX-(cx*Math.cos(yaw)+cz*Math.sin(yaw)),z=centerZ-(-cx*Math.sin(yaw)+cz*Math.cos(yaw));
  return{type:'m2',file:RACE_MARKER_FILE,id:2147483392,p:[MAP_BASE-x,(anchor?.height??height)-b[2]*scale,MAP_BASE-z],r:[0,heading*180/Math.PI,0],s:scale};
}
