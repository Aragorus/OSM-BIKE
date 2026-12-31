import {GRADIENT_MULTIPLIER} from './gradient.js?v=real-grade1';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {supportedInclineAt} from './riding.js?v=ride-balance1';

export const SPECTATOR_EMOTES=Object.freeze({
  64:'EmoteTalkExclamation',67:'EmoteWave',68:'EmoteCheer',69:'EmoteDance',
  76:'EmoteKiss',80:'EmoteApplaud',81:'EmoteShout',82:'EmoteFlex',113:'EmoteSalute',195:'EmoteTrain'
});
// Entry IDs from the existing outdoor outfits, paired with the native race/sex voice sets.
export const SPECTATOR_CAST=[
  [3133,'7/0'],[440,'2/0'],[3606,'4/1'],[658,'3/0'],
  [1387,'2/1'],[2079,'4/0'],[1263,'3/1'],[5612,'7/0']
];
const STEEP_GRADE=.10;
const separation=worldUnits(55);

export function steepRoadSpectators(graph){
  const anchors=[],cells=new Map();
  for(const [edgeIndex,edge] of graph.edges.entries()){
    if(edge[4]?.needsRideVerification||edge[4]?.kind==='terrain-connector')continue;
    const points=edge[2];
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],run=Math.hypot(b[0]-a[0],b[2]-a[2]);
      if(run<worldUnits(1)||Math.abs(b[1]-a[1])/run*GRADIENT_MULTIPLIER<=STEEP_GRADE)continue;
      const dx=(b[0]-a[0])/run,dz=(b[2]-a[2])/run;
      const count=Math.ceil(run/separation);
      for(let j=0;j<count;j++){
        const t=(j+.5)/count,[x,y,z]=a.map((value,k)=>value+(b[k]-value)*t);
        const cx=Math.floor(x/separation),cz=Math.floor(z/separation);
        let close=false;
        for(let ox=-1;ox<=1;ox++)for(let oz=-1;oz<=1;oz++){
          if(cells.get(`${cx+ox}/${cz+oz}`)?.some(p=>Math.hypot(p.x-x,p.z-z)<separation))close=true;
        }
        if(close)continue;
        const anchor={id:`spectator-${graph.mapId}-${edgeIndex}-${i}-${j}`,x,y,z,dx,dz,seed:edgeIndex*37+i*7+j+1};
        const key=`${cx}/${cz}`,cell=cells.get(key)??[];
        cell.push(anchor);cells.set(key,cell);anchors.push(anchor);
      }
    }
  }
  return anchors;
}

export function finishRoadSpectators(route){
  const {points,cumulative}=route;
  const end=cumulative.at(-1),anchors=[];
  for(const [index,metres] of [5,13,22].entries()){
    const distance=end-metres;
    if(distance<=0)continue;
    const i=cumulative.findIndex(d=>d>=distance);
    const a=points[i-1],b=points[i],span=cumulative[i]-cumulative[i-1];
    if(!span)continue;
    const t=(distance-cumulative[i-1])/span;
    const [x,y,z]=a.map((value,k)=>value+(b[k]-value)*t);
    const run=Math.hypot(b[0]-a[0],b[2]-a[2]),dx=(b[0]-a[0])/run,dz=(b[2]-a[2])/run;
    for(const side of [-1,1]){
      anchors.push({id:`${route.id}/crowd-${index}/${side}`,mapId:route.mapId,x,y,z,dx,dz,side,seed:index*2+(side===1?1:0)});
    }
  }
  return anchors;
}

export function spectatorPlacement(anchor,{origin,floor,water,blocked,outdoors}){
  const x=anchor.x-origin.x,z=anchor.z-origin.z;
  const heading=Math.atan2(-anchor.dx,-anchor.dz);
  if(!anchor.side){
    const incline=supportedInclineAt((px,pz)=>floor(px,pz,anchor.y),x,z,heading);
    if(incline===null||Math.abs(Math.tan(incline*Math.PI/180))*GRADIENT_MULTIPLIER<=STEEP_GRADE)return null;
  }
  const road=floor(x,z,anchor.y);
  if(!Number.isFinite(road)||Math.abs(road-anchor.y)>worldUnits(4))return null;
  const side=anchor.seed%2?1:-1;
  const sides=anchor.side?[anchor.side]:[side,-side],widths=anchor.side?[4,6,8,10]:[6,8,10];
  for(const width of widths)for(const direction of sides){
    const offset=worldUnits(width)*direction,px=x-anchor.dz*offset,pz=z+anchor.dx*offset;
    const y=floor(px,pz,road),liquid=water(px,pz);
    if(!Number.isFinite(y)||Math.abs(y-road)>worldUnits(3)||liquid?.height>y+worldUnits(.1)||
      blocked(px,y,pz)||!outdoors(px,y,pz))continue;
    return {x:px+origin.x,y,z:pz+origin.z,heading:Math.atan2(px-x,pz-z)};
  }
  return null;
}
