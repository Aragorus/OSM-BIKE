import {Cover as C} from './earth-cover.js?v=naturalblend1';
import {naturalEcologyKind,ECOLOGY_SIDE,ECOLOGY_LEVELS} from './terrain-cover-blend.js?v=naturalblend1';

// Public 10 m data is sampled once per geographic cell, shared across every
// game tile and ride start. Never ship the global rasters with the client.
const step=256/12000,originY=84,originX=-180;
const COVER='https://mapproxy.terrascope.be/mapproxy/service';
const HEIGHT='https://tiledimageservices.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/10m_Tree_Canopy_Height/ImageServer';
const ECO='https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/Resolve_Ecoregions/FeatureServer/0/query';
const FLORA='https://api.inaturalist.org/v1/observations/species_counts';
const palette=[[0,100,0,10],[255,187,34,20],[255,255,76,30],[240,150,255,40],[250,0,0,50],[180,180,180,60],[240,240,240,70],[0,100,200,80],[0,150,160,90],[0,207,117,95],[250,230,160,100]];
export function worldCoverClass(r,g,b,a=255){
  if(a<128)return 0;
  let best=0,d=Infinity;
  for(const [x,y,z,code] of palette){const q=(r-x)**2+(g-y)**2+(b-z)**2;if(q<d){d=q;best=code;}}
  return d<=225?best:0;
}
const coverCode={10:C.wood,20:C.scrub,30:C.meadow,40:C.farm,50:C.urban,60:C.soil,70:C.snow,90:C.wetland,95:C.swamp,100:C.heath};
// Unknown canopy is -1, not zero. Short tree-covered pixels can be the
// natural shrubby canopy of chaparral, heath, maquis or regeneration.
export function ecologicalCover(code,height=-1){
  if(code===10&&height>=0&&height<3.2)return C.scrub;
  return coverCode[code]??0; // water polygons and shoreline remain OSM-derived
}
export function localBiomeZone(eco,zone){
  return ({1:'tropical',2:'tropical',3:'tropical',4:'temperate',5:'temperate',6:'boreal',7:'tropical',8:'temperate',9:'tropical',10:zone,11:'boreal',12:'mediterranean',13:'dry',14:'tropical'})[Number(eco?.biome)]??zone;
}
const normalize=s=>String(s??'').toLowerCase().trim().replace(/\s+/g,' ');
export function occurrenceEvidence(rows){
  const species=new Map(),genera=new Map();
  for(const row of rows??[]){
    const name=normalize(row.taxon?.name),rank=row.taxon?.rank,count=Number(row.count);
    if(!name||!Number.isFinite(count)||count<=0)continue;
    if(rank==='species'||rank==='subspecies'||rank==='variety'){
      const canonical=name.split(' ').slice(0,2).join(' ');
      species.set(canonical,(species.get(canonical)??0)+count);
    }
    const genus=name.split(' ')[0];genera.set(genus,(genera.get(genus)??0)+count);
  }
  return {species,genera};
}
export function observedSpeciesBonus(spec,evidence){
  if(!evidence)return 0;
  const name=normalize(spec.botanicalName),genus=name.split(' ')[0];
  const count=evidence.species.get(name.split(' ').slice(0,2).join(' '))??0;
  const related=evidence.genera.get(genus)??0;
  // Evidence is presence, not density. Absence of observations is not absence
  // of the plant, and no observation may bypass habitat/native-range checks.
  return Math.min(7,Math.log2(1+count)*1.25)+Math.min(1.75,Math.log2(1+related)*.23);
}
export function inferredPlantingKind(kind,canopy,photo,eco,slope=0){
  if(kind)return kind;
  if(canopy>=3.2)return C.wood;
  if(canopy>=.6&&canopy<3.2)return C.scrub;
  if(photo>.34&&(eco?.biome===12||slope>.4))return C.scrub;
  if(photo>.5)return C.wood;
  return 0;
}
export function woodySlopeLimit(kind,presence=0){
  if(kind===C.wood||kind===C.scrub||kind===C.heath)return .58;
  if(kind===0&&presence>.36)return .43;
  return .216;
}
export function applyEcology(grid,cover,heights){
  if(heights)grid.canopyHeight=Float32Array.from({length:4096},(_,i)=>heights[(Math.floor(i/64)+1)*66+i%64+1]??-1);
  const margin=grid.ecologyMargin;delete grid.ecologyMargin;
  if(!grid.materials||!grid.cover||(!cover&&!heights))return;
  // Keep the original coarse categorical samples for rendering only. Physical
  // cover and vegetation placement continue to use precisely the old classes.
  const coarse=Uint8Array.from({length:ECOLOGY_SIDE**2},(_,p)=>{
    const h=heights?.[p]??-1,code=cover?.[p]??0;
    return ecologicalCover(code,h)||(!code?(h>=3.2?C.wood:h>=.6?C.scrub:0):0);
  });
  const blend=margin??new Uint8Array(258*258).fill(ECOLOGY_LEVELS);
  let visual=false;
  // Only fill unclassified areas. Explicit mapped features win. Sampling
  // the apron preserves the material boundary across tile seams.
  for(let y=-1;y<=256;y++)for(let x=-1;x<=256;x++){
    const p=(Math.floor((y+.5)/4)+1)*66+Math.floor((x+.5)/4)+1;
    const index=(y+1)*258+x+1,i=2*index;
    if(grid.materials[i]){blend[index]=0;continue;}
    const k=coarse[p];
    if(!k){blend[index]=0;continue;}
    grid.materials[i]=k;
    if(!naturalEcologyKind(k))blend[index]=0;
    if(blend[index])visual=true;
    if(x>=0&&x<256&&y>=0&&y<256)grid.cover[y*256+x]=k;
  }
  if(visual){grid.ecologyCoarse=coarse;grid.ecologyBlend=blend;}
  for(let i=0;i<4096;i++)if(!grid.land[i])grid.land[i]=grid.cover[(4*(i>>6)+2)*256+4*(i%64)+2];
}
function cell(lat,lon){return [Math.floor((lon-originX)/step),Math.floor((originY-lat)/step)];}
function memo(limit,load){
  const cache=new Map();
  return key=>{
    if(cache.has(key)){const p=cache.get(key);cache.delete(key);cache.set(key,p);return p;}
    const p=Promise.resolve().then(()=>load(key)).catch(()=>null);
    cache.set(key,p);if(cache.size>limit)cache.delete(cache.keys().next().value);
    return p;
  };
}
function limiter(max){
  let active=0;const queue=[];
  const pump=()=>{while(active<max&&queue.length){const [job,resolve,reject]=queue.shift();active++;Promise.resolve().then(job).then(resolve,reject).finally(()=>{active--;pump();});}};
  return job=>new Promise((resolve,reject)=>{queue.push([job,resolve,reject]);pump();});
}
const url=(base,params)=>base+'?'+new URLSearchParams(params);
export function ecologySources(frame,signal,loader){
  const limit=limiter(4);
  const request=(kind,uri)=>limit(async()=>{
    signal?.throwIfAborted();
    const res=await loader.fetch(kind,uri,{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(6000)]):AbortSignal.timeout(6000),credentials:'omit'});
    if(!res.ok)throw Error('Ecology source unavailable');
    return res;
  });
  const wc=memo(48,async key=>{
    const [x,y]=key.split('/').map(Number),w=originX+x*step,n=originY-y*step;
    const res=await request('ecologyRaster',url(COVER,{SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetMap',LAYERS:'esa-worldcover-map-10m-2021-v2_map',STYLES:'',SRS:'EPSG:4326',BBOX:[w,n-step,w+step,n].map(v=>v.toFixed(9)).join(','),WIDTH:256,HEIGHT:256,FORMAT:'image/png',TRANSPARENT:'TRUE'}));
    const image=await createImageBitmap(await res.blob(),{colorSpaceConversion:'none'});
    if(image.width!==256||image.height!==256){image.close();return null;}
    const ctx=new OffscreenCanvas(256,256).getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);image.close();
    const d=ctx.getImageData(0,0,256,256).data;
    return Uint8Array.from({length:65536},(_,i)=>worldCoverClass(d[4*i],d[4*i+1],d[4*i+2],d[4*i+3]));
  });
  let lerc;
  const ch=memo(48,async key=>{
    const [x,y]=key.split('/').map(Number);
    const res=await request('ecologyRaster',HEIGHT+'/tile/13/'+y+'/'+x);
    lerc??=import('./vendor/lerc/LercDecode.es.js').then(async m=>{await m.load({locateFile:()=>new URL('./vendor/lerc/lerc-wasm.wasm',import.meta.url).href});return m;});
    const decode=await lerc,{pixels,mask,width,height}=decode.decode(await res.arrayBuffer());
    if(width!==256||height!==256)return null;
    return Float32Array.from(pixels[0],(v,i)=>!mask||mask[i]?v:-1);
  });
  const ecoregion=memo(64,async key=>{
    const [x,y]=key.split('/').map(Number),lon=originX+(x+.5)*step,lat=originY-(y+.5)*step;
    const res=await request('ecologyJson',url(ECO,{f:'json',geometry:lon+','+lat,geometryType:'esriGeometryPoint',inSR:4326,spatialRel:'esriSpatialRelIntersects',outFields:'ECO_NAME,BIOME_NUM,BIOME_NAME,REALM',returnGeometry:'false'})),json=await res.json(),a=json.features?.[0]?.attributes;
    return a?{name:a.ECO_NAME,biome:a.BIOME_NUM,biomeName:a.BIOME_NAME,realm:a.REALM}:null;
  });
  const flora=memo(24,async key=>{
    const [x,y]=key.split('/').map(Number),west=x/4,south=y/4;
    const res=await request('ecologyJson',url(FLORA,{iconic_taxa:'Plantae',quality_grade:'research',captive:'false',swlat:south,swlng:west,nelat:south+.25,nelng:west+.25,per_page:500}));
    return occurrenceEvidence((await res.json()).results);
  });
  async function sampleTiles(east,north,size,load,missing){
    const sample=Array.from({length:66*66},(_,k)=>{
      const [lat,lon]=frame.inverse(east-(k%66-.5)*size/64,north-(Math.floor(k/66)-.5)*size/64);
      const [x,y]=cell(lat,lon),col=Math.max(0,Math.min(255,Math.floor(((lon-originX)/step-x)*256))),row=Math.max(0,Math.min(255,Math.floor(((originY-lat)/step-y)*256)));
      return [x+'/'+y,row*256+col];
    });
    const data=new Map(await Promise.all([...new Set(sample.map(p=>p[0]))].map(async k=>[k,await load(k)])));
    if(![...data.values()].some(Boolean))return null;
    return Float32Array.from(sample,([k,i])=>data.get(k)?.[i]??missing);
  }
  return (east,north,size)=>{
    const [lat,lon]=frame.inverse(east-size/2,north-size/2);
    if(lat< -60||lat>83)return [null,null,null,null];
    const key=cell(lat,lon).join('/');
    return [sampleTiles(east,north,size,wc,0),sampleTiles(east,north,size,ch,-1),ecoregion(key),flora(Math.floor(lon*4)+'/'+Math.floor(lat*4))];
  };
}
