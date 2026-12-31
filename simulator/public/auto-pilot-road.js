import {METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
import {worldTile} from './tile-window.js';
import {SpatialIndex} from './osm-index.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const indexCache=new WeakMap();
function roadIndex(tile){
  const rows=tile.segments,grid=tile.data?.grid;
  if(!rows||!grid)return null;
  const old=indexCache.get(tile);if(old?.rows===rows)return old.index;
  const index=new SpatialIndex(24);
  for(const row of rows){
    if(row.rail||row.attrs?.legal===false)continue;
    const [a,b,c,d,w]=row,x=(grid.east-a)*M,z=(grid.north-b)*M,u=(grid.east-c)*M,v=(grid.north-d)*M;
    const len=Math.hypot(u-x,v-z),width=w*M;if(!(len>.01&&width>.3))continue;
    const road={row,x,z,dx:(u-x)/len,dz:(v-z)/len,len,width};
    index.add(road,[Math.min(x,u),Math.min(z,v),Math.max(x,u),Math.max(z,v)]);
  }
  indexCache.set(tile,{rows,index});return index;
}
// Prefer continuous, rideable roads matching the route tangent. Avoid shifting
// to a nearby parallel cycleway or a different level at an overpass.
export function routeRoad(tiles,point,direction,referenceHeight,reach=10){
  const {x,z}=point,near=worldTile((x+reach)/M,(z+reach)/M),far=worldTile((x-reach)/M,(z-reach)/M);
  let best=null,score=Infinity;
  for(let i=near.x;i<=far.x;i++)for(let j=near.y;j<=far.y;j++){
    const index=roadIndex(tiles.get(i+'/'+j)??{});if(!index)continue;
    for(const a of index.around([x,z],reach)){
      const {row,width,len}=a,dot=a.dx*direction.x+a.dz*direction.z,alignment=Math.abs(dot);
      if(alignment<.68)continue;
      const attrs=row.attrs??{},oneway=attrs.oneway==='-1'?-1:['yes','true','1'].includes(String(attrs.oneway))||attrs.junction==='roundabout'?1:0;
      if(oneway&&dot*oneway<0)continue;
      const along=clamp((x-a.x)*a.dx+(z-a.z)*a.dz,0,len),cx=a.x+along*a.dx,cz=a.z+along*a.dz;
      const gap=Math.hypot(x-cx,z-cz);if(gap>Math.min(reach,width/2+1.35))continue;
      const h=row[7]+(row[8]-row[7])*along/len;
      if(Number.isFinite(referenceHeight)&&Number.isFinite(h)&&Math.abs(h-referenceHeight)>4+reach*.18)continue;
      const penalty=Number.isFinite(referenceHeight)&&Number.isFinite(h)?Math.min(6,Math.abs(h-referenceHeight))*.18:0;
      const rank=gap+(1-alignment)*3+penalty;if(rank>=score)continue;
      const path=Boolean((!row.roadClass&&(row.cycle||row[5]))||['path','track','steps'].includes(row.roadClass)||['cycleway','footway','pedestrian','steps'].includes(row.subclass));
      const lanes=attrs.lanes>0?clamp(Math.round(attrs.lanes),1,12):width>=5.2?Math.max(2,Math.round(width/3.1)):1;
      const laneWidth=width/lanes;
      // A shared narrow road, one-lane one-way street, or separate cycleway
      // stays centred on straight sections. Otherwise use the rightmost lane relative to travel.
      const offset=path||lanes===1||laneWidth<1.6?0:width/2-laneWidth/2;
      // Paths have no opposing car lane: use their entire generated width,
      // leaving only tyre/edge clearance. Roads stay inside the right lane.
      const margin=path?Math.max(0,width/2-.43):Math.max(0,Math.min(.85,laneWidth/2-.65));
      const sign=dot>=0?1:-1;
      best={x:cx,z:cz,dx:a.dx*sign,dz:a.dz*sign,offset,margin,width,laneWidth,path,gap};score=rank;
    }
  }
  return best;
}

// A fast lane-constrained line: centre on straights; move slightly outside on
// approach/exit, towards the inside at the apex. No opposing lane crossing.
export function laneTarget(point,road,apex,before,after,fade=1){
  if(!road)return point;
  const strength=v=>clamp(Math.abs(v)*9,0,1),a=strength(apex),b=strength(before),c=strength(after);
  const dominant=a>=b&&a>=c?apex:b>=c?before:after;
  const shift=Math.sign(dominant)*road.margin*clamp(a-.65*Math.max(0,b-a,c-a),-.65,1);
  const offset=(road.offset+shift)*fade;
  // Use the rounded reference longitudinally, but constrain its lateral
  // coordinate to the selected lane. The road normal points to rider's right.
  const nx=-road.dz,nz=road.dx;
  return {x:road.x+nx*offset,z:road.z+nz*offset};
}
