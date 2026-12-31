import {SpatialIndex,segmentBounds} from './osm-index.js';
import {boundsOf,inside,midpoint} from './osm-detail.js?v=building-gen1';
import {vegetationClimate} from './vegetation-zone.js';

// All results are inferences, not surveyed tags. Explicit OSM data remains
// untouched, and the same footprint and identity always produce the same seed.
const clamp=(v,l,r)=>Math.max(l,Math.min(r,v));
const lower=v=>String(v??'').toLowerCase();
const area=p=>Math.abs(p.reduce((a,q,i)=>a+q[0]*p[(i+1)%p.length][1]-q[1]*p[(i+1)%p.length][0],0))/2;
const extent=h=>h.bounds??boundsOf(h.p);
// ID-less vector tiles may reuse zero or a tile-local feature index. A
// footprint-derived key avoids colouring all of those houses identically.
export function buildingIdentity(h){
 const known=h.architectureId??h.osmId??(h.renderHeight!=null&&h.id>0?Math.floor(h.id/10):h.id);
 if(known&&known!=='0')return String(known);
 if(!h.bounds&&!h.p?.length)return String(known??0);
 const [x,z]=midpoint(extent(h));
 return 'footprint/'+Math.round(x*2)+'/'+Math.round(z*2);
}
export const buildingSeed=h=>{
 let n=2166136261;
 for(const c of buildingIdentity(h))n=Math.imul(n^c.charCodeAt(0),16777619);
 return n>>>0;
};
const random=(seed,salt)=>{let n=Math.imul(seed^salt,0x9e3779b1);n=Math.imul(n^(n>>>16),0x85ebca6b);return ((n^(n>>>13))>>>0)/4294967296;};
const pick=(xs,s,n)=>xs[Math.floor(random(s,n)*xs.length)];
const landUses={residential:'residential',commercial:'commercial',retail:'commercial',industrial:'industrial',warehouse:'industrial',farmyard:'rural',farmland:'rural',farm:'rural',orchard:'rural',vineyard:'rural',allotments:'rural',meadow:'rural',forest:'rural',wood:'rural',grassland:'rural'};
const useOf=z=>landUses[z.t?.landuse]??landUses[z.t?.subclass]??landUses[z.t?.natural];
export const buildingLandZones=zones=>(zones??[]).filter(z=>useOf(z)&&z.rings?.[0]?.length).map(z=>({rings:z.rings,bounds:z.bounds,osmId:z.osmId,t:{landuse:z.t?.landuse,subclass:z.t?.subclass,natural:z.t?.natural}}));
const smallKinds=new Set(['shed','garage','garages','carport','roof','greenhouse','hut','kiosk','toilets','toilet','utility','service','transformer_tower','substation','shelter','guardhouse','pumphouse']);
const farmKinds=new Set(['barn','farm_auxiliary','stable','cowshed','sty','slurry_tank','silo']);
const industry=new Set(['industrial','warehouse','manufacture','factory','hangar']);
const shops=new Set(['retail','commercial','shop','supermarket','mall','office','hotel','restaurant','cafe','bank']);
const homes=new Set(['house','detached','semidetached_house','terrace','bungalow','cabin','farm','farmhouse','residential','apartments','dormitory']);
const civic=new Set(['church','cathedral','chapel','mosque','synagogue','temple','castle','palace','civic','public','school','university','hospital','train_station','government','townhall']);
const towerKinds=new Set(['tower','water_tower','storage_tank','silo','windmill']);

// Deliberately conservative geographic priors, not national boundaries.
// Explicit addr:country or a trusted supplied country code takes precedence.
// Broad families are used at uncertain borders, never for legal geography.
export function buildingRegion(latitude,longitude,country){
 const lat=latitude,lon=longitude,c=lower(country).trim();
 const known={dk:'danish',no:'nordic',se:'nordic',fi:'nordic',is:'nordic',gb:'british',uk:'british',ie:'british',nl:'lowlands',be:'lowlands',de:'central',at:'central',ch:'central',fr:'french',it:'italian',es:'iberian',pt:'iberian',gr:'aegean',us:'american',ca:'american',jp:'eastAsian',kr:'eastAsian',cn:'eastAsian',in:'southAsian',au:'australian',nz:'australian',mx:'latinAmerican',br:'latinAmerican',za:'african',ma:'northAfrican',eg:'northAfrican',ae:'northAfrican',sa:'northAfrican',th:'southeastAsian',vn:'southeastAsian',id:'southeastAsian',ph:'southeastAsian'};
 if(known[c])return known[c];
 if(!Number.isFinite(lat)||!Number.isFinite(lon))return 'temperate';
 if(lat>=54.5&&lat<=57.9&&lon>=8&&lon<=15.3)return 'danish';
 if(lat>=49&&lat<=61&&lon>=-11&&lon<=1.8)return 'british';
 if(lat>=50.6&&lat<=53.6&&lon>=3.2&&lon<=6.5)return 'lowlands';
 if(lat>=54&&lat<=72&&lon>=4&&lon<=32)return 'nordic';
 if(lat>=42.5&&lat<=50.9&&lon>=-5&&lon<=7)return 'french';
 if(lat>=36.5&&lat<=46.8&&lon>=7.0&&lon<=18.6)return 'italian';
 if(lat>=35.8&&lat<=43.9&&lon>=-10&&lon<=4.5)return 'iberian';
 if(lat>=34.6&&lat<=42&&lon>=19&&lon<=30)return 'aegean';
 if(lat>=45&&lat<=55&&lon>=5&&lon<=35)return 'central';
 if(lat>=25&&lat<=70&&lon>=-170&&lon<=-52)return 'american';
 if(lat>=22&&lat<=54&&lon>=95&&lon<=150)return 'eastAsian';
 if(lat>=6&&lat<=36&&lon>=68&&lon<=98)return 'southAsian';
 if(lat>=-11&&lat<=29&&lon>=92&&lon<=141)return 'southeastAsian';
 if(lat>=-48&&lat<=-10&&lon>=110&&lon<=180)return 'australian';
 if(lat>=-56&&lat<25&&lon>=-118&&lon<=-33)return 'latinAmerican';
 if(lat>=14&&lat<=35&&lon>=-18&&lon<=60)return 'northAfrican';
 if(lat>=-35&&lat<14&&lon>=-18&&lon<=50)return 'african';
 return 'temperate';
}
export function buildingClimate(lat,lon,environment={}){
 if(['dry','tropical','mediterranean','temperate','boreal'].includes(environment.climate))return environment.climate;
 // Separate actual arid belts from humid equatorial places, not latitude alone.
 if(Number.isFinite(lat)&&Number.isFinite(lon)){
  if((lat>=15&&lat<=32&&lon>=-17&&lon<=59)||(lat>=24&&lat<=38&&lon>=-117&&lon<=-104)||
    (lat>=-30&&lat<=-16&&lon>=-77&&lon<=-69)||(lat>=-32&&lat<=-18&&lon>=12&&lon<=20)||
    (lat>=-34&&lat<=-20&&lon>=116&&lon<=141))return 'dry';
 }
 return vegetationClimate(lat,lon,environment.island);
}

// Profiles are deliberately compact: physical bay size, pitch, materials and
// a handful of silhouette/details. No new texture pages or per-building draws.
const styles={
 nordic:{pitch:.67,wall:'wood',roof:'slate',walls:['#9e5341','#e6ded0','#b9a579','#ccbdab'],roofs:['#55585a','#85473a','#5e6260'],bay:2.55,window:1.04,windowH:1.34,trim:'#e2ddd0',sill:true,eave:.20},
 danish:{pitch:.69,wall:'brick',roof:'tiles',walls:['#a8674d','#bf9160','#d3c5a6','#9a5142','#e1dcd0'],roofs:['#99513c','#a76147','#5e5b57'],bay:2.55,window:1.10,windowH:1.47,trim:'#c6b5a3',sill:true,eave:.13},
 british:{pitch:.65,wall:'brick',roof:'slate',walls:['#a37562','#88604d','#a9a28d','#c4b9a3'],roofs:['#514d49','#64625e','#735346'],bay:2.45,window:1.02,windowH:1.47,trim:'#ded7c9',sill:true,eave:.12},
 lowlands:{pitch:.74,wall:'brick',roof:'tiles',walls:['#885341','#ad7659','#ac9380','#d6c9b9'],roofs:['#924c3a','#595657','#a56649'],bay:2.45,window:1.10,windowH:1.65,trim:'#e3dace',sill:true,eave:.10},
 central:{pitch:.65,wall:'plaster',roof:'tiles',walls:['#ddd0b7','#e4d8c6','#b7a08a','#c7b8a2'],roofs:['#a25a43','#794b3c','#615c57'],bay:2.65,window:1.15,windowH:1.52,trim:'#c8b7a0',sill:true,eave:.18},
 french:{pitch:.57,wall:'stone',roof:'slate',walls:['#d4c6a9','#c0b9a6','#eadac1','#a99d88'],roofs:['#66645f','#9d5940','#575b65'],bay:2.7,window:1.02,windowH:1.65,trim:'#d8cdb8',shutters:'#718277',sill:true,eave:.14},
 mediterranean:{pitch:.36,wall:'plaster',roof:'tiles',walls:['#e4d5ba','#d2b88e','#e7deca','#c4ae8e','#d7c6b0'],roofs:['#ab6448','#985239','#b27b56'],bay:2.8,window:1.05,windowH:1.62,trim:'#d7c5aa',shutters:'#626e50',sill:true,eave:.18},
 italian:{pitch:.40,wall:'plaster',roof:'tiles',walls:['#f0e2c8','#f1e8dc','#d59d7c','#dbb86e','#e7c6a0','#c3c6b7','#cbbab5','#b7b0a1','#e6ceaa','#caa084','#e0d7c8'],roofs:['#a35c43','#b77857','#8b4e38','#a46b53','#98604d'],bay:2.7,window:1.04,windowH:1.68,trim:'#d8c5a8',shutters:'#5f725a',sill:true,eave:.18,balcony:true},
 iberian:{pitch:.34,wall:'plaster',roof:'tiles',walls:['#eee6d4','#e0cba9','#d1ad89','#e3d6c1','#c4a584'],roofs:['#ae6245','#9d573c','#c48660'],bay:2.85,window:1.03,windowH:1.49,trim:'#e2d4bc',shutters:'#796958',sill:true,eave:.15,balcony:true},
 aegean:{pitch:.31,wall:'plaster',roof:'tiles',walls:['#f0ede3','#e5decf','#d9d3bb','#eee7d7'],roofs:['#b66d50','#a35c43','#ddd6c9'],bay:2.75,window:1.02,windowH:1.38,trim:'#ded7c9',shutters:'#617b8a',sill:true,eave:.14},
 mallorcan:{pitch:.32,wall:'stone',roof:'tiles',walls:['#dac4a1','#c8ae8a','#e9dfcd','#d8c4a6','#bba488'],roofs:['#ad6142','#96503a','#bd7752','#a66b4c'],bay:2.9,window:1.04,windowH:1.53,trim:'#dbccb2',shutters:'#68704d',sill:true,eave:.15,balcony:true},
 alpine:{pitch:.68,wall:'stone',roof:'slate',walls:['#e1d5bc','#d9cdb4','#c0af95','#e9dfc9'],roofs:['#594c40','#5c5b55','#8e5840'],bay:2.65,window:1.20,windowH:1.36,trim:'#b49a7b',upperWood:true,eave:.30,balcony:true,sill:true},
 arid:{pitch:.08,wall:'plaster',roof:'',walls:['#d4b68f','#e3c9a4','#bda080','#e7d5b9'],roofs:['#cabb9e','#b9aa91','#d4c5a8'],bay:3.2,window:.90,windowH:1.10,trim:'#cbb190',parapet:true},
 tropical:{pitch:.59,wall:'plaster',roof:'tiles',walls:['#e9dcc7','#c8d3c2','#e4c8ad','#d5d4cb','#e3d9b8'],roofs:['#8e6651','#6b7b76','#a7684d'],bay:2.55,window:1.42,windowH:1.27,trim:'#d4d0be',eave:.32,awning:true,sill:true},
 eastAsian:{pitch:.52,wall:'plaster',roof:'tiles',walls:['#d4cbbd','#ebe0d2','#b9b6aa','#d0cfc5'],roofs:['#5c6262','#666d68','#93614d'],bay:2.5,window:1.48,windowH:1.30,trim:'#a99e8e',eave:.21,sill:true},
 american:{pitch:.52,wall:'wood',roof:'slate',walls:['#ddd7ca','#cac5ba','#b2b9b5','#aeb6a5','#c6ada0'],roofs:['#67635c','#55585a','#79695c'],bay:2.75,window:1.2,windowH:1.33,trim:'#e4e0d7',eave:.19,sill:true},
 temperate:{pitch:.53,wall:'plaster',roof:'tiles',walls:['#d9cbb6','#cec1b0','#eadfce','#b7aa97'],roofs:['#945b43','#66635c','#a56a4c'],bay:2.85,window:1.15,windowH:1.45,trim:'#cbbda9',sill:true,eave:.16},
 industrial:{pitch:.12,wall:'metal',roof:'',walls:['#b8bab6','#a5aba9','#d0c9bd','#959e9e'],roofs:['#747c7c','#90928b','#656e72'],bay:5.8,window:2.7,windowH:1.0,trim:'#7f8988',eave:.10},
 commercial:{pitch:.10,wall:'concrete',roof:'',walls:['#bfc2bd','#d0c8b9','#aaaead','#d3d1c5'],roofs:['#777d7d','#92938e','#656a6b'],bay:3.05,window:2.04,windowH:1.98,trim:'#9a9f9e',parapet:true},
 civic:{pitch:.57,wall:'stone',roof:'slate',walls:['#bdb4a0','#d7cebc','#a99580','#ba9e83'],roofs:['#5c6461','#75675d','#8a5847'],bay:3.2,window:1.10,windowH:2.2,trim:'#c5bba8',sill:true}
};
const localFinishes={
   mallorcan:['stone','stone','plaster','plaster','plaster','stone','brick'],
   iberian:['plaster','plaster','plaster','stone','brick','plaster'],
   mediterranean:['plaster','plaster','stone','plaster','brick'],
   aegean:['plaster','plaster','plaster','stone'],
   central:['plaster','plaster','brick','stone'],french:['stone','plaster','plaster','brick'],
   british:['brick','brick','plaster','stone'],lowlands:['brick','brick','plaster','brick'],
   nordic:['wood','wood','plaster','brick'],american:['wood','wood','plaster','brick'],
   alpine:['stone','plaster','stone','plaster'],temperate:['plaster','brick','stone','plaster'],
   arid:['plaster','plaster','stone'],tropical:['plaster','plaster','wood'],
   eastAsian:['plaster','plaster','wood','brick']
 };
export function buildingArchetype(h,context={}){
 const b=extent(h),size=area(h.p)-(h.holes??[]).reduce((n,r)=>n+area(r),0),span=Math.max(b[2]-b[0],b[3]-b[1]);
 const k=lower(h.kind),u=lower(h.use),kind=u&&u!=='yes'?u:k,level=Math.max(1,(h.levels??Math.floor(((h.h??h.renderHeight??6)-(h.base??0))/3))-(h.minLevel??0));
 const tall=level>=4||(h.h??h.renderHeight??0)-(h.base??0)>13;
 const detached=['house','detached','semidetached_house','bungalow','cabin','farmhouse','farm'].includes(kind)&&!h.genericBuilding;
 const block=tall||!detached&&level>=3&&(size>155||span>24)||kind==='apartments'||kind==='dormitory'||Boolean(h.holes?.length);
 const generic=h.genericBuilding??(!h.kind||h.kind==='yes'||h.kind==='building');
 if(h.utility||smallKinds.has(k)||smallKinds.has(kind)||size<=28||size<=45&&Math.min(b[2]-b[0],b[3]-b[1])<3.8)return 'utility';
 if(towerKinds.has(k)||towerKinds.has(kind))return 'tower';
 if(civic.has(k)||civic.has(kind)||['castle','monument','church','palace'].includes(h.historic))return 'civic';
 if(industry.has(k)||industry.has(kind))return 'industrial';
 if(farmKinds.has(k)||farmKinds.has(kind))return 'farm';
 if(shops.has(k)||shops.has(kind))return kind==='office'||tall?'office':'commercial';
 if(generic&&context.landUse==='industrial'&&size>100&&!tall)return 'industrial';
 if(generic&&context.landUse==='commercial'&&size>100)return tall?'office':'commercial';
 if(k==='farm'||k==='farmhouse'||kind==='farm'||kind==='farmhouse')return 'farmhouse';
 if(block)return 'block';
 if(context.landUse==='rural'||!context.landUse&&(context.density??0)<7&&size>45)return 'farmhouse';
 return homes.has(kind)||generic?'house':'house';
}
export function buildingDesign(h,environment={},context=h.buildingContext??{}){
 const seed=buildingSeed(h),archetype=buildingArchetype(h,context),region=buildingRegion(environment.latitude,environment.longitude,h.country??environment.country);
 const climate=buildingClimate(environment.latitude,environment.longitude,environment);
 const elevation=environment.elevation??0,relief=environment.relief??0;
 const mountain=relief>65&&elevation>250||elevation>1400&&relief>30||elevation>2300;
 const warm=climate==='tropical'&&elevation<1500;
 const b=extent(h),w=b[2]-b[0],d=b[3]-b[1],size=area(h.p),complex=h.p.length>4||Boolean(h.holes?.length);
 const year=Number.parseInt(h.startDate,10),historic=h.historic&&h.historic!=='no'||Number.isFinite(year)&&year<1945;
 let family=climate==='dry'?'arid':warm?'tropical':mountain?'alpine':climate==='mediterranean'||['italian','iberian','aegean','northAfrican'].includes(region)?'mediterranean':styles[region]?region:climate==='boreal'?'nordic':'temperate';
 if(['industrial','farm'].includes(archetype))family='industrial';
 if(['office','commercial'].includes(archetype)||/modern|international|brutalism/i.test(h.architecture??'')||h.wallMaterial==='glass')family='commercial';
 if(archetype==='civic')family='civic';
 if(archetype==='block'&&!historic&&year>=1980&&!h.wallMaterial)family='commercial';
 // Historic urban houses use the regional masonry family, not a chalet.
 if(archetype==='block'&&family==='alpine')family=climate==='mediterranean'?'mediterranean':'central';
 if(family==='mediterranean'&&['italian','iberian','aegean'].includes(region))family=region;
 if(family==='iberian'&&environment.latitude>=39&&environment.latitude<=40.1&&environment.longitude>=2.1&&environment.longitude<=3.6)family='mallorcan';
 const p=styles[family],block=archetype==='block',unit=archetype==='utility'||archetype==='tower',farm=archetype==='farm';
 const roofSafe=Math.min(w,d)<=24&&Math.max(w,d)<=48&&size<=720;
 let roofShape='flat';
 if(!h.base&&!h.part&&!h.flat&&!unit){
  if(block){
   if(!['arid','tropical','commercial'].includes(family)&&!h.holes?.length&&roofSafe&&(h.levels??(h.h??12)/3)<=4)
    roofShape=random(seed,3)<.60?'hipped':'flat';
   // A narrow courtyard block may have roofs along its wings, never one
   // ridge across the entire courtyard. Requires a valid skeleton.
   if(h.holes?.length&&h.p.length+h.holes.flat().length<=72&&size<2600&&['danish','lowlands','british','central','french','mediterranean','italian','iberian','aegean','mallorcan'].includes(family)&&(h.h??14)<19)
    roofShape='hipped';
  }else if(farm)roofShape=roofSafe?'gabled':'flat';
  else if(family==='industrial')roofShape=roofSafe&&size<430?'skillion':'flat';
  else if(family==='commercial')roofShape='flat';
  else if(family==='arid'||family==='aegean'&&random(seed,5)<.30)roofShape='flat';
  else if(roofSafe&&(!h.holes?.length||complex))roofShape=['tropical','mediterranean','italian','iberian','mallorcan','aegean'].includes(family)? (random(seed,2)<.74?'hipped':'gabled') :random(seed,2)<.82?'gabled':'hipped';
 }
 const italianMasonry=family==='italian'&&!h.wallMaterial&&!h.wallColor&&['house','farmhouse','block'].includes(archetype);
 const masonryChance=random(seed,251);
 const danishMasonry=family==='danish'&&!h.wallMaterial&&!h.wallColor&&['house','farmhouse','block'].includes(archetype);
 const skagen=danishMasonry&&environment.latitude>=57.65&&environment.latitude<=57.76&&environment.longitude>=10.47&&environment.longitude<=10.67;
 const danishPlaster=danishMasonry&&masonryChance<(skagen?.76:.44);
 // Inferred residential finish is a local mix, not one material across an
 // entire country. Keep regional majorities and respect explicit tags.

 const mixFinish=!italianMasonry&&!danishMasonry&&!h.wallMaterial&&!h.wallColor&&['house','farmhouse','block'].includes(archetype);
 const variedWall=mixFinish&&localFinishes[family]?pick(localFinishes[family],seed,251):null;
 const wall=danishPlaster?'plaster':italianMasonry&&masonryChance<(archetype==='farmhouse'?.34:.16)?'stone':italianMasonry&&masonryChance<.23?'brick':variedWall??(block&&['nordic','american','alpine'].includes(family)?'plaster':p.wall);
 const wallColour=danishMasonry?(danishPlaster?
   pick(skagen?['#e3bc60','#d7ae53','#e9c777','#eee4ce','#f0eadc','#d8c5a5','#e8d39b']:['#e1dcd0','#d3c5a6','#dcc07b','#e9e1d1','#bfa990'],seed,47):
   pick(['#a8674d','#bf9160','#9a5142','#ae765a','#b49a71'],seed,47)):italianMasonry&&wall==='stone'?pick(['#c9bba6','#b0a89b','#d9cebb','#a99e8e'],seed,47):italianMasonry&&wall==='brick'?pick(['#b27b61','#c39b77','#a77c66'],seed,47):
  variedWall==='brick'?pick(['#b47a61','#a36852','#c59977','#bd8969'],seed,47):
  variedWall==='stone'?pick(['#c5b8a2','#d5c6ad','#b5ada0','#cbb399'],seed,47):
  variedWall==='plaster'&&['iberian','mallorcan','mediterranean'].includes(family)?pick(['#eee7d7','#e3c9a0','#d3ac83','#f0e9dd','#d8b584','#e2c6bb','#c6c6b4'],seed,47):pick(p.walls,seed,47);
 const religious=['church','cathedral','chapel','mosque','synagogue','temple'].includes(h.kind);
 return {archetype,family,region,climate,mountain,seed,religious,roofShape:h.roofShape??roofShape,pitch:farm?.38:p.pitch*(.88+.24*random(seed,452)),
  wall,roof:p.roof,wallColour,roofColour:pick(skagen?['#a75b40','#a6573a','#b36a4a','#98513c','#a36348']:p.roofs,seed,613),trim:p.trim,
  bay:p.bay*(.94+.12*random(seed,29)),window:p.window,windowH:religious?3.25:p.windowH*(historic?1.12:1),historic:Boolean(historic),sill:p.sill&&!unit,shutters:p.shutters&&!block&&random(seed,71)<.75?p.shutters:null,
  eave:!unit&&!block&&!h.part&&!h.base?p.eave??0:0,upperWood:p.upperWood&&!h.wallMaterial&&!h.wallColor&&!block,
  awning:p.awning&&!block,balcony:(p.balcony||family==='mediterranean'&&block)&&!h.part&&random(seed,81)<.72,
  parapet:(p.parapet||family==='aegean')&&roofShape==='flat',chimney:!h.roofShape&&!h.roofHeight&&!h.part&&!h.base&&['house','farmhouse'].includes(archetype)&&!['arid','tropical','commercial','industrial'].includes(family)&&random(seed,109)<.65,frontEdge:context.frontEdge,detailBudget:unit?0:block?100:archetype==='office'||archetype==='industrial'?64:72};
}

// Sample mapped land use at the actual footprint rather than the terrain's
// broad "urban" mask. Prefer the smaller/surveyed polygon where uses overlap.
export function buildingContextResolver(zones=[],nearby=[],roads=[]){
 const land=new SpatialIndex(96),lots=new SpatialIndex(96),street=new SpatialIndex(64),seen=new Set();
 for(const zone of zones){
  const use=useOf(zone),rings=zone.rings;if(!use||!rings?.[0]?.length)continue;
  const bounds=zone.bounds??boundsOf(rings[0]);land.add({use,rings,size:area(rings[0]),raw:zone.osmId!=null},bounds);
 }
 for(const h of nearby){
  if(h.part||h.base||!h.p?.length)continue;
  const p=midpoint(extent(h)),id=h.osmId??h.id??p.map(Math.round).join('/');
  if(seen.has(id))continue;seen.add(id);lots.add(p,[...p,...p]);
 }
 for(const r of roads){
  if(!r.a||!r.b||r.tunnel||r.bridge||!['primary','secondary','tertiary','minor','residential','living_street','service','track','path','pedestrian','unclassified'].includes(r.c))continue;
  street.add(r,segmentBounds(r.a,r.b));
 }
 return h=>{
  const bounds=extent(h),p=midpoint(bounds),samples=[p,...h.p.slice(0,12)];
  const match=land.query(...bounds).filter(z=>samples.some(q=>inside(q,z.rings[0])&&!z.rings.slice(1).some(r=>inside(q,r))))
   .map(z=>({...z,hits:samples.reduce((n,q)=>n+Number(inside(q,z.rings[0])&&!z.rings.slice(1).some(r=>inside(q,r))),0)}))
   .sort((a,b)=>b.hits-a.hits||Number(b.raw)-Number(a.raw)||a.size-b.size||a.use.localeCompare(b.use))[0];
  const density=lots.around(p,85).filter(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<85).length;
  let frontEdge,closest=Infinity,longest=0;
  const winding=h.p.reduce((n,a,i)=>{const b=h.p[(i+1)%h.p.length];return n+a[0]*b[1]-a[1]*b[0];},0)>=0?1:-1;
  for(let i=0;i<h.p.length;i++){
   const a=h.p[i],b=h.p[(i+1)%h.p.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<2.8)continue;
   if(closest===Infinity&&len>longest){frontEdge=i;longest=len;}
   const q=[(a[0]+b[0])/2,(a[1]+b[1])/2],nx=winding*(b[1]-a[1])/len,nz=-winding*(b[0]-a[0])/len;
   for(const r of street.around(q,35)){
    const dx=r.b[0]-r.a[0],dz=r.b[1]-r.a[1],t=clamp(((q[0]-r.a[0])*dx+(q[1]-r.a[1])*dz)/(dx*dx+dz*dz||1),0,1);
    const x=r.a[0]+t*dx-q[0],z=r.a[1]+t*dz-q[1],dist=Math.hypot(x,z);
    if(x*nx+z*nz<.1*dist)continue;
    const score=dist+(r.c==='path'?3:0)+Math.max(0,4-len);
    if(score<closest){closest=score;frontEdge=i;}
   }
  }
  return {landUse:match?.use??(density>=7?'residential':'rural'),landUseSource:match?'mapped':'density',density,frontEdge};
 };
}
export function prepareBuildingDesign(h,environment,context){
 const buildingContext=context??h.buildingContext??{};
 return {...h,buildingContext,design:buildingDesign(h,environment,buildingContext)};
}
// A compact summary of the original DEM (before roads reshape it).
export function buildingEnvironment(latitude,longitude,values,metres=1){
 const samples=[];
 for(let z=0;z<=64;z+=8)for(let x=0;x<=64;x+=8){const v=values[z*65+x]*metres;if(Number.isFinite(v))samples.push(v);}
 samples.sort((a,b)=>a-b);
 return {latitude,longitude,elevation:samples[Math.floor(samples.length*.5)]??0,relief:(samples[Math.floor(samples.length*.9)]??0)-(samples[Math.floor(samples.length*.1)]??0)};
}
