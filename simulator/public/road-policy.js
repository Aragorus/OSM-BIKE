import {GRADIENT_MULTIPLIER} from './gradient.js?v=real-grade1';
export const MAX_ROUTE_INCLINE_PERCENT=25;
export function permittedRoadSegment(a,b){
  if(!a?.every(Number.isFinite)||!b?.every(Number.isFinite))return false;
  const horizontal=Math.hypot(b[0]-a[0],b[2]-a[2]);
  return horizontal<1e-6?Math.abs(b[1]-a[1])<1e-6:Math.abs(b[1]-a[1])/horizontal*100*GRADIENT_MULTIPLIER<=MAX_ROUTE_INCLINE_PERCENT+1e-6;
}
export const permittedRoad=points=>Array.isArray(points)&&points.length>=2&&points.slice(1).every((p,i)=>permittedRoadSegment(points[i],p));
// Manual repairs are surveyed against native surfaces and may cross steep
// bridge approaches. Keep the incline filter on automatically found roads.
export const permittedRoadEdge=edge=>typeof edge[4]?.manual==='string'||permittedRoad(edge[2]);
