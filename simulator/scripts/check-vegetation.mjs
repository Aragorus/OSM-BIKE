import fs from 'node:fs';
import {strict as assert} from 'node:assert';
import {retailBuild,retailModels,registerRetail} from '../public/retail-vegetation.js';
import {trees,rockTypes,vegetationChoices} from '../public/osm-vegetation.js?v=alpine-realism1';

const root=new URL('../public/data/',import.meta.url);
const assets=new URL('../../Textures And Models/',import.meta.url);
const read=file=>JSON.parse(fs.readFileSync(new URL(file,root)));
const catalogue=read('mallorca/vegetation-catalog.json');
const manifest=registerRetail(read('objects-manifest.json'));
const {models,files}=manifest;
const rows=new Map(catalogue.models.map(row=>[row.model,row]));
function add(ids,osm,category,note){
  for(const model of ids)if(!rows.has(model)&&models[model]){
    rows.set(model,{osm,category,model,note});
  }
}
add(trees.marsh,'natural=wetland / wetland=reedbed','Marsh grass','Low wetland patches and reed beds');
add(trees.alpineFir,'leaf_type=needleleaved','Conifer','Alpine woodland');
add([...trees.deciduous,...trees.oak,...trees.islandWood,...trees.rounded],'leaf_type=broadleaved','Broadleaf','Woodland and inferred canopy');
add([...trees.lowland,...trees.islandScrub,...trees.dry,...trees.alpine],'natural=scrub / heath','Scrub','Filtered by climate, slope and elevation');
for(const [kind,ids] of Object.entries(rockTypes))add(ids,'bare_rock / slope','Rock',kind+' outcrops on clear slopes');
const wanted=new Set();
for(const row of rows.values()){
  const m=models[row.model];
  row.registered=!!m;
  row.build=m?(retailModels[row.model]?retailBuild:manifest.build):null;
  if(m){
    row.path=m.name;row.skin=m.skin;row.textureIDs=m.textures;
    for(const id of [row.model,row.skin,...row.textureIDs])assert.ok(files[id], 'Unregistered file '+id);
  }
  if(row.category==='Olive')row.note=m?'Mapped olive groves':'Additional olive candidate';
  for(const id of [row.model,row.skin,...row.textureIDs])if(id)wanted.add(id);
}
// Only keep paths for referenced files. The community listfile is much larger.
const paths=new Map();
const lines=fs.readFileSync(new URL(catalogue.listfile,assets),'utf8');
for(let at=0;at<lines.length;){
  const next=lines.indexOf('\n',at),end=next<0?lines.length:next;
  const sep=lines.indexOf(';',at),id=Number(lines.slice(at,sep));
  if(wanted.has(id))paths.set(id,lines.slice(sep+1,end).trim());
  at=end+1;
}
function selected(island){
  const options=vegetationChoices(models,island);
  const sites=(island?[0,1,2,3,4,5,6,7,8]:[0,1,2,3,5,8]).map(broad=>({broad,h:3,y:500}));
  const ids=new Set([...sites,{broad:2,exposed:true,y:1450}].flatMap(options));
  if(island)for(const id of Object.values(rockTypes).flat())ids.add(id);
  for(const id of ids)assert.ok(rows.has(id),'Missing catalogue entry '+id);
  return ids;
}
const island=selected(true),alpine=selected(false);
for(const row of rows.values()){
  const {model,skin,textureIDs}=row;
  assert.equal(paths.get(model),row.path,'Model '+model);
  row.skinPath=paths.get(skin);
  row.texturePaths=textureIDs.map(id=>paths.get(id));
  if(row.registered){
    assert.match(row.skinPath,/\.skin$/i,'Skin '+skin);
    textureIDs.forEach((id,i)=>assert.match(row.texturePaths[i],/\.blp$/i,'Texture '+id));
  }
  row.selected=island.has(model);
  row.dolomites=alpine.has(model);
}
catalogue.models=[...rows.values()];
const yes=v=>v?'Yes':'No';
const csv=[['OSM tags','Vegetation','Model FileDataID','M2 path','Skin FileDataID','Texture IDs','Build','Mallorca palette','Dolomites palette','Notes','Skin path','Texture paths'],
 ...catalogue.models.map(r=>[r.osm,r.category,r.model,r.path,r.skin,r.textureIDs.join(' / '),r.build,yes(r.selected),yes(r.dolomites),r.note,r.skinPath,r.texturePaths.join(' / ')])]
 .map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
function output(url,body){
  if(process.argv.includes('--update'))fs.writeFileSync(url,body);
  else assert.ok(fs.readFileSync(url,'utf8').replaceAll('\r','')===body.replaceAll('\r',''),'Run npm run check:vegetation -- --update for '+url);
}
output(new URL('mallorca/vegetation-catalog.json',root),JSON.stringify(catalogue,null,2)+'\n');
output(new URL('mallorca/OSM-vegetation.csv',root),csv);
output(new URL('OSM-vegetation.csv',assets),csv);
console.log(island.size+' Mallorca models, '+alpine.size+' Dolomites models, '+paths.size+' listfile matches');
