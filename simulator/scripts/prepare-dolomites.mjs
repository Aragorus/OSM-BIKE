import {fetchBounded} from '../../Remote Data Lab/geography/sources.mjs';
import {loadElevationTiles} from './dolomites-dem.mjs';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { XMLParser } from 'fast-xml-parser';
import proj4 from 'proj4';



import { TILE_SIZE } from '../public/adt.js';
import { METRES_PER_WORLD_UNIT as M } from '../public/units.js';
import { DOLOMITES_ID, CELLS } from '../public/dolomites-grid.js';

import {finishSurface} from './mallorca-surface.mjs';
import {gradeClimb} from './mallorca-grade.mjs';
import {projection as islandProjection,mallorcaDir,cacheDir,readSource,northernCircuit} from './mallorca-route.mjs';
const island=process.argv.includes('--mallorca');
const source = new URL('../../Great_Dolomites_Road.gpx', import.meta.url);
const target = fileURLToPath(island?mallorcaDir:new URL('../public/data/dolomites/', import.meta.url));
const cache = fileURLToPath(island?cacheDir:new URL('../.local/dolomites-source/', import.meta.url));
const size = TILE_SIZE * M;
const zoom = 13;
const corridor = 1800;
const projection = island?islandProjection:'+proj=tmerc +lat_0=46.47 +lon_0=11.74 +k=1 +ellps=WGS84 +units=m';
const project = proj4('EPSG:4326', projection);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const array = value => Array.isArray(value) ? value : value === undefined ? [] : [value];
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

function readTrack(bytes) {
  const parsed = new XMLParser({ignoreAttributes:false,parseAttributeValue:true}).parse(bytes.toString('utf8'));
  const track = array(parsed.gpx?.trk)[0];
  const segments = array(track?.trkseg);
  if (segments.length !== 1) throw Error('Expected the continuous first track from Bolzano to Cortina.');
  const points = array(segments[0].trkpt).map(p => [p['@_lon'],p['@_lat']]);
  if (points.length < 2 || !points.every(p => p.every(Number.isFinite))) throw Error('Invalid GPX coordinates.');
  return {name:track.name,points};
}

async function cached(name, acquire) {
  const file = join(cache,name);
  try { return await readFile(file); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  let bytes;
  for(let i=0;;i++)try{bytes=await acquire();break;}catch(e){if(i===3)throw e;await new Promise(r=>setTimeout(r,1500*(i+1)));}
  await writeFile(file+'.tmp',bytes);
  await rename(file+'.tmp',file);
  return bytes;
}

function endpoints(points) {
  return points.slice(1).map((b,i) => [points[i],b]);
}

function osmRoads(document) {
  if (!Array.isArray(document.elements) || document.remark) throw Error(document.remark || 'Incomplete Overpass response.');
  const roadWidths = {motorway:12,trunk:9,primary:7,secondary:6,tertiary:5.5,residential:4.5,
    unclassified:4.5,living_street:4,service:3,track:2.5,cycleway:2,path:1.5};
  return document.elements.flatMap(({id,type,tags={},geometry=[]}) => {
    if (type !== 'way' || !tags.highway || geometry.length < 2) return [];
    const taggedWidth = /^\d+(?:\.\d+)?(?:\s*m)?$/.test(tags.width??'') ? parseFloat(tags.width) : NaN;
    const highway = tags.highway.replace(/_link$/,'');
    const width = Number.isFinite(taggedWidth) ? clamp(taggedWidth,1,25) : roadWidths[highway]??3;
    const unpaved = /^(unpaved|gravel|fine_gravel|ground|dirt|compacted|earth)$/.test(tags.surface??'') ||
      !tags.surface && ['track','path'].includes(highway);
    const marked=(!island||tags.lane_markings!=='no')&&!unpaved&&width>=5&&['motorway','trunk','primary','secondary','tertiary'].includes(highway);
    return [{id,width,unpaved,marked,span:tags.tunnel==='yes'||tags.bridge==='yes',points:geometry.map(({lon,lat}) => project.forward([lon,lat]))}];
  });
}

async function loadOsm(bounds) {
  const supplied = process.argv.find(arg => arg.startsWith('--osm='));
  if (supplied) return JSON.parse(await readFile(supplied.slice(6),'utf8'));
  const [west,south,east,north] = bounds;
  const endpoint = process.env.DOLOMITES_OVERPASS_URL || 'https://overpass.openstreetmap.fr/api/interpreter';
  const query = `[out:json][timeout:60];way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|cycleway|living_street|service|road|track)(_link)?$"](${south},${west},${north},${east});out geom;`;
  const url = new URL(endpoint);
  url.searchParams.set('data',query);
  const bytes = await cached('osm-'+sha256(url.href).slice(0,20)+'.json',async () => {
    const {bytes} = await fetchBounded(url,{headers:{Accept:'application/json'}},32*1024*1024);
    if (!osmRoads(JSON.parse(bytes)).length) throw Error('Overpass did not return visible roads.');
    return bytes;
  });
  return JSON.parse(bytes);
}

const islandRoads=island?readSource('roads'):null;
const tour=island?northernCircuit(islandRoads):null;
const raw = island?Buffer.from(JSON.stringify(tour.points)):await readFile(source);
const track = tour??readTrack(raw);
const projected = track.points.map(point => project.forward(point));
const easting = Math.floor((Math.min(...projected.map(p=>p[0]))-corridor)/size)*size;
const northing = Math.ceil((Math.max(...projected.map(p=>p[1]))+corridor)/size)*size;
const local = ([e,n]) => [(e-easting)/M,(northing-n)/M];
const path = projected.map(local).filter((p,i,all) => i===0 || Math.hypot(p[0]-all[i-1][0],p[1]-all[i-1][1])>.001);
const tileAt = ([u,v]) => [32+Math.floor(u/TILE_SIZE),32+Math.floor(v/TILE_SIZE)];
const descriptors = new Map();
const radius = Math.ceil(corridor/size);
for (const [a,b] of endpoints(path)) {
  const count = Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/TILE_SIZE);
  for (let i=0;i<=count;i++) {
    const [x,y] = tileAt(a.map((value,k) => value+(b[k]-value)*i/count));
    for (let dy=-radius;dy<=radius;dy++) for(let dx=-radius;dx<=radius;dx++) {
      const key=`${x+dx}/${y+dy}`;
      if (!descriptors.has(key)) descriptors.set(key,{x:x+dx,y:y+dy});
    }
  }
}
const tiles = [...descriptors.values()].sort((a,b) => a.y-b.y || a.x-b.x);
const extent = {left:Math.min(...tiles.map(t=>t.x)),right:Math.max(...tiles.map(t=>t.x))+1,
  top:Math.min(...tiles.map(t=>t.y)),bottom:Math.max(...tiles.map(t=>t.y))+1};
const border = [];
for (const x of [extent.left,extent.right]) for(const y of [extent.top,extent.bottom]) {
  border.push(project.inverse([easting+(x-32)*size,northing-(y-32)*size]));
}
const bounds=[Math.min(...border.map(p=>p[0]))-.005,Math.min(...border.map(p=>p[1]))-.005,
  Math.max(...border.map(p=>p[0]))+.005,Math.max(...border.map(p=>p[1]))+.005];
await Promise.all([mkdir(cache,{recursive:true}),mkdir(target,{recursive:true})]);
const elevation = await loadElevationTiles(bounds,{zoom,project,cached});
const osm = islandRoads??await loadOsm(bounds);
const roads = osmRoads(osm);
if (!roads.length) throw Error('No usable OpenStreetMap roads in the route area.');
console.log(`Read ${roads.length} usable OpenStreetMap ways.`);
const bridge=island?gradeClimb(roads,elevation,local,M):null;
const lines = new Map();
for (const road of roads) {
  const color = road.unpaved ? 1 : 0;
  const spread = (road.marked||road.profile)?25/M:road.width/(2*M)+2;
  // Only the mapped OSM way establishes the road alignment and chainage.
  const stations=[0];
  for(const [a,b] of endpoints(road.points))stations.push(stations.at(-1)+Math.hypot(b[0]-a[0],b[1]-a[1]));
  const heights=road.marked?road.points.map(([x,y])=>{
    try{return elevation.sample(x,y);}
    catch(error){if(!error.message.includes('outside'))throw error;return null;}
  }):[];
  const deck=road.profile??heights.map((h,i)=>{
    if(h===null)return null;
    if(road.span&&heights[0]!=null&&heights.at(-1)!=null&&stations.at(-1)>0){
      return heights[0]+(heights.at(-1)-heights[0])*stations[i]/stations.at(-1);
    }
    let sum=0,w=0;
    for(let j=i;j>=0&&stations[i]-stations[j]<48;j--){
      if(heights[j]==null)continue;
      const weight=Math.exp(-.5*((stations[j]-stations[i])/16)**2);
      sum+=heights[j]*weight;w+=weight;
    }
    for(let j=i+1;j<heights.length&&stations[j]-stations[i]<48;j++){
      if(heights[j]==null)continue;
      const weight=Math.exp(-.5*((stations[j]-stations[i])/16)**2);
      sum+=heights[j]*weight;w+=weight;
    }
    const blend=Math.min(1,stations[i]/24,(stations.at(-1)-stations[i])/24);
    return h+(sum/w-h)*blend;
  });
  let index=-1;
  for (const [a,b] of endpoints(road.points.map(local))) {
    index++;
    const extra=(road.marked||road.profile)&&deck[index]!=null&&deck[index+1]!=null?
      [road.chainage?.[index]??stations[index],deck[index],deck[index+1],road.id].map(n=>Math.round(n*1000)/1000):[];
    if(road.profile&&!road.marked)extra.push(0);
    const [left,top] = tileAt([Math.min(a[0],b[0])-spread,Math.min(a[1],b[1])-spread]);
    const [right,bottom] = tileAt([Math.max(a[0],b[0])+spread,Math.max(a[1],b[1])+spread]);
    for(let y=top;y<=bottom;y++) for(let x=left;x<=right;x++) {
      const key = `${x}/${y}`;
      if (!descriptors.has(key)) continue;
      const convert = ([u,v]) => [u-(x-32)*TILE_SIZE,v-(y-32)*TILE_SIZE].map(n=>Math.round(n*100)/100);
      if (!lines.has(key)) lines.set(key,[]);
      lines.get(key).push([...convert(a),...convert(b),road.width/M,color,...extra]);
    }
  }
}
const revision = sha256(JSON.stringify([sha256(raw),elevation.receipts,osm,...(island?[6]:[])])).slice(0,16);
const folder = join(target,revision);
await mkdir(folder,{recursive:true});
for (const tile of tiles) {
  const sampleStep = size/CELLS;
  const heights = Buffer.alloc((CELLS+1)**2*4);
  for(let row=0;row<=CELLS;row++) for(let col=0;col<=CELLS;col++) {
    const x=easting+((tile.x-32)*CELLS+col)*sampleStep,y=northing-((tile.y-32)*CELLS+row)*sampleStep;
    const rawHeight=elevation.sample(x,y);
    const h=island?bridge.correct(x,y,rawHeight):rawHeight;
    if (!Number.isFinite(h)) throw Error(`Invalid elevation at tile ${tile.x}/${tile.y}.`);
    heights.writeFloatLE(h/M,(row*(CELLS+1)+col)*4);
  }
  const key = `${tile.x}/${tile.y}`;
  const layout = lines.get(key);
  const suffix = `${tile.x}-${tile.y}`;
  await writeFile(join(folder,suffix+'.bin'),heights);
  if(layout?.length) {
    tile.roads = true;
    await writeFile(join(folder,suffix+'.json'),JSON.stringify(layout));
  }
}
const { decodeGrid, gridHeight } = await import('../public/dolomites-grid.js');
const grids = new Map();
const points = [];
let metres = 0;
for (const [i,p] of path.entries()) {
  const [x,y] = tileAt(p);
  const key = `${x}/${y}`;
  if (!grids.has(key)) {
    const bytes=await readFile(join(folder,`${x}-${y}.bin`));
    grids.set(key,decodeGrid(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),x,y));
  }
  const previous = path[Math.max(0,i-1)], next = path[Math.min(path.length-1,i+1)];
  if(i) metres+=Math.hypot(p[0]-previous[0],p[1]-previous[1])*M;
  points.push([metres,-p[0],gridHeight(grids.get(key),-p[0],-p[1]),-p[1],
    Math.atan2(next[0]-previous[0],next[1]-previous[1])]);
}
const route = {title:island?'Sa Calobra · Serra de Tramuntana':'Great Dolomites Road',location:island?'mallorca':'dolomites',mapId:DOLOMITES_ID,points,metres,planned:true,smoothed:true};
const catalog = {mapId:DOLOMITES_ID,revision,tiles,route,source:{
  gpx:'Great_Dolomites_Road.gpx',trackName:track.name,trackIndex:0,trackCount:track.points.length,
  gpxSha256:sha256(raw),projection,easting,northing,verticalReference:'Mapterhorn source elevations',
  spacingMetres:size/CELLS,bounds,terrain:elevation.receipts,osmWays:roads.length,
  osmDate:osm.osm3s?.timestamp_osm_base,
  motorways:osm.elements.filter(e=>e.tags?.highway?.startsWith('motorway')).map(e=>e.id),
  tunnels:osm.elements.filter(e=>e.tags?.tunnel==='yes').map(e=>e.id),
}};
if(island){
  delete catalog.source.gpx;delete catalog.source.gpxSha256;
  catalog.source.itinerary='https://fundaciomallorcaturisme.net/rutas/cicloturismo/serra-de-tramuntana-nord/';
  catalog.stops=tour.stops;
  catalog.bridge=bridge.deck;
  const heights=new Map();
  for(const road of roads)if(road.profile)road.points.forEach((p,i)=>heights.set(p.join(','),road.profile[i]));
  projected.forEach((p,i)=>{const h=heights.get(p.join(','));if(h!=null)points[i][2]=h/M;});
  finishSurface(folder,tiles,route,bridge.deck);
  console.log(tour.stops.map(s=>[s.label,s.km,Math.round(points[s.index][2]*M)]),metres);
}
await writeFile(join(target,'index.json.tmp'),JSON.stringify(catalog));
await rename(join(target,'index.json.tmp'),join(target,'index.json'));
console.log(`Built ${tiles.length} simulator tiles and ${(metres/1000).toFixed(2)} km of route.`);
