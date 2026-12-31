import {wdtTiles as readWdt} from './outland-catalog.mjs';
export {csvRecords,diffuseIds,pngRGBA} from './outland-catalog.mjs';

// Zone IDs and names verified against the cached 3.4.3.54261 AreaTable CSV.
export const ZONES=new Map([
  [3537,'Borean Tundra'],[495,'Howling Fjord'],[65,'Dragonblight'],
  [394,'Grizzly Hills'],[66,"Zul'Drak"],[3711,'Sholazar Basin'],
  [67,'The Storm Peaks'],[210,'Icecrown'],[2817,'Crystalsong Forest'],
  [4197,'Wintergrasp'],[4395,'Dalaran'],[4742,"Hrothgar's Landing"],
  [3477,'Azjol-Nerub']
]);

export const wdtTiles=buffer=>readWdt(buffer).map(tile=>({...tile,mapId:571}));

export function zoneForArea(id,areas){
  const seen=new Set();
  while(id&&!seen.has(id)){
    // This small Grizzly Hills subarea has no parent in the source AreaTable.
    if(id===4201)return ZONES.get(394);
    if(ZONES.has(id))return ZONES.get(id);
    seen.add(id);id=Number(areas.get(id)?.ParentAreaID);
  }
  return null;
}

export function mainlandZone(chunks,areas){
  const counts=new Map();
  for(const chunk of chunks){const zone=zoneForArea(chunk.areaId,areas);if(zone)counts.set(zone,(counts.get(zone)??0)+1);}
  return [...counts].sort((a,b)=>b[1]-a[1])[0]?.[0]??null;
}
