import {build} from 'esbuild';
import fs from 'node:fs';
import {XMLParser} from 'fast-xml-parser';

const vendor='public/vendor/';
for(const [name,contents] of Object.entries({
  geo:"export {VectorTile} from '@mapbox/vector-tile';export {default as Pbf} from 'pbf';export {default as proj4} from 'proj4';",
  leaflet:"export {default} from 'leaflet';"
})){
  await build({stdin:{contents,resolveDir:process.cwd()},bundle:true,format:'esm',minify:true,outfile:vendor+name+'.js'});
}
fs.copyFileSync('node_modules/leaflet/dist/leaflet.css',vendor+'leaflet.css');
let licenses='';
for(const pkg of ['leaflet','proj4','mgrs','wkt-parser','@mapbox/vector-tile','@mapbox/point-geometry','pbf','ieee754']){
  const dir='node_modules/'+pkg+'/';
  if(!fs.existsSync(dir))continue;
  const file=fs.readdirSync(dir).find(s=>/^licen[sc]e/i.test(s));
  if(file)licenses+=pkg+'\n'+fs.readFileSync(dir+file,'utf8')+'\n\n';
}
fs.writeFileSync('public/data/licenses/geo.txt',licenses);
const doc=new XMLParser({ignoreAttributes:false}).parse(fs.readFileSync('../Mallorca 130.gpx','utf8'));
const points=doc.gpx.trk.trkseg.trkpt.map(p=>[+p['@_lat'],+p['@_lon'],+p.ele]);
if(points.length<2||points.some(p=>!Number.isFinite(p[0]+p[1])))throw Error('Missing Mallorca coordinates');
// Publish coordinates only. The original rider profile stays outside the web root.
const track=points.map(([lat,lon,h])=>'<trkpt lat="'+lat+'" lon="'+lon+'">'+(Number.isFinite(h)?'<ele>'+h+'</ele>':'')+'</trkpt>');
fs.writeFileSync('public/data/mallorca/130.gpx','<gpx creator="WOW Bike" version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Mallorca 130</name><trkseg>'+track.join('')+'</trkseg></trk></gpx>');
