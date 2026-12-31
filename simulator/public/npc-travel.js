import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {MINUTES_PER_DAY,REAL_SECONDS_PER_WORLD_MINUTE} from './world-clock.js?v=real-time-shadows1';

// Spawns and display IDs come from the pinned Classic catalog. These itineraries
// follow the simulator's roads between documented locations.
const travelers=[
  {guid:81181,entry:844,display:4416,stops:['lakeshire','goldshire','sentinelhill','darkshire','lakeshire'],loop:true,startMinute:360,speed:1.35},
  {guid:8837,entry:3291,display:1837,stops:['thelsamar','algazstation'],startMinute:360,repeatMinutes:360},
  {guid:8742,entry:1340,display:1892,stops:['thelsamar','algazstation'],length:85,pause:9,repeatMinutes:45},
  {guid:6335,entry:13076,display:1608,stops:['south-gate-outpost','thelsamar'],length:45,pause:7,repeatMinutes:30},
  {guid:6336,entry:13076,display:1598,stops:['south-gate-outpost','thelsamar'],length:45,pause:7,repeatMinutes:30,startMinute:.8}
];

export const townResidents=new Set([8219,8222,8223,8280,8738,6340,79647,80327]);

export const townOutfits={
  4416:{visibleGeosets:[0,11,101,202,301,401,502,702,803,1301,1501],hairTexture:119899},
  1837:{visibleGeosets:[0,5,105,305,401,501,803,1301,1501],hairTexture:118345},
  1892:{visibleGeosets:[0,108,308,402,503,1301,1501],hairTexture:118345},
  1891:{visibleGeosets:[0,106,306,402,503,1301,1501],hairTexture:118345},
  5434:{visibleGeosets:[0,4,104,304,401,502,1301,1501],hairTexture:118345},
  1834:{visibleGeosets:[0,2,108,308,401,501,1302,1501],hairTexture:118345},
  1841:{visibleGeosets:[0,11,401,1302,1501],hairTexture:118349},
  1404:{visibleGeosets:[0,3,401,1301,1501],hairTexture:118349},
  1822:{visibleGeosets:[0,11,108,308,401,503,1301,1501],hairTexture:118345},
  1608:{visibleGeosets:[0,2,402,503,1301,1501],hairTexture:118349},
  3266:{visibleGeosets:[0,2,101,202,302,401,502,702,1301,1501],hairTexture:119899},
  1298:{visibleGeosets:[0,2,101,201,301,401,502,702,803,1301,1501],hairTexture:119899}
};

export function compileTravelPath(points,maxLength=Infinity){
  if(points.length<2)return null;
  const path=[{point:points[0],distance:0}];
  for(let i=1;i<points.length;i++){
    const previous=path.at(-1),point=points[i],a=previous.point;
    const length=Math.hypot(point[0]-a[0],point[1]-a[1],point[2]-a[2]);
    if(length<.01)continue;
    const t=Math.min(1,(maxLength-previous.distance)/length);
    path.push({point:t===1?point:a.map((x,j)=>x+(point[j]-x)*t),distance:previous.distance+length*t});
    if(t<1||path.at(-1).distance>=maxLength)break;
  }
  return path.length>1?path:null;
}

export function compileTravelers(graph){
  return travelers.flatMap(definition=>{
    try{
      const {stops,length}=definition;
      const {points}=graph.plan(stops.map(id=>'road-'+id));
      const path=compileTravelPath(points,worldUnits(length??Infinity));
      return path?[{...definition,path}]:[];
    }catch(error){
      console.warn('Travel route unavailable for creature '+definition.entry,error.message);
      return [];
    }
  });
}

export function travelPosition(itinerary,worldMinute){
  const {path,loop,startMinute=0,repeatMinutes=MINUTES_PER_DAY,pause=18,speed=1.05}=itinerary;
  const length=path.at(-1).distance,legs=loop?1:2;
  const period=repeatMinutes*REAL_SECONDS_PER_WORLD_MINUTE;
  const walking=Math.min(length/worldUnits(speed),period/legs-pause);
  const leg=walking+pause;
  const phase=((worldMinute-startMinute)%repeatMinutes+repeatMinutes)%repeatMinutes*REAL_SECONDS_PER_WORLD_MINUTE;
  const reverse=!loop&&phase>=leg;
  const time=reverse?phase-leg:phase;
  const progress=Math.min(time/walking,1);
  const distance=length*(reverse?1-progress:progress);
  let low=1,high=path.length-1;
  while(low<high){const mid=(low+high)>>1;if(path[mid].distance<distance)low=mid+1;else high=mid;}
  const a=path[low-1],b=path[low],t=(distance-a.distance)/(b.distance-a.distance);
  const [x,y,z]=a.point.map((value,i)=>value+(b.point[i]-value)*t);
  const heading=Math.atan2(a.point[0]-b.point[0],a.point[2]-b.point[2])+(reverse?Math.PI:0);
  return {x,y,z,heading,state:time<walking?'walk':'idle',speed:length/walking/worldUnits(1)};
}

export function groundedTraveler(position,{origin,floor,water,blocked=()=>false}){
  for(const side of [worldUnits(1.25),0,-worldUnits(1.25)]){
    const x=position.x+Math.cos(position.heading)*side,z=position.z-Math.sin(position.heading)*side;
    const lx=x-origin.x,lz=z-origin.z,y=floor(lx,lz,position.y);
    if(!Number.isFinite(y)||Math.abs(y-position.y)>worldUnits(2.5)||blocked(lx,y,lz))continue;
    if((water(lx,lz)?.height??-Infinity)>y+worldUnits(.1))continue;
    return {...position,x,y,z};
  }
  return null;
}
