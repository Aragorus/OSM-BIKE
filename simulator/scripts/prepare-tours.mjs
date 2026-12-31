import fs from 'node:fs';
import {navigator} from './tour-navigation.mjs';
import {createHash} from 'node:crypto';
import {XMLParser} from 'fast-xml-parser';
import proj4 from 'proj4';
import {worldTile} from '../public/tile-window.js';
import {decodeGrid,gridHeight} from '../public/dolomites-grid.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';

const dir=new URL('../public/data/dolomites/',import.meta.url);
const {source,revision}=JSON.parse(fs.readFileSync(new URL('index.json',dir)));
const input=fs.readFileSync(new URL('../../Great_Dolomites_Road.gpx',import.meta.url));
if(createHash('sha256').update(input).digest('hex')!==source.gpxSha256)throw Error('Rebuild the terrain for this GPX first');
const {gpx}=new XMLParser({ignoreAttributes:false,parseAttributeValue:true}).parse(input.toString());
const projection=proj4('EPSG:4326',source.projection),grids=new Map();
function project(p){
  const [x,y]=projection.forward([p.lon??p['@_lon'],p.lat??p['@_lat']]);
  return [source.easting-x,y-source.northing];
}
function sample(x,z){
  const t=worldTile(x/M,z/M),key=t.x+'-'+t.y;
  if(!grids.has(key)){
    const b=fs.readFileSync(new URL(revision+'/'+key+'.bin',dir));
    grids.set(key,decodeGrid(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),t.x,t.y));
  }
  return gridHeight(grids.get(key),x/M,z/M)*M;
}
const navigation=navigator(project);
for(const [i,track] of [gpx.trk].flat().entries()){
  const points=[],profile=[];
  let s=0;
  for(const p of track.trkseg.trkpt){
    const [x,z]=project(p),a=points.at(-1);
    if(a){
      const dx=x-a[1],dz=z-a[2],d=Math.hypot(dx,dz);
      if(d<.01)continue;
      s+=d;
    }
    points.push([s,x,z]);
  }
  // Estimate the riding grade independently of GPX point spacing, including
  // long straight segments where the original file has no intermediate points.
  let j=1;
  for(let m=0;m<s+4;m+=4){
    const at=Math.min(s,m);
    while(j<points.length-1&&points[j][0]<at)j++;
    const [start,x,z]=points[j-1],[end,u,v]=points[j],t=(at-start)/(end-start);
    profile.push(sample(x+t*(u-x),z+t*(v-z)));
  }
  const heights=profile.map((_,k)=>{
    let total=0,sum=0;
    for(let n=Math.max(0,k-16);n<=Math.min(profile.length-1,k+16);n++){
      const w=Math.exp(-.5*((k-n)/5)**2);
      total+=w;sum+=profile[n]*w;
    }
    return sum/total;
  });
  // Suppress sharp spikes over bores and drops into streambeds.
  for(let k=1;k<heights.length;k++)heights[k]=Math.min(heights[k],heights[k-1]+.72);
  for(let k=heights.length-2;k>=0;k--)heights[k]=Math.min(heights[k],heights[k+1]+.72);
  const stops=[{label:'Bolzano',index:0}];
  for(const w of gpx.wpt.slice(3,-1)){
    const [x,z]=project(w);
    let index=0,d=Infinity;
    points.forEach(([,a,b],k)=>{const gap=Math.hypot(a-x,b-z);if(gap<d){d=gap;index=k;}});
    stops.push({label:w.name.split(',')[0],index});
  }
  stops.push({label:'Cortina approach',index:points.findIndex(p=>p[0]>=s-1600)});
  const course={revision,track:i+1,points,heights,stops,guidance:navigation(points)};
  fs.writeFileSync(new URL('tour-'+(i+1)+'.json',dir),JSON.stringify(course,(_,v)=>typeof v==='number'?Math.round(v*1000)/1000:v));
  console.log(i+1,points.length,s,stops);
}
