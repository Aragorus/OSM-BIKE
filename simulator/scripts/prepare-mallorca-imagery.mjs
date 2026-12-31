// Sample Spain's PNOA orthophotos offline. Retain only a foliage likelihood
// and local tone per texel. Surface details and roads remain procedural.
import fs from 'node:fs';
import jpeg from 'jpeg-js';
import proj4 from 'proj4';
import {mallorcaDir as dir,cacheDir} from './mallorca-route.mjs';
const catalog=JSON.parse(fs.readFileSync(new URL('index.json',dir)));
const {tiles,revision,source}=catalog;
const folder=new URL(revision+'/scenery/',dir);
const project=proj4('EPSG:4326',source.projection);
const url='https://www.ign.es/wms-inspire/pnoa-ma';
const clamp=x=>Math.min(1,Math.max(0,x));
async function photo(name,bounds,pixels){
 const [west,south,east,north]=bounds;
 const file=new URL(name+'.jpg',cacheDir);
 if(!fs.existsSync(file)){
  const request=url+'?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&SRS=EPSG:4326&BBOX='+bounds.join(',')+'&WIDTH='+pixels+'&HEIGHT='+pixels+'&FORMAT=image/jpeg';
  const r=await fetch(request,{signal:AbortSignal.timeout(90000)});
  const bytes=Buffer.from(await r.arrayBuffer());
  if(!r.ok||bytes[0]!==255)throw Error('PNOA '+r.status+' '+bytes.subarray(0,200));
  fs.writeFileSync(file,bytes);
 }
 const {width,height,data}=jpeg.decode(fs.readFileSync(file),{useTArray:true});
 if(width!==pixels||height!==pixels)throw Error('Incorrect PNOA dimensions');
 console.log('Read',name,bounds);
 const raster=new Uint8Array(width*height*2);
 for(let i=0;i<width*height;i++){
  const r=data[i*4],g=data[i*4+1],b=data[i*4+2];
  const tone=(r+2*g+b)*.25;
  // Suppress blue water, roofs and sunlit stone. Dark pines in shade can
  // have a surprisingly blue canopy, so include local red suppression.
  const veg=clamp(.44+(g-r)*.044+(g-b)*.008+(99-tone)*.007)*clamp((g-b+26)/20);
  raster[i*2]=Math.round(255*veg);raster[i*2+1]=Math.round(tone);
 }
 return {west,south,east,north,width,raster};
}
// Fit a WMS grid to the map bounds. Any georeferenced local insets
// participate according to their resolution, with no site-specific weights.
const [west,south,east,north]=source.bounds;
const w0=Math.floor(west*20)/20,s0=Math.floor(south*100)/100;
const images=[];
for(let j=0;s0+j*.095<north;j++)for(let i=0;w0+i*.1<east;i++){
 const w=w0+i*.1,s=s0+j*.095;
 const bbox=[w,s,w+.10,s+.095].map(x=>+x.toFixed(5));
 images.push(await photo('pnoa-'+bbox.join('_'),bbox,2048));
}
const extras=new URL('aerial-sources.json',cacheDir);
if(fs.existsSync(extras))for(const {name,bounds,pixels} of JSON.parse(fs.readFileSync(extras))){
 images.push(await photo(name,bounds,pixels));
}
const spacing=a=>(a.north-a.south)*111320/a.width;
images.sort((a,b)=>spacing(a)-spacing(b));
const contains=(a,x,y)=>x>=a.west&&x<a.east&&y>=a.south&&y<a.north;
function sample(a,x,y,target,k){
 const i=Math.floor((x-a.west)*a.width/(a.east-a.west));
 const j=Math.floor((a.north-y)*a.width/(a.north-a.south));
 const at=(Math.min(j,a.width-1)*a.width+i)*2;
 target[k]=a.raster[at];target[k+1]=a.raster[at+1];
}
for(const t of tiles){
 const key=t.x+'-'+t.y;
 const nw=[source.easting+(t.x-32)*487.68,source.northing-(t.y-32)*487.68];
 const [lon,lat]=project.inverse(nw),e=project.inverse([nw[0]+487.68,nw[1]]),s=project.inverse([nw[0],nw[1]-487.68]);
 const candidates=images.filter(a=>a.west<e[0]+.0001&&a.east>lon-.0001&&a.north>s[1]-.0001&&a.south<lat+.0001);
 const res=spacing(candidates[0])<3?256:128;
 const raster=Buffer.alloc(4096+2*res*res);
 const land=new URL(key+'.land',folder);
 if(fs.existsSync(land))fs.readFileSync(land).copy(raster);
 for(let j=0;j<res;j++)for(let i=0;i<res;i++){
  const u=(i+.5)/res,v=(j+.5)/res;
  const x=lon+(e[0]-lon)*u+(s[0]-lon)*v,y=lat+(e[1]-lat)*u+(s[1]-lat)*v;
  const a=candidates.find(a=>contains(a,x,y));
  if(!a)throw Error('Missing PNOA coverage at '+x+','+y);
  sample(a,x,y,raster,4096+(i+j*res)*2);
 }
 fs.writeFileSync(new URL(key+'.pnoa.bin',folder),raster);
 t.aerial=res;
}
source.imagery={source:'Ortofoto PNOA máxima actualidad © Instituto Geográfico Nacional, Spain',url,licence:'CC BY 4.0 scne.es',use:'Derived vegetation probability and brightness',layer:'OI.OrthoimageCoverage',coverage:images.map(({west,south,east,north,width})=>({bounds:[west,south,east,north],pixels:width}))};
fs.writeFileSync(new URL('index.json.tmp',dir),JSON.stringify(catalog));
fs.renameSync(new URL('index.json.tmp',dir),new URL('index.json',dir));
console.log('Sampled',tiles.length,'tiles');
