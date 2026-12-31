import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {XMLParser} from 'fast-xml-parser';
import proj4 from 'proj4';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {worldTile} from '../public/tile-window.js';
const source=new URL('../Planned ride.gpx',import.meta.url),file=readFileSync(source);
const map=JSON.parse(readFileSync(new URL('../public/data/mallorca/index.json',import.meta.url)));
const xml=new XMLParser({ignoreAttributes:false}).parse(file.toString());
const track=xml.gpx.trk.trkseg.trkpt;
const project=proj4('EPSG:4326',map.source.projection);
const cells=new Set(map.tiles.map(t=>t.x+'/'+t.y));
let metres=0;
const points=track.map((p,i)=>{
 const [e,n]=project.forward([+p['@_lon'],+p['@_lat']]);
 const x=(map.source.easting-e)/M,z=(n-map.source.northing)/M,y=+p.ele/M;
 return [0,x,y,z,0];
});
for(let i=0;i<points.length;i++){
 const a=points[Math.max(0,i-1)],p=points[i],b=points[Math.min(points.length-1,i+1)];
 if(i)metres+=Math.hypot(p[1]-a[1],p[3]-a[3])*M;
 p[0]=metres;p[4]=Math.atan2(a[1]-b[1],a[3]-b[3]);
 if(!p.every(Number.isFinite))throw Error('Invalid GPX point');
 if(i)for(let f=0;f<=1;f+=.025){const t=worldTile(a[1]+(p[1]-a[1])*f,a[3]+(p[3]-a[3])*f);if(!cells.has(t.x+'/'+t.y))throw Error('Benchmark outside packaged terrain');}
}
const result={title:'Sa Calobra benchmark descent',source:'Planned ride.gpx',sha256:createHash('sha256').update(file).digest('hex'),revision:map.revision,metres,descentMetres:(points[0][2]-points.at(-1)[2])*M,points};
writeFileSync(new URL('../public/data/mallorca/gpu-benchmark-route.json',import.meta.url),JSON.stringify(result));
console.log(result.title,points.length+' points',metres.toFixed(2)+' m',result.descentMetres.toFixed(2)+' m descent');
