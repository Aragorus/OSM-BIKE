import {prepareSegment} from './segment-tracker.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT,worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {GRADIENT_MULTIPLIER} from './gradient.js?v=real-grade1';
import {continents} from './continents.js?v=0.1.0-alpha.3-outland';
const flatDistance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2])*METRES_PER_WORLD_UNIT;

export function recordedLap(points){
  if(points.length<4)return null;
  const {cumulative,startDirection}=prepareSegment({points});
  const start=points[0];
  let end=-1,gap=5;
  for(let i=3;i<points.length;i++){
    const distance=flatDistance(start,points[i]);
    if(end>=0&&distance>5)break;
    if(cumulative[i]<50||distance>gap||Math.abs(points[i][1]-start[1])*METRES_PER_WORLD_UNIT>2)continue;
    let before=i-1;
    while(before>0&&cumulative[i]-cumulative[before]<8)before--;
    const dx=start[0]-points[before][0],dz=start[2]-points[before][2];
    if((dx*startDirection[0]+dz*startDirection[1])<Math.hypot(dx,dz)*.5)continue;
    end=i;gap=distance;
  }
  if(end<0)return null;
  const circuit=points.slice(0,end);
  while(circuit.length>3&&flatDistance(circuit.at(-1),start)<.05)circuit.pop();
  return [...circuit,start];
}

export function recordedLapAt(roads,mapId,point){
  let selected=null,gap=40;
  for(const road of roads){
    if(road.mapId!==mapId||!road.points.some(p=>flatDistance(p,point)<gap&&Math.abs(p[1]-point[1])*METRES_PER_WORLD_UNIT<5))continue;
    const lap=recordedLap(road.points);
    if(!lap)continue;
    for(let i=0;i<lap.length-1;i++){
      const distance=flatDistance(lap[i],point);
      if(distance>=gap||Math.abs(lap[i][1]-point[1])*METRES_PER_WORLD_UNIT>=5)continue;
      gap=distance;
      selected={lap,i};
    }
  }
  if(!selected)return null;
  const {lap,i}=selected;
  return [...lap.slice(i,-1),...lap.slice(0,i+1)];
}

export function timeTrialCatalog(base,changes=[]){
  const segments=new Map(base.segments.map(segment=>[segment.id,segment]));
  for(const {id,route} of changes){
    if(route)segments.set(id,route);
    else segments.delete(id);
  }
  return {...base,segments:[...segments.values()]};
}

export function prepareTimeTrial(segment){
  const route=prepareSegment(segment);
  const actor=(finish)=>{
    const [x,y,z]=finish?route.points.at(-1):route.points[0];
    const [dx,dz]=finish?route.finishDirection:route.startDirection;
    const shoulder=worldUnits(5),along=worldUnits(finish?6:-6);
    return {
      id:route.id+(finish?'/finish':'/start'),entry:4495,name:'Gnome Pit Boss',
      point:[x+dx*along-dz*shoulder,y,z+dz*along+dx*shoulder],
      heading:Math.atan2(-dx,-dz)+(finish?Math.PI:0)
    };
  };
  route.trial={...route.trial,challenger:actor(false),finishActor:route.trial.lap?null:actor(true)};
  return route;
}

export function makeTimeTrial(id,input){
  const {name,mapId,points,lap=false}=input??{};
  const title=typeof name==='string'?name.trim():'';
  if(!title||[...title].length>80||/[<>\p{Cc}\p{Cf}]/u.test(title)||!continents.has(mapId)||typeof lap!=='boolean'||
    !Array.isArray(points)||points.length<2||points.length>6000)throw Error('Choose a named road route with a start and finish.');
  let distance=0,gain=0;
  for(let i=0;i<points.length;i++){
    const p=points[i];
    if(!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite)||Math.abs(p[0])>18000||p[1]<-5000||p[1]>10000||Math.abs(p[2])>18000)
      throw Error('Invalid time trial route coordinates.');
    if(!i)continue;
    const a=points[i-1],run=Math.hypot(p[0]-a[0],p[2]-a[2])*METRES_PER_WORLD_UNIT,rise=(p[1]-a[1])*METRES_PER_WORLD_UNIT;
    if(run<.001||Math.abs(rise)>Math.max(4,run*1.5))throw Error('The route contains a break or an impassable elevation change.');
    distance+=run;gain+=Math.max(0,rise)*GRADIENT_MULTIPLIER;
  }
  if(distance<50||distance>100000)throw Error('Choose a time trial at least 50 m long.');
  if(lap){
    if(points.length<4||points[0].some((value,i)=>value!==points.at(-1)[i]))throw Error('A lap must return to the same start flag.');
    const {startDirection,finishDirection}=prepareSegment({points});
    if(!(startDirection[0]*finishDirection[0]+startDirection[1]*finishDirection[1]>=.5))
      throw Error('Choose a straight part of the track for the lap flag.');
  }else if(flatDistance(points[0],points.at(-1))<30)
    throw Error('For a recorded loop, choose Make lap TT. Point-to-point trials need separate gates.');
  const averageGradient=(points.at(-1)[1]-points[0][1])*METRES_PER_WORLD_UNIT*GRADIENT_MULTIPLIER/distance*100;
  return {id,name:title,mapId,version:1,distance,averageGradient,gateWidth:24,corridor:35,points,
    trial:{start:'Start gate',finish:lap?'Start/finish gate':'Finish gate',gain:Math.round(gain),...(lap&&{lap:true})}};
}
