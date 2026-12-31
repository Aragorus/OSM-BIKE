import { readFile, mkdir, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const directory = new URL('../.local/dolomites-source/',import.meta.url);
const endpoint = process.env.DOLOMITES_OVERPASS_URL || 'https://overpass.openstreetmap.fr/api/interpreter';
const queries = {
  buildings: 'way[building];',
  woods: 'way[natural~"^(wood|scrub|tree_row)$"];way[landuse~"^(forest|orchard|vineyard)$"];way[leisure="park"];',
  details: 'node[natural=tree];node[highway~"^(street_lamp|traffic_signals|stop|give_way|bus_stop|crossing)$"];node[traffic_sign];node[barrier=bollard];way[barrier~"^(guard_rail|hedge|fence|retaining_wall)$"];'
};

async function acquire(layer,bbox) {
  const url = new URL(endpoint);
  url.searchParams.set('data','[out:json][timeout:60][bbox:'+bbox.join(',')+'];('+queries[layer]+');out geom;');
  const hash = createHash('sha256').update(url.href).digest('hex').slice(0,16);
  const file = new URL(layer+'-'+hash+'.json',directory);
  try {return JSON.parse(await readFile(file,'utf8'));}
  catch(error) {if(error.code!=='ENOENT')throw error;}
  for(let attempt=0;attempt<3;attempt++){
    await delay(1200+attempt*5000);
    try {
      const response=await fetch(url,{headers:{'User-Agent':'Soulland-Remote-Data-Lab/3.0',Accept:'application/json'},signal:AbortSignal.timeout(75000)});
      if(!response.ok)throw Error('HTTP '+response.status);
      const raw=await response.text();
      const data=JSON.parse(raw);
      if(!Array.isArray(data.elements)||data.remark)throw Error(data.remark||'Incomplete OSM response');
      await writeFile(new URL(file.href+'.tmp'),raw);
      await rename(new URL(file.href+'.tmp'),file);
      console.log(layer,bbox[1],data.elements.length,raw.length);
      return data;
    } catch(error) {
      console.warn(layer,bbox[1],error.message.slice(0,180));
      if(attempt===2)throw error;
    }
  }
}

export async function readScenery(bounds) {
  await mkdir(directory,{recursive:true});
  const [west,south,east,north]=bounds;
  const features=new Map(),dates=new Set();
  for(const name of ['details','woods','buildings']){
    const count=name==='buildings'?8:3;
    for(let i=0;i<count;i++){
      const box=[south,west+i*(east-west)/count,north,west+(i+1)*(east-west)/count].map(n=>n.toFixed(6));
      const data=await acquire(name,box);
      dates.add(data.osm3s?.timestamp_osm_base);
      for(const feature of data.elements)features.set(feature.type+'/'+feature.id,feature);
    }
  }
  return {features:[...features.values()],dates:[...dates]};
}

if(process.argv.includes('--download-scenery')){
  const {source}=JSON.parse(await readFile(new URL('../public/data/dolomites/index.json',import.meta.url)));
  const data=await readScenery(source.bounds);
  console.log(data.features.length,'unique features');
}
