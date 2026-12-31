import {continents} from './continents.js?v=0.1.0-alpha.3-outland';

const keyPattern=/^(?:base:[0-9a-f]{8}:[1-9][0-9]*|manual:[A-Za-z0-9_-]{1,80})$/;

export function validRoadRemoval(mapId,key){
  return continents.has(mapId)&&typeof key==='string'&&keyPattern.test(key);
}

// Use the sampled geometry, because edge indexes change when a rider adds a
// map stop or when the shipped road graph is rebuilt.
export function baseRoadKey(points){
  const coordinates=points.flatMap(point=>point.map(value=>Math.round(value*1000))).join(',');
  let hash=0x811c9dc5;
  for(let i=0;i<coordinates.length;i++)hash=Math.imul(hash^coordinates.charCodeAt(i),0x01000193);
  return 'base:'+(hash>>>0).toString(16).padStart(8,'0')+':'+points.length;
}

export function readRoadRemovals(records=[]){
  if(!Array.isArray(records)||records.length>2000||records.some(record=>!validRoadRemoval(record?.mapId,record?.key)))
    throw Error('Invalid shared road removals.');
  return records.map(({mapId,key})=>({mapId,key}));
}

// Road deletion also needs to select display-only/default edges that the ride
// planner intentionally excludes from navigation.
export function nearestRemovableRoad(data,x,z,{maxDistance=65,keyFor=edge=>edge[4]?.baseRoadKey}={}){
  let best=null;
  data.edges.forEach((edge,index)=>{
    const key=keyFor(edge);if(!key)return;
    for(let i=1;i<edge[2].length;i++){
      const a=edge[2][i-1],b=edge[2][i],dx=b[0]-a[0],dz=b[2]-a[2],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz||1)));
      const gap=Math.hypot(x-a[0]-dx*t,z-a[2]-dz*t)*.9144;
      if(gap<=maxDistance&&(!best||gap<best.gap))best={index,key,gap};
    }
  });
  if(!best)throw Error('Click closer to a road section.');
  return best;
}
