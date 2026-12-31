import {boundedPlantHeight} from './plant-size.js?v=ground-parallax-safe1';
import {extraCatalog} from './proctree-extra-catalog.js';
import {habitatScore,procRegion,procLocalTags} from './proctree-habitats.js';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
export const extraById=new Map(extraCatalog.map(s=>[s.id,s]));
export const extraByName=new Map(extraCatalog.map(s=>[normalize(s.name),s]));
export function normalize(s){return String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim();}
const byKind=new Map();
for(const a of extraCatalog){const l=byKind.get(a.kind)??[];l.push(a);byKind.set(a.kind,l);}
const cache=new WeakMap();
function hash(x,z,s=17){let h=Math.imul(Math.floor(x),73856093)^Math.imul(Math.floor(z),19349663)^Math.imul(s,83492791);h=Math.imul(h^(h>>>16),0x7feb352d);return ((h^(h>>>15))>>>0)/4294967296;}
const familyKinds={
 flower:['flower'],desertflower:['flower'],oasisflower:['flower'],gardenflower:['ornamental','flower'],
 berry:['berry'],leafy:['herb','berry'],willow:['herb'],thorn:['berry'],birch:['herb'],dryshrub:['herb'],oasisbush:['tropical'],sprig:['herb'],flowerbush:['ornamental','flower'],
 fern:['fern'],moss:['moss','liverwort'],ivy:['climber'],aloe:['succulent'],succulent:['succulent'],prickly:['cactus'],ball:['cactus'],saguaro:['cactus'],spiked:['succulent'],
 cattail:['aquatic','marsh'],dune:['marsh','herb'],dunedry:['marsh','herb'],
 debris:['debris'],fungus:['fungus'],shore:['shore'],rock:['rock'],lichen:['lichen'],bamboo:['bamboo'],tropical:['tropical'],
 ornamental:['ornamental','landscaping'],epiphyte:['epiphyte'],climber:['climber'],carnivorous:['carnivorous']
};
export const isExtraFamily=f=>!!familyKinds[f];
const habitatExtras={
 debris:['forest','woodland'],fungus:['forest','woodland'],shore:['beach','coastal'],rock:['rocky','outcrop','mountain','talus','stream','beach'],lichen:['rocky','forest','woodland'],
 gardenflower:['garden','cultivated','urban'],ornamental:['garden','urban','cultivated'],cattail:['marsh','riverbank','riparian','wetland','pond'],dune:['dunes','coastal','saltmarsh','beach'],dunedry:['dunes','coastal','saltmarsh','beach'],
 tropical:['tropical','rainforest','humid'],bamboo:['tropical','rainforest','forest','woodland'],epiphyte:['forest','rainforest','woodland','branches','canopy'],climber:['woodland','forest','garden','rainforest'],carnivorous:['bog','wetland','marsh','peat']
};
const has=(s,t)=>s.tags?.includes(t)||s.habitats?.includes(t);
function familyFilter(s,f,ctx){
 if(f==='rock'){
  if(/cliff face|rock arch|stalagmit|stalactit/i.test(s.name))return false;
  if((has(s,'volcanic')||has(s,'desert'))&&!ctx.volcanic&&ctx.zone!=='dry')return false;
  if(ctx.coastal)return s.habitats.some(t=>['beach','coastal','dunes'].includes(t));
  if(ctx.nearWater)return s.habitats.some(t=>['stream','riverbed','riparian'].includes(t));
  return s.habitats.some(t=>['mountain','alpine','woodland','forest','dry','scrub'].includes(t));
 }
 if(f==='shore')return ctx.coastal;
 if(f==='ornamental'&&/manicured lawn|sculpted box hedge/i.test(s.name))return false;
 if(['flower','gardenflower','flowerbush','ornamental','desertflower','oasisflower'].includes(f)&&/hardy kiwi|hop 'fuggle'|old man's beard|wild honeysuckle|white bryony|sweet pea/i.test(s.name))return false;
 if(f==='cattail'&&s.kind==='marsh'&&s.habitats.some(t=>['coastal','saltmarsh','dunes','beach'].includes(t))&&!ctx.coastal)return false;
 if(f==='cattail'&&s.kind==='aquatic')return s.tags.some(t=>['reed','marsh','riverbank','emergent','cattail','rush','sedge'].includes(t))||/reed|cattail|bulrush|duck potato|pickerelweed|alligator flag|sedge|arum/i.test(s.name);
 if(f==='ivy')return /ivy|creeping/i.test(s.name); // Ground cover only; other climbers use tree attachment sites.
 if(f==='aloe')return /aloe|agave/i.test(s.name);
 if(f==='prickly')return /pear|paddle|ears|tail/i.test(s.name);
 if(f==='ball')return /barrel|cushion|ball/i.test(s.name);
 if(f==='saguaro')return /saguaro|column|pipe/i.test(s.name);
 if(f==='spiked')return /agave|yucca|aloe/i.test(s.name);
 if(f==='desertflower')return s.habitats.some(t=>['dry','desert','arid','scrub','rocky','mediterranean'].includes(t));
 return true;
}
export function extraVariant(family,p,x,z,ctx={}){
 const kinds=familyKinds[family];if(!kinds)return null;
 const region=p.plantRegion??procRegion(p.latitude,p.longitude),local=p.localTags??procLocalTags(p.latitude,p.longitude),zone=p.zone,cover=ctx.cover??C.grass,elevation=ctx.elevation??0;
 let memo=cache.get(p);if(!memo)cache.set(p,memo=new Map());
 const key=[family,cover,Boolean(ctx.garden),Boolean(ctx.coastal),Boolean(ctx.nearWater),Math.floor(elevation/600)].join('/');
 let list=memo.get(key);
 if(!list){
  const extra=habitatExtras[family]??[],rows=[];
  for(const kind of kinds)for(const s of byKind.get(kind)??[]){
   if(!familyFilter(s,family,{...ctx,zone}))continue;
   const score=habitatScore(s,region,cover,zone,elevation,p.limit,local);
   if(!Number.isFinite(score))continue;
   const fit=extra.some(t=>has(s,t));
   if(extra.length&&!fit)continue;
   if(elevation>p.limit&&!(family==='rock'||family==='lichen'||has(s,'alpine')||has(s,'mountain')||has(s,'tundra')))continue;
   // Habitat tags must have evidence for natural plant placement; cultivated
   // garden specimens may use a climatically plausible non-native cultivar.
   if(score<4&&!fit&&!ctx.garden)continue;
   rows.push([s,score+(fit?5:0)]);
  }
  const max=Math.max(...rows.map(([,n])=>n));
  list=rows.filter(([,n])=>n>=max-2).map(([s])=>s).sort((a,b)=>a.id-b.id);
  memo.set(key,list);
 }
 if(!list.length)return null;
 // Two species per family per broad local block; avoids hundreds of draw calls.
 const idx=Math.floor(hash((p.regionX??0)+family.length,p.regionZ??0,22)*list.length),second=(idx+Math.max(1,Math.floor(list.length/2)))%list.length;
 const spec=list[hash(x*2,z*2,37)<.22?second:idx];
 return extraAsset(spec,family);
}
export function extraAsset(spec,family){
 const solid=['rock','debris','shore','landscaping','cactus','succulent'].includes(spec.kind);
 return {page:(solid?'proc-solid-':'proc-live-')+spec.id,layer:0,uv:[0,0,1,1],aspect:1.15,spec,solid};
}
export function extraAccent(cover,p,x,z,info){
 const {elevation=0,coastal=false,nearWater=false,garden=false}=info;
 if(info.shrub||info.reed)return null;
 let rows=[];
 if(garden)rows=[['ornamental',.1],['gardenflower',.23]];
 else if(cover===C.wood)rows=[['fern',.045],['debris',.022],['fungus',.022],['lichen',.012],['berry',.009],...(p.zone==='tropical'?[['bamboo',.025],['tropical',.025]]:[])];
 else if(coastal&&[C.sand,C.dune].includes(cover))rows=[['dune',.04]];
 else if(coastal&&cover===C.gravel)rows=[['shore',.055],['rock',.018],['dune',.04]];
 else if([C.rock,C.gravel].includes(cover))rows=[['rock',.065],['lichen',.012]];
 else if([C.wetland,C.reedbed,C.swamp,C.peat,C.saltmarsh].includes(cover))rows=[['cattail',.085],['carnivorous',.014],['moss',.025]];
 else if([C.meadow,C.grass,C.heath,C.scrub].includes(cover))rows=[['flower',.04],['fern',.014],['rock',.011],...(p.warm?[['succulent',.01]]:[])];
 let chance=hash(x*5,z*5,65);
 for(const [family,weight] of rows){
  if(chance>=weight){chance-=weight;continue;}
  const asset=extraVariant(family,p,x,z,{...info,cover});if(!asset)return null;
  let h=Number(asset.spec.height)||.4;
  if(family==='rock')h=Math.min(1.3,Math.max(.15,h));else if(family==='debris'||family==='shore')h=Math.min(.65,Math.max(.06,h));else h=Math.min(3,Math.max(.08,h));
  h=boundedPlantHeight(asset,family,h*(.8+.35*hash(x*7,z*7,33)),{natural:!garden});
  return {asset,family,height:h,flower:asset.spec.kind==='flower'||asset.spec.kind==='ornamental',band:h>.8?'shrub':'small'};
 }
 return null;
}
const cropNames=new Map();
for(const k of ['crop','plantation','berry','climber'])for(const s of byKind.get(k)??[]){
 cropNames.set(normalize(s.name),s);cropNames.set(normalize(s.botanicalName),s);
}
const aliases={'wheat':'Bread Wheat','corn':'Maize','maize':'Maize','sunflower':'Common Sunflower','sunflowers':'Common Sunflower','rapeseed':'Rapeseed','oilseed rape':'Rapeseed','coffee':'Arabica Coffee','cacao':'Cocoa Tree','cocoa':'Cocoa Tree','tea':'Tea Bush','cotton':'Upland Cotton','sugar cane':'Sugarcane','grapes':'Grapevine','grape':'Grapevine','vineyard':'Grapevine','strawberry':'Garden Strawberry','strawberries':'Garden Strawberry','beans':'Common Bean','peas':'Garden Pea','soya':'Soybean','soy':'Soybean','potatoes':'Potato','tomatoes':'Tomato','carrots':'Carrot','onions':'Onion','raspberries':'Red Raspberry','blackberries':'Blackberry Bramble','currants':'Redcurrant','canola':'Rapeseed','flax':'Fibre Flax'};
export function cropRecipe(tags,fallback){
 const labels=[tags?.crop,tags?.produce,tags?.species,tags?.['species:en']].filter(Boolean).flatMap(v=>String(v).split(';'));
 for(const label of labels){
  const n=normalize(label);
  const a=cropNames.get(n)||cropNames.get(normalize(aliases[n]))||cropNames.get(n.replace(/s$/,''));
  if(a)return a;
 }
 return extraByName.get(normalize({wheat:'Bread Wheat',corn:'Maize',sugarcane:'Sugarcane',cabbage:'Cabbage',vineyard:'Grapevine',sunflower:'Common Sunflower'}[fallback]))??null;
}
