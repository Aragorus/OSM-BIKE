// Coarse, deliberately stable geographic palettes, independent of tile imagery.
// Satellite observations control cover and colour, not which mesh is loaded.
export function vegetationClimate(latitude,longitude,island=false){
  if(island)return 'mediterranean';
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude))return 'temperate';
  const lat=Math.abs(latitude),lon=longitude;
  if(latitude>=30&&latitude<=45&&lon>=-12&&lon<=36)return 'mediterranean';
  if(lat>=57)return 'boreal';
  if((latitude>=16&&latitude<=34&&lon>=-17&&lon<=60)||
     (latitude>=24&&latitude<=38&&lon>=-118&&lon<=-103)||
     (latitude<=-19&&latitude>=-35&&lon>=115&&lon<=145)||
     (latitude<=-18&&latitude>=-33&&lon>=12&&lon<=29))return 'dry';
  if(lat<24)return 'tropical';
  return 'temperate';
}
const palettes=Object.freeze({
  mediterranean:{file:1068338,variant:1,palm:332398},
  temperate:{file:189754,variant:0,palm:371183},
  boreal:{file:203364,variant:2,palm:371183},
  tropical:{file:193074,variant:3,palm:196359},
  dry:{file:338535,variant:4,palm:332398}
});
export const zoneGrass=zone=>palettes[zone]??palettes.temperate;
