import {clipSegment} from './osm-world.js?v=facade-paving1';
import {liveRoadbed,liveSegments,roadMargin} from './live-roads.js?v=structure-continuity1';
import {streetPlan} from './street-plan.js?v=facade-paving1';
import {markingPixels} from './dolomites-roads.js?v=ground-parallax-safe1';
import {railLookup} from './road-details.js?v=regional-landscape1';
import {bridgeSurvey} from './live-bridges.js?v=ground-height2';
import {earthFrame} from './earth-track.js?v=router1';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';

// Copy only the DEM window needed for the road network, never detach
// shared elevation tiles. Coordinates are expressed in source pixels.
export function roadWindow(dem,heights,east,north,bounds=[east-TILE_SIZE*M,north-TILE_SIZE*M,east,north]){
 const pad=roadMargin+26,[west,south,right,topEdge]=bounds;
 const [u,v]=dem.at(right+pad,topEdge+pad),scale=512/dem.span;
 const left=Math.floor(u*512-.5),top=Math.floor(v*512-.5),width=Math.ceil((right-west+2*pad)*scale)+3,height=Math.ceil((topEdge-south+2*pad)*scale)+3;
 const data=new Float32Array(width*height);
 for(let j=0;j<height;j++){
  const y=top+j;
  for(let i=0;i<width;){
   const x=left+i,count=Math.min(width-i,512-(x&511)),at=(y&511)*512+(x&511);
   const tile=heights.get(Math.floor(x/512)+'/'+Math.floor(y/512));
   if(tile)data.set(tile.subarray(at,at+count),j*width+i);
   else data.fill(NaN,j*width+i,j*width+i+count);
   i+=count;
  }
 }
 return {data,width,height,scale,x0:right+pad,z0:topEdge+pad,u0:u*512-.5-left,v0:v*512-.5-top};
}
function windowSampler(w){
 const {data,width,height=width}=w;
 function sample(x,z){
  const u=w.u0+(w.x0-x)*w.scale,v=w.v0+(w.z0-z)*w.scale;
  const i=Math.floor(u),j=Math.floor(v),t=u-i,r=v-j,k=j*width+i;
  const h=i>=0&&j>=0&&i<width-1&&j<height-1?(1-r)*((1-t)*data[k]+t*data[k+1])+r*((1-t)*data[k+width]+t*data[k+width+1]):NaN;
  if(!Number.isFinite(h))throw Error('Missing road elevation sample');
  return h;
 }
 const level=(x,z)=>Math.max(.95,(4*sample(x,z)+sample(x-5,z)+sample(x+5,z)+sample(x,z-5)+sample(x,z+5))/8);
 return {sample,level};
}
// Solve an entire connected bridge or tunnel once, with its complete DEM corridor and
// crossing roads. Only the compact source-station profile is transferred.
export function buildStructureProfiles({ways,widths,centre,window,bounds,keys}){
 const {sample,level}=windowSampler(window),collect=new Map(keys.map(key=>[key,null]));
 const bank=(x,z)=>{try{return sample(x,z);}catch{return undefined;}};
 return liveSegments(ways,bounds[2],bounds[3],widths,level,null,bridgeSurvey(earthFrame(centre)),bank,{bounds,collect});
}
export const buildBridgeProfiles=buildStructureProfiles;
export function buildStreets(input){
 const {grid,ways,widths,detail,centre,blocks,props,window:w}=input;
 const {sample,level}=windowSampler(w);
 const east=grid.east*M,north=grid.north*M;
 const tags=detail?{...detail,rail:railLookup(detail.rails)}:null;
 const bankHeight=(x,z)=>x<=east+roadMargin&&x>=east-TILE_SIZE*M-roadMargin&&
   z<=north+roadMargin&&z>=north-TILE_SIZE*M-roadMargin?sample(x,z):
   input.banks?.get(Math.round(x*100)+'/'+Math.round(z*100));
 const network=liveSegments(ways.concat(input.railWays??[]),east,north,widths,level,tags,bridgeSurvey(earthFrame(centre)),bankHeight,{profiles:input.structureProfiles??input.bridgeProfiles});
 if(network.some(row=>!Number.isFinite(row[7])||!Number.isFinite(row[8])||!(row[4]>0)))
  throw Error('Invalid road elevation or width');
 const rows=network.filter(row=>!row.rail);
 const plan=streetPlan(network,east,north,blocks,props);
 plan.waterRailRows=network.filter(row=>row.rail&&!row.bridge&&!row.tunnel);
 plan.rails=[];
 for(const row of network){
  if(!row.rail||row.tunnel)continue;
  const a=[east-row[0]*M,north-row[1]*M],b=[east-row[2]*M,north-row[3]*M];
  const clipped=clipSegment(a,b,east,north,TILE_SIZE*M);
  if(!clipped)continue;
  const [u,v,lo,hi]=clipped,h=t=>row[7]+t*(row[8]-row[7]);
  plan.rails.push({kind:row.railKind,p:[u,v],t:row.tags,id:row[9],grade:[h(lo),h(hi)],
   station:row[6]+lo*Math.hypot(a[0]-b[0],a[1]-b[1]),bridge:row.bridge,noPier:row.noPier,crossing:row.crossing});
 }
 liveRoadbed(grid,network);
 delete grid.clearRoad;delete grid.clearTunnel;
 plan.markings=markingPixels(rows,plan);
 return {rows,plan,values:grid.values,roadbed:grid.roadbed};
}
