import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
// ProcThreeTree uses continental and habitat tags rather than a precise range map.
export function procRegion(lat,lon){
  if(!Number.isFinite(lat)||!Number.isFinite(lon))return null;
  if(lon<-30)return lat>=12||(lat>=7&&lon<-76)?'north-america':'south-america';
  if(lon>=110&&lat<-10)return 'oceania';
  if(lat>=35&&lon<45)return 'europe';
  if(lat<35&&lon>=-20&&lon<51)return 'africa';
  return 'asia';
}
// Coarse geographic priors for the source catalog's available subregion tags.
// These boxes are intentionally generous, not country borders or native-range surveys.
const subregions=[
 ['uk',49,61,-9,2],['ireland',51,56,-11,-5],['scandinavia',54,72,4,32],['norway',57,72,4,32],['sweden',54,70,10,25],['finland',59,71,19,32],
 ['mediterranean',29,46,-12,37],['mediterranean-basin',29,46,-12,37],['spain',35,44,-10,5],['portugal',36,43,-10,-6],['italy',35,48,6,19],['france',42,52,-6,9],['czechia',47,52,11,20],['alps',43,49,5,17],['austria',46,50,9,18],['switzerland',45,48,5,11],
 ['usa',24,50,-126,-66],['canada',42,84,-142,-51],['mexico',14,33,-119,-86],['california',31,43,-125,-113],['pacific-northwest',40,53,-132,-117],['rockies-and-high-plains',29,52,-118,-99],['great-lakes',40,51,-93,-74],['michigan',41,49,-91,-81],['southeastern-us',24,38,-96,-74],['florida',24,32,-88,-79],['alaska',51,72,-170,-129],['central-america',7,19,-93,-76],['caribbean',9,27,-88,-58],
 ['south-africa',-35,-21,14,34],['southern-africa',-35,-10,10,42],['madagascar',-27,-11,42,51],['morocco',27,36,-14,-1],['canary-islands',27,30,-19,-13],['kenya',-5,6,33,42],
 ['brazil',-34,6,-74,-33],['colombia',-5,14,-80,-66],['ecuador',-6,3,-82,-74],['chile',-57,-17,-77,-65],['argentina',-56,-21,-74,-52],['amazon',-19,9,-79,-47],['andes',-56,13,-82,-65],['patagonia',-57,-37,-76,-61],['southern-andes',-56,-30,-76,-65],
 ['china',17,54,73,135],['japan',24,46,122,146],['korea',33,44,124,132],['india',6,36,68,98],['nepal',26,31,80,89],['himalayas',25,38,72,100],['himalayan-slopes',25,38,72,100],['southeast-asia',-11,29,92,141],['indonesia',-11,7,95,141],['siberia',49,78,59,180],
 ['australia',-44,-10,112,154],['eastern-australia',-39,-10,143,154],['western-australia',-36,-12,112,130],['tasmania',-45,-39,143,150],['new-zealand',-48,-33,165,180],['norfolk-island',-30,-28,167,169]
];
export function procLocalTags(lat,lon){return subregions.filter(([,a,b,c,d])=>lat>=a&&lat<=b&&lon>=c&&lon<=d).map(([name])=>name);}
const covers={
 [C.grass]:['grassland','meadow','pasture','urban'],[C.grassPitch]:['lawn','grassland'],
 [C.meadow]:['meadow','grassland','pasture'],[C.wood]:['woodland','forest','understorey','understory','edge'],
 [C.scrub]:['scrub','shrubland','thicket','rocky','edge'],[C.heath]:['heathland','moorland','heath','scrub'],
 [C.wetland]:['wetland','marsh','riparian','fen','wet-meadow'],[C.swamp]:['wetland','swamp','riparian'],
 [C.peat]:['bog','fen','moorland','wetland'],[C.reedbed]:['wetland','marsh','riparian'],
 [C.saltmarsh]:['saltmarsh','coastal','wetland'],[C.orchard]:['orchard','farmland'],[C.farm]:['farmland','field'],
 [C.rock]:['rocky','outcrop','dry'],[C.dune]:['dunes','coastal','sand'],[C.urban]:['urban','garden','street']
};
const climates={temperate:['temperate'],mediterranean:['mediterranean','dry','subtropical'],dry:['dry','desert','arid'],tropical:['tropical','rainforest','humid','subtropical'],boreal:['boreal','taiga','cold','temperate']};
export function habitatTags(cover,zone,elevation=0,limit=2200){
 const ground=covers[cover]??['grassland','woodland','scrub'];
 const mountain=elevation>Math.max(800,limit*.69)?['mountain','montane','alpine','highland','subalpine']:[];
 return {ground,climate:climates[zone]??[zone],mountain};
}
const tagSet=new WeakMap();
function habitats(s){let tags=tagSet.get(s);if(!tags){tags=new Set([...(s.habitats??[]),...(s.tags??[])]);tagSet.set(s,tags);}return tags;}
export function habitatScore(s,region,cover,zone,elevation,limit,local=[]){
 const regions=s.regions??[];
 if(region&&!regions.includes(region)&&!regions.includes('global'))return -Infinity;
 // Respect narrowly tagged island populations rather than spreading them across continents.
 const island=['madagascar','socotra','canary-islands','norfolk-island','new-zealand','tasmania'];
 const broad=['africa','asia','oceania','europe','north-america','south-america'];
 const specific=regions.filter(r=>!broad.includes(r));
 if(specific.length&&specific.every(t=>island.includes(t))&&!specific.some(t=>local.includes(t)))return -Infinity;
 const h=habitats(s),{ground,climate,mountain}=habitatTags(cover,zone,elevation,limit);
 const groundHit=ground.some(t=>h.has(t)),climateHit=climate.some(t=>h.has(t)),mountainHit=mountain.some(t=>h.has(t));
 // Habitat is a stronger constraint than broad continental membership. Avoid
 // desert, alpine, swamp, rainforest or orchard specialists on ordinary land.
 const specialist=['desert','arid','dunes','saltmarsh','swamp','rainforest','alpine','orchard','bog'];
 if(!groundHit&&!climateHit&&!mountainHit&&specialist.some(t=>h.has(t)))return -Infinity;
 return (groundHit?5:0)+(climateHit?3:0)+(mountainHit?5:0)+(regions.includes(region)?1:0)+(local.some(t=>regions.includes(t))?3:0)+(local.some(t=>s.nativeCountries?.includes(t))?4:0);
}
