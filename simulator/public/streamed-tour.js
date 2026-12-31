import {proj4} from './vendor/geo.js';
import {METRES_PER_WORLD_UNIT as M} from './units.js';

// Only navigation samples and stops are exported. No precomputed heights,
// road surfaces, scenery, or imagery feed the live tile builder.
export function tourRequest(track,params){
  const {title,points,projection,easting,northing,stops,island,number}=track;
  const transform=proj4('EPSG:4326',projection);
  const coords=points.map(([west,north])=>transform.inverse([easting-west,northing+north]).reverse());
  const stop=stops.find(s=>s.index===Number(params.get('stop')))||stops[0];
  return {title,coords,index:stop.index,menu:{stops,island,track:number}};
}

export async function readTour(location,params,signal){
  const key=location==='mallorca'?'sa-calobra':location==='vigo'?'vigo':
    params.get('gpx')==='2'?'dolomites-2':'dolomites-1';
  const r=await fetch(new URL('./data/routes/'+key+'.json',import.meta.url),{signal});
  if(!r.ok)throw Error('Missing navigation track '+key);
  const tour=tourRequest(await r.json(),params);
  if(location==='vigo'){
    tour.index=tour.menu.stops.find(s=>s.id===params.get('vigo'))?.index??0;
    delete tour.menu;
  }
  return tour;
}

export function attachTour(map,request){
  if(!request.menu)return;
  // Preserve the full distance scale for the stop chooser. The active
  // route itself starts at the selected stop.
  const {coords,menu}=request;
  let previous,s=0;
  const points=coords.map(coord=>{
    const p=map.frame.project(coord);
    if(previous)s+=Math.hypot(p[0]-previous[0],p[1]-previous[1]);
    previous=p;
    return [s,p[0]/M,0,p[1]/M];
  });
  map.course={...menu,points};
  if(menu.island)map.route.location='mallorca';
}
