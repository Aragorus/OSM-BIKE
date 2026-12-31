import {METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
import {permittedRoadSegment} from './road-policy.js?v=0.1.0-alpha.3-outland';

// Smooth across the painted-road grid while staying in a narrow corridor.
// Endpoints stay exact, so graph junctions and manual attachments do not move.
export function smoothRoadPath(points,{maxOffset=1.5,window=6,passes=3,allowSteep=true}={}){
  if(points.length<4)return points.map(p=>[...p]);
  const original=points.map(p=>[...p]),distance=[0];
  for(let i=1;i<points.length;i++)distance.push(distance.at(-1)+Math.hypot(points[i][0]-points[i-1][0],points[i][2]-points[i-1][2])*M);
  let result=original.map(p=>[...p]);
  for(let pass=0;pass<passes;pass++){
    const next=result.map(p=>[...p]);let first=0;
    for(let i=1;i<result.length-1;i++){
      while(distance[i]-distance[first]>window)first++;
      let x=0,z=0,weight=0;
      for(let j=first;j<result.length&&distance[j]-distance[i]<=window;j++){const w=Math.exp(-(((distance[j]-distance[i])/(window*.5))**2));x+=result[j][0]*w;z+=result[j][2]*w;weight+=w;}
      const dx=result[i+1][0]-result[i-1][0],dz=result[i+1][2]-result[i-1][2],length=Math.hypot(dx,dz);if(length<1e-8)continue;
      const nx=-dz/length,nz=dx/length,offset=(x/weight-result[i][0])*nx+(z/weight-result[i][2])*nz;
      let px=result[i][0]+offset*nx,pz=result[i][2]+offset*nz,shift=Math.hypot(px-original[i][0],pz-original[i][2])*M;
      if(shift>maxOffset){px=original[i][0]+(px-original[i][0])*maxOffset/shift;pz=original[i][2]+(pz-original[i][2])*maxOffset/shift;}
      next[i]=[px,original[i][1],pz];
    }
    result=next;
  }
  if(!allowSteep){
    for(let attempt=0;attempt<4;attempt++){
      const revert=new Set();for(let i=1;i<result.length;i++)if(!permittedRoadSegment(result[i-1],result[i])){revert.add(i-1);revert.add(i);}
      if(!revert.size)return result;for(const i of revert)result[i]=[...original[i]];
    }
    return original;
  }
  return result;
}
export function smoothNavigationRoute(route){
  if(route.smoothed)return route;
  const path=smoothRoadPath(route.points.map(p=>[p[1],p[2],p[3]]));
  return{...route,smoothed:true,points:path.map((p,i)=>{const a=i===path.length-1?path[Math.max(0,i-1)]:p,b=path[Math.min(i+1,path.length-1)];return[route.points[i][0],...p,Math.atan2(-(b[0]-a[0]),-(b[2]-a[2]))];})};
}
