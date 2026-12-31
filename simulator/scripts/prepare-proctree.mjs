import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createProcBaker,N,directions,vdir} from './proctree-bake-core.mjs';
import {speciesForm} from '../public/tree-species.js';
import {procSpecies as previousSpecies,procPlantPages as previousPages} from '../public/proctree-catalog.js';
const fullCatalog=process.argv.includes('--all');
const selected=process.argv.find(a=>a.startsWith('--only='))?.slice(7).split(',');
const force=process.argv.includes('--force');
const shardArg=process.argv.find(a=>a.startsWith('--shard='));
const shard=shardArg?shardArg.split('=')[1].split('/').map(Number):null;
const shardFile=process.argv.find(a=>a.startsWith('--checkpoint='))?.slice(13);
const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const gen=await import(pathToFileURL(path.resolve(project,process.env.PROCTREE_SOURCE||'.local/proctree-kit/package/src/index.js')));
const {speciesCatalog,ThreeJSTreeGen,createMeshLOD,rules}=gen;
const out=path.join(project,'.local/proctree-offline-bakes');
const published=path.join(project,'public/assets/proctree');
fs.mkdirSync(published,{recursive:true});
fs.mkdirSync(out,{recursive:true});
const entries=[
[0,'Norway Spruce','European Silver Fir','Douglas Fir','White Spruce'],
[1,'English Oak','European Beech','Golden Ash','White Oak','Red Maple','Japanese Maple','Red Beech'],
[2,'Common Hazel','Common Heather','Rosemary','Common Hawthorn'],
[3,'Mediterranean Olive'],
[4,'Canary Island Date Palm','Date Palm'],
[6,'Italian Stone Pine'],
[7,'Italian Cypress'],
[9,'Holm Oak'],
[10,'Flat-top Acacia','River Red Gum'],
[11,'Indian Banyan','Kapok','African Baobab'],
[12,'Scots Pine','Mountain Pine','Japanese Black Pine','Red Pine'],
[13,'Common Juniper','Creeping Juniper','Mountain Birch'],
[14,'Silver Birch','Mountain Birch'],
[15,'California Fan Palm'],
[16,'Coconut Palm'],
[17,'Lombardy','White Poplar'],
[18,'White Willow','Weeping Willow','Black Willow'],
[19,'River Red Gum'],
[20,'Apple Tree','Almond Tree','Pear Tree','Peach Tree','Lemon Tree'],
[21,'European Larch','Japanese Larch']
];
const flora={
leafy:['Common Hazel','Stinging Nettle'],willow:['Rosemary-Leaved Willow'],thorn:['Common Hawthorn'],
birch:['Mountain Birch'],dryshrub:['Rosemary','Common Rock Rose'],oasisbush:['Common Hazel'],
sprig:['English Lavender','Rosemary'],flowerbush:['Common Heather','Common Rock Rose'],
flower:['Oxeye Daisy','Common Poppy','Cornflower'],desertflower:['Sea Lavender','Common Rock Rose'],
oasisflower:['Common Poppy'],fern:['Lady Fern','Western Sword Fern'],moss:['Cushion Moss'],ivy:['English Ivy'],
succulent:['Aloe Vera','Black Rose Aeonium'],aloe:['Aloe Vera'],prickly:['Prickly Pear'],ball:['Golden Barrel Cactus'],
saguaro:['Saguaro'],spiked:['Blue Agave']
};
const byName=new Map(speciesCatalog.map(s=>[s.name,s]));
const slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-');
const {make,shape,bake,fromTexture,packGeometry}=createProcBaker(gen);
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function png(w,h,rgba){
  const u32=n=>{let b=Buffer.alloc(4);b.writeUInt32BE(n>>>0);return b;};
  const chunk=(type,data)=>{const a=Buffer.from(type);let crc=0xffffffff;for(const b of [a,data])for(const x of b)crc=table[(crc^x)&255]^(crc>>>8);return Buffer.concat([u32(data.length),a,data,u32(crc^0xffffffff)]);};
  const ih=Buffer.alloc(13);ih.writeUInt32BE(w);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=6;
  const scan=Buffer.alloc(h*(1+w*4));for(let y=0;y<h;y++)Buffer.from(rgba.buffer,rgba.byteOffset+(h-1-y)*w*4,w*4).copy(scan,y*(1+w*4)+1);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(scan,{level:6})),chunk('IEND',Buffer.alloc(0))]);
}
// PNG atlas rows are vertically oriented as browser images; independent array
// layers are extracted at runtime. No UVs ever cross between cells.
function page(images,file,n=N){
  const cols=Math.min(4,images.length),rows=Math.ceil(images.length/cols),w=cols*n,h=rows*n,rgba=new Uint8Array(w*h*4);
  for(let i=0;i<images.length;i++)for(let y=0;y<n;y++){
    const x=(i%cols)*n,yy=(rows-1-Math.floor(i/cols))*n+y;
    rgba.set(images[i].subarray(y*n*4,(y+1)*n*4),4*(yy*w+x));
  }
  fs.writeFileSync(file,png(w,h,rgba));return {cols,rows,size:n};
}
function saveModels(models,file){
  const header=Buffer.alloc(4+models.length*8);header.writeUInt32LE(models.length);
  const b=[header];models.forEach((m,i)=>{
    header.writeUInt32LE(m.n,4+i*8);header.writeUInt32LE(m.triangles*3,8+i*8);
    for(const a of m.buffers)b.push(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
  });fs.writeFileSync(file,Buffer.concat(b));
}
// The original 48 assets keep their IDs and quality. New species are baked
// one at a time; each completed batch can be used even if interrupted.
const manifest=fullCatalog?previousSpecies.map(s=>({...s,kinds:[...s.kinds]})):[];
const extra=speciesCatalog.filter(s=>['tree','shrub','scrub'].includes(s.kind)&&(!selected||selected.includes(s.name)));
function kindsFor(s){
  if(s.kind!=='tree')return [2];
  const tags=new Set(s.tags??[]),form=speciesForm(s.botanicalName)??speciesForm(s.name);
  if(tags.has('palm'))return [4,15,16].includes(form)?[form]:[4];
  if(form!==undefined&&form!==13)return [form];
  if(tags.has('conifer'))return [0];
  if(tags.has('tropical')||tags.has('rainforest'))return [11];
  if(tags.has('dry')&&tags.has('africa'))return [10];
  return [1];
}
if(fullCatalog){
  const sorted=extra.sort((a,b)=>Number(b.regions?.includes('europe'))-Number(a.regions?.includes('europe'))||a.name.localeCompare(b.name));
  entries.length=0;for(const [i,s] of sorted.entries())if(!shard||i%shard[1]===shard[0])for(const k of kindsFor(s))entries.push([k,s.name]);
}
function checkpoint(){
  if(shardFile){fs.writeFileSync(shardFile+'.tmp',JSON.stringify(manifest));fs.renameSync(shardFile+'.tmp',shardFile);return;}
  const dest=path.join(project,'public/proctree-catalog.js'),body='// Generated with ProcThreeTree by scripts/prepare-proctree.mjs.\nexport const procSpecies='+JSON.stringify(manifest)+';\nexport const procDirections='+JSON.stringify(directions.map(vdir))+';\nexport const procPlantPages='+JSON.stringify(previousPages)+';\n';
  fs.writeFileSync(dest+'.tmp',body);fs.renameSync(dest+'.tmp',dest);
}
let added=0,failed=0;
for(const [kind,...names] of entries)for(const name of names){
  if(!byName.has(name)){console.warn('Missing',name);continue;}
  const shrub=kind===2||kind===13;
  // A species reused in multiple forms shares the same actual tree assets.
  const key=slug(name),existing=manifest.find(s=>s.key===key);if(existing&&!force&&fs.existsSync(path.join(out,key+'.png'))&&(!existing.triangles.length||fs.existsSync(path.join(out,key+'.bin')))){if(!existing.kinds.includes(kind))existing.kinds.push(kind);continue;}
  try{
  const tree=make(name,1,shrub),s=shape(tree);
  const models=[];
  if(!shrub||entries.some(([k,...ns])=>k!==2&&k!==13&&ns.includes(name))){
    for(const [ratio,budget] of (fullCatalog?[[.014,3200],[.004,1600],[.001,950]]:[[.025,4200],[.008,2100],[.001,1300]])){
      let lod=createMeshLOD(tree,ratio),model=packGeometry(lod,s);
      if(model.triangles>budget&&ratio>.001){lod.dispose();lod=createMeshLOD(tree,ratio*.4);model=packGeometry(lod,s);}
      models.push(model);lod.dispose();
    }
    saveModels(models,path.join(out,key+'.bin'));
  }
  const imgs=[fromTexture(tree.children[0]),fromTexture(tree.children[1]),...directions.map(([a,e])=>bake(tree,s,a,e))];
  const atlas=page(imgs,path.join(out,key+'.png'));
  const spec=byName.get(name);
  const entry={key,name,botanicalName:spec.botanicalName,regions:spec.regions,habitats:spec.habitats,tags:spec.tags,traits:spec.traits,kind:spec.kind,height:spec.height,kinds:[...new Set([...(existing?.kinds??[]),kind])],
    triangles:models.map(m=>m.triangles),radius:s.radius,width:s.width,atlas};
  if(existing)manifest[manifest.indexOf(existing)]=entry;else manifest.push(entry);
  tree.dispose();
  console.log(name,models.map(m=>m.triangles).join('/'),fs.statSync(path.join(out,key+'.png')).size);
  if(fullCatalog&&++added%10===0)checkpoint();
  }catch(e){if(!fullCatalog)throw e;failed++;console.warn('Failed to bake',name,e.message);}
}
if(fullCatalog){checkpoint();console.log('Full catalog checkpoint:',manifest.length,'assets,',added,'added,',failed,'failed');process.exit(failed?1:0);}
const plantPages={},plantCache=new Map(),plantGroups=new Map();
const plantGroup=family=>['ball','saguaro','spiked','prickly'].includes(family)?'cacti':
  ['dryshrub','sprig','desertflower','flowerbush','succulent','aloe'].includes(family)?'dry':
  ['oasisbush','oasisflower'].includes(family)?'warm':'common';
for(const [family,names] of Object.entries(flora)){
  const images=[],ents=[];
  for(const name of names){
    if(!byName.has(name)){console.warn('Missing plant',name);continue;}
    let p=plantCache.get(name);
    if(!p){
      const t=make(name,2,true),s=shape(t),w=Math.max(.16,s.width),h=1.05;
      p={image:bake(t,s,0,0,N,{w,h}),aspect:w/h};plantCache.set(name,p);t.dispose();
    }
    if(!p.image.some((v,i)=>i%4===3&&v>0))continue;
    images.push(p.image);ents.push({family,name,aspect:p.aspect,uv:[0,0,1,1],regions:byName.get(name).regions,habitats:byName.get(name).habitats});
  }
  if(!images.length)continue;
  const key=plantGroup(family),group=plantGroups.get(key)??{images:[],entries:[]};
  group.images.push(...images);group.entries.push(...ents);plantGroups.set(key,group);
}
for(const [key,group] of plantGroups){
  const file='proc-flora-'+key+'.png',meta=page(group.images,path.join(project,'public/assets/plants',file));
  plantPages['proc-'+key]={file,...meta,entries:group.entries};
}
for(const [kind,name] of [['corn','Maize'],['wheat','Bread Wheat']]){
  const t=make(name,3,true),s=shape(t),aspect=kind==='corn'?.7:1.0,
    rgba=new Uint8Array(N*N*4),count=kind==='corn'?3:7;
  for(let i=0;i<count;i++){
    const source=bake(t,s,i*2.399963,0,N,{w:Math.max(s.width,aspect),h:1.05});
    const width=kind==='corn'?74:48,height=Math.round(N*(.86+.14*Math.cos(i*17)));
    const ox=Math.round((i+.5)*N/count-width/2);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const at=4*(y*N+((ox+x+N)%N)),from=4*(Math.floor(y*N/height)*N+Math.floor(x*N/width));
      if(source[from+3]<100)continue;
      for(let k=0;k<3;k++)rgba[at+k]=Math.round(source[from+k]*(.88+.12*Math.sin(i*9)**2));
      rgba[at+3]=source[from+3];
    }
  }
  fs.writeFileSync(path.join(project,'public/assets/plants','proc-'+kind+'.png'),png(N,N,rgba));t.dispose();
}
fs.writeFileSync(path.join(project,'public/proctree-catalog.js'),'// Generated with ProcThreeTree v2.24.0 by scripts/prepare-proctree.mjs.\nexport const procSpecies='+JSON.stringify(manifest)+';\nexport const procDirections='+JSON.stringify(directions.map(vdir))+';\nexport const procPlantPages='+JSON.stringify(plantPages)+';\n');
fs.writeFileSync(path.join(published,'species-reference.json'),JSON.stringify(speciesCatalog.map(({name,botanicalName,kind,regions,habitats,tags,height})=>({name,botanicalName,kind,regions,habitats,tags,height}))));
const sourcePath=path.resolve(project,process.env.PROCTREE_SOURCE||'.local/proctree-kit/package/src/index.js');
fs.copyFileSync(path.resolve(path.dirname(sourcePath),'../LICENSE'),path.join(published,'LICENSE'));
console.log('Complete',manifest.length,Object.keys(plantPages).length);


