import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const cache=new URL('../.local/mallorca/',import.meta.url);
fs.mkdirSync(cache,{recursive:true});
const bbox='39.727,2.77,39.939,3.167';
const queries={
 roads:'way[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|cycleway|living_street|service|road|track|pedestrian)(_link)?$"];',
 roadside:'node[highway~"^(street_lamp|traffic_signals|stop|give_way|bus_stop|crossing|milestone|speed_camera|mini_roundabout)$"];node[traffic_sign];node[barrier~"^(bollard|gate|lift_gate)$"];way[barrier~"^(guard_rail|hedge|fence|retaining_wall|wall|kerb|handrail|chain|cable_barrier|ditch|city_wall)$"];way[power~"^(line|minor_line)$"];node[power~"^(tower|pole)$"];node[amenity~"^(bench|drinking_water|waste_basket)$"];node[tourism=viewpoint];way[natural=coastline];way[man_made=pier];',
 woods:'node[natural=tree];nwr[natural~"^(wood|scrub|heath|grassland|tree_row|bare_rock|scree|shingle|beach|sand|dune|mud|wetland|water)$"];nwr[landuse~"^(forest|orchard|vineyard|meadow|farmland|grass|residential|industrial|quarry|construction|salt_pond)$"];way[leisure="park"];',
 buildings:'way[building];relation[building];'
};
for(const [name,q] of Object.entries(queries)){
 const url=new URL(process.env.MALLORCA_OVERPASS_URL||'https://overpass.openstreetmap.fr/api/interpreter');
 const path=new URL(name+'.json',cache);
 if(fs.existsSync(path))continue;
 url.searchParams.set('data','[out:json][timeout:105][bbox:'+bbox+'];('+q+');out geom;');
 for(let i=0;i<3;i++){
  try{
   const r=await fetch(url,{headers:{'User-Agent':'WOW-Bike-OSM/1.0'},signal:AbortSignal.timeout(115000)});
   if(!r.ok)throw Error('HTTP '+r.status);
   const raw=await r.text(),data=JSON.parse(raw);
   if(data.remark||!data.elements?.length)throw Error(data.remark||'No elements');
   fs.writeFileSync(path,raw);
   console.log(name,data.elements.length,raw.length);break;
  }catch(e){console.warn(name,e.message);if(i===2)throw e;await delay(4000*(i+1));}
 }
 await delay(1500);
}
