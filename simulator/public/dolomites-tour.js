import {METRES_PER_WORLD_UNIT as M} from './units.js';

export function makeCourse({points,heights,track,stops,guidance}){
  function elevation(s){
    const t=s/4,i=Math.floor(t);
    return heights[i]+((heights[i+1]??heights[i])-heights[i])*(t-i);
  }
  const routePoints=points.map(([s,x,z],i)=>{
    const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
    return [s,x/M,elevation(s)/M,z/M,Math.atan2(a[1]-b[1],a[2]-b[2])];
  });
  const vigo=points.reduce((best,p,i)=>Math.hypot(p[1]+26760,p[2]+16039)<Math.hypot(points[best][1]+26760,points[best][2]+16039)?i:best,0);
  // Preserve the supplied samples for map display and route progress.
  // Steering uses the connected OSM path closest to those samples.
  const navigation=guidance.map(([x,z,s],i)=>{
    const a=guidance[Math.max(0,i-1)],b=guidance[Math.min(guidance.length-1,i+1)];
    return [s,x/M,elevation(s)/M,z/M,Math.atan2(a[0]-b[0],a[1]-b[1])];
  });
  function startAt(index){
    if(!index)return navigation[0];
    const [s,x,,z]=routePoints[index];
    let best=Infinity,spawn;
    for(let i=1;i<navigation.length;i++){
      const a=navigation[i-1],b=navigation[i];
      const dx=b[1]-a[1],dz=b[3]-a[3];
      const t=Math.max(0,Math.min(1,((x-a[1])*dx+(z-a[3])*dz)/(dx*dx+dz*dz||1)));
      const u=a[1]+t*dx,v=a[3]+t*dz;
      const score=Math.hypot(u-x,v-z)+.2*Math.abs(s-a[0]-t*(b[0]-a[0]));
      if(score>=best)continue;
      best=score;spawn=[s,u,routePoints[index][2],v,Math.atan2(-dx,-dz)];
    }
    return spawn;
  }
  return {track,startAt,navigation,points:routePoints,stops:[...stops,{label:'Vigo di Fassa',index:vigo}].sort((a,b)=>a.index-b.index)};
}

export async function tourMap(base,params){
  const track=params.get('gpx')==='2'?2:1;
  const r=await fetch(new URL('./data/dolomites/tour-'+track+'.json',import.meta.url),{cache:'no-cache'});
  if(!r.ok)throw Error('Missing GPX tour data. Run npm run prepare:tours.');
  const data=await r.json();
  if(data.revision!==base.index.values().next().value.revision)throw Error('Rebuild GPX tours for this terrain');
  const course=makeCourse(data),{points,stops}=course;
  const stop=stops.find(s=>s.index===Number(params.get('stop')))??stops[0];
  const spawn=course.startAt(stop.index);
  const route={...base.route,points,steeringPoints:course.navigation,metres:points.at(-1)[0],title:'Great Dolomites Road · GPX '+track};
  return {...base,route,course,spawn,distance:route.metres};
}
