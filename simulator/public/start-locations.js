// Pre-Cataclysm starting areas. Scene X/Z correspond to WoW Y/X.
// Coordinates cross-checked against AzerothCore's playercreateinfo table.
import {ROAD_STARTS} from './road-starts.js?v=0.1.0-alpha.3-outland';
// Curated open road-junction starts on both Classic continents. Town positions
// cross-checked against AzerothCore game_tele; native terrain supplies the floor.
import {continents} from './continents.js?v=0.1.0-alpha.3-outland';
import {DOLOMITES_ID} from './dolomites-grid.js';
export const CROSSROADS=Object.freeze([
 {id:'crossroad-barrens',label:'The Crossroads',area:'The Crossroads · road junction',mapId:1,continent:'Kalimdor',x:-2650.76,z:-452.84,height:95.5209,heading:Math.PI},
 {id:'crossroad-goldshire',label:'Goldshire',area:'Goldshire · road junction',mapId:0,continent:'Eastern Kingdoms',x:-63,z:-9465,height:58,heading:Math.PI},
 {id:'crossroad-brill',label:'Brill',area:'Brill · road junction',mapId:0,continent:'Eastern Kingdoms',x:290.43,z:2259.25,height:34.1137,heading:Math.PI},
 {id:'crossroad-kharanos',label:'Kharanos',area:'Kharanos · road junction',mapId:0,continent:'Eastern Kingdoms',x:-483.398,z:-5597.31,height:396.981,heading:Math.PI},
 {id:'crossroad-razor-hill',label:'Razor Hill',area:'Razor Hill · road junction',mapId:1,continent:'Kalimdor',x:-4706.65,z:326.81,height:15.3665,heading:Math.PI},
 {id:'crossroad-thelsamar',label:'Thelsamar',area:'Thelsamar · road junction',mapId:0,continent:'Eastern Kingdoms',x:-2948.53,z:-5352.54,height:323.78,heading:Math.PI}
]);
export function randomCrossroad(random=Math.random){return CROSSROADS[Math.min(CROSSROADS.length-1,Math.max(0,Math.floor(random()*CROSSROADS.length)))];}
export const START_LOCATIONS=Object.freeze([
  {id:'mallorca',label:'Sa Calobra',area:'Serra de Tramuntana',mapId:DOLOMITES_ID,continent:'Mallorca',terrainOnly:true},
  {id:'vigo',label:'Vigo di Fassa',area:'Vigo di Fassa',mapId:DOLOMITES_ID,continent:'Dolomites',terrainOnly:true},
  {id:'dolomites',label:'Great Dolomites Road',area:'Bolzano to Cortina d’Ampezzo',mapId:DOLOMITES_ID,continent:'Dolomites',terrainOnly:true},
  ...ROAD_STARTS,
  ...CROSSROADS,
  {id:'orgrimmar',label:'Orgrimmar',area:'Orgrimmar',mapId:1,continent:'Kalimdor',x:-4373.64,z:1629.85,height:31.5573,objectFloorAtSpawn:true,heading:Math.PI+3.69762},
  {id:'ironforge',label:'Ironforge',area:'Ironforge',mapId:0,continent:'Eastern Kingdoms',x:-940.406,z:-4918.88,height:501.564,heading:Math.PI+5.42347,objectFloorAtSpawn:true},
  {id:'dalaran',label:'Dalaran',area:'Dalaran',mapId:0,continent:'Eastern Kingdoms',x:316,z:250,height:96.12,heading:0,objectFloorAtSpawn:true},
  {id:'undercity',label:'Undercity',area:'Undercity',mapId:0,continent:'Eastern Kingdoms',x:240.308,z:1584.14,height:-52.1534,heading:Math.PI+.041793,requiresCityFloor:true},
  {id:'thunder-bluff',label:'Thunder Bluff',area:'Thunder Bluff',mapId:1,continent:'Kalimdor',x:124.804,z:-1277.37,height:131.287,heading:Math.PI+5.22274},
  {id:'darnassus',label:'Darnassus',area:'Darnassus',mapId:1,continent:'Kalimdor',x:2249.21,z:9954.56,height:1334.7940582,heading:Math.PI/2},
  {id:'orc',label:'Valley of Trials',area:'Valley of Trials',mapId:1,continent:'Kalimdor',x:-4251.67,z:-618.518,height:38.718,heading:2.5},
  {id:'human',label:'Northsire',area:'Northshire',mapId:0,continent:'Eastern Kingdoms',x:-132.493,z:-8949.95,height:83.5312,heading:Math.PI},
  {id:'elf',label:'Elf',area:'Shadowglen',mapId:1,continent:'Kalimdor',x:832.463,z:10311.3,height:1326.41,heading:2.554727346410207},
  {id:'tauren',label:'Tauren',area:'Camp Narache',mapId:1,continent:'Kalimdor',x:-257.98,z:-2917.58,height:52.9968,heading:Math.PI},
  {id:'dwarf',label:'Coldridge Valley',area:'Coldridge Valley',mapId:0,continent:'Eastern Kingdoms',x:331.033,z:-6240.32,height:382.758,heading:3.035567346410207},
  {id:'undead',label:'Deathknell',area:'Deathknell',mapId:0,continent:'Eastern Kingdoms',x:1678.31,z:1676.71,height:121.67,heading:-.436332653589793},
  {id:'stormwind-crit',label:'Stormwind Crit',area:'Stormwind Keep · throne room',mapId:0,continent:'Stormwind Crit',x:342.2421227136,z:-8448.6985286668,height:120.8855400085,heading:-.93349,finishLine:{x:344,z:-8450,height:120.8855400085,heading:-.93349},room:'stormwind-crit',cityModel:7962574,requiresCityFloor:true,bounds:{minX:-25.05,maxX:1463.31,minZ:-9408.32,maxZ:-7920.22},cityPlacement:{type:'wmo',file:7962574,id:10047,p:[16527.376953125,101.9570083618164,25998.30078125],r:[0,38.5,0],s:1,bounds:[15603.361328125,2.15399169921875,24986.884765625,17091.712890625,378.55596923828125,26474.984375]}},
  ...[...continents.values()].filter(continent=>continent.pack).map(({id,name})=>({id:'road-map-'+id,label:name,area:'Selected map point',mapId:id,continent:name})),
  {id:'mirage-raceway',label:'Shimmering Flats',area:'Shimmering Flats',mapId:1,continent:'Kalimdor',x:-3927.64,z:-6221.35,height:-58.7495,heading:Math.PI+.807,room:'mirage-raceway'},
]);
export function tilesForMap(manifest,mapId){return new Map(manifest.tiles.filter(tile=>(tile.mapId??1)===mapId).map(tile=>[`${tile.x}/${tile.y}`,tile]));}
export function insideLocation(location,x,z){const b=location?.bounds;return (!location?.hasTerrain||location.hasTerrain(x,z))&&(!b||x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ);}
