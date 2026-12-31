// Stable texture-array indices. The offline packer consumes this same catalog.
export const materialFiles = [
  'Road Textures/grass.png','Road Textures/lush meadow grass.png','Road Textures/forest floor grass.png','Road Textures/dirt.png',
  'Other Textures/limestone.png','Other Textures/dark mountain rock.png','Other Textures/beach sand.png','Other Textures/plowed earth.png',
  'Road Textures/dry mediterranean grass.png','Road Textures/alpine grass.png','Road Textures/lawn grass.png','Road Textures/forest floor dirt.png',
  'Other Textures/sandstone.png','Other Textures/snow.png','Other Textures/wheat.png','Other Textures/dry stubble.png',
  'Road Textures/good asphalt.png','Road Textures/smooth gravel.png','Road Textures/chunky gravel.png','Road Textures/less chunky gravel.png',
  'Road Textures/gravel with stones.png','Road Textures/granite.png','Road Textures/interlocking pavemet.png','Road Textures/irregular coublestones.png',
  'Road Textures/regular coublestones.png','Road Textures/rectangular granite setts.png','Road Textures/10_red_brick_paving.png','Road Textures/11_concrete_road_slabs.png',
  'Road Textures/rectangular concrete slabs.png','Road Textures/15_grass_filled_paving_stones.png','Road Textures/mudd.png','Road Textures/wood chips.png','Road Textures/wood planks.png'
];
// Two alpha overlays occupy array layers 33/34, not base road-material IDs.
export const asphaltOverlays=['Road Textures/asphalt cracks.png','Road Textures/asphalt cracks and patches.png'];
export const LandTexture=Object.freeze({grass:0,meadow:1,forest:2,dirt:3,limestone:4,rock:5,sand:6,plowed:7,dry:8,alpine:9,lawn:10,forestDirt:11,sandstone:12,snow:13,wheat:14,stubble:15,asphalt:16,fineGravel:17,chunkyGravel:18,gravel:19,stonyGravel:20,granite:21,interlock:22,cobble:23,regularCobble:24,setts:25,brick:26,concreteRoad:27,slabs:28,grassPaver:29,mud:30,chips:31,planks:32});
const L=LandTexture;
// Only mapped farm tracks with a mixed/earth/grass surface are inferred
// to have wheel ruts. Do not apply this to every unpaved path.
export const TRACK_MATERIAL=33;
export const NATURAL_PATH_MATERIAL=34;
// Unspecified trails and explicitly natural walking/riding surfaces inherit the
// local terrain, rather than inventing a strip of imported gravel.
export function terrainRoadTexture(kind,attrs={},roadClass,subclass){
  const surface=String(attrs.surface??'').toLowerCase();
  const natural=/^(ground|earth|dirt|unpaved|grass|sand)$/.test(surface);
  const trail=['path','footway','bridleway','cycleway'].includes(roadClass)&&!['crossing','sidewalk','pedestrian','steps'].includes(subclass);
  const cycle=roadClass==='cycleway'||subclass==='cycleway';
  if(trail&&(natural||!surface&&!attrs.paved&&(!cycle||['sand','grass','dirt'].includes(kind))))return NATURAL_PATH_MATERIAL;
  return roadTexture(kind,attrs,roadClass);
}
export const twoTrack=(attrs={},roadClass)=>roadClass==='track'&&
  (!attrs.surface||/^(grass|ground|dirt|earth|unpaved)$/.test(attrs.surface))&&
  (['grade3','grade4','grade5'].includes(attrs.tracktype)||/^(grass|ground|dirt|earth)$/.test(attrs.surface??''));
export const roadTexture = (kind, attrs={}, roadClass) => {
  if(twoTrack(attrs,roadClass))return TRACK_MATERIAL;
  const s=String(attrs.surface??'').toLowerCase();
  if(/grass_paver|grass_paving/.test(s))return L.grassPaver;
  if(s==='brick')return L.brick;
  if(s==='sett')return L.setts;
  if(s==='cobblestone:flattened')return L.regularCobble;
  if(s==='cobblestone')return L.cobble;
  if(s==='paving_stones')return L.interlock;
  if(s==='granite')return L.granite;
  if(s==='concrete:plates'||s==='concrete:lanes')return L.concreteRoad;
  if(s==='fine_gravel'||s==='compacted')return L.fineGravel;
  if(s==='pebblestone')return L.stonyGravel;
  if(s==='gravel'&&['bad','very_bad','horrible'].includes(attrs.smoothness))return L.chunkyGravel;
  if(s==='mud')return L.mud;
  if(s==='woodchips')return L.chips;
  if(kind==='concrete')return ['path','footway','pedestrian'].includes(roadClass)?L.slabs:L.concreteRoad;
  return ({road:L.asphalt,concrete:L.slabs,cobble:L.cobble,gravel:L.gravel,dirt:L.dirt,sand:L.sand,wood:L.planks,grass:L.grass})[kind]??L.asphalt;
};
// Shader UVs repeat in real metres, not once per road segment or tile.
export const repeatMetres=Object.freeze(materialFiles.map((_,i)=>({16:2,17:1.5,18:1.5,19:.75,20:2,21:2,22:2,23:2.4,24:2.4,25:3,26:2,27:6,28:1.5,29:2,30:3,31:2,32:3})[i]??3));
// Approximate relief in metres per unit of perceived texture brightness.
// This is a lighting signal, not displacement or a change to ride physics.
// Chunky gravel/cobbles get more relief than tarmac, grass or wet mud.
export const groundReliefMetres=Object.freeze(materialFiles.map((_,i)=>({
  0:.042,1:.041,2:.036,3:.018,6:.009,7:.031,8:.039,9:.036,10:.016,11:.034,
  13:.008,14:.018,15:.022,16:.004,17:.022,18:.056,19:.032,20:.047,
  21:.014,22:.024,23:.038,24:.031,25:.024,26:.018,27:.012,28:.016,29:.029,
  30:.008,31:.033,32:.009
})[i]??0));
// These are categorical visual condition codes, not a severity number.
// Preserve legacy 0/1/2 codes for untagged, poor and severely damaged roads.
export const AsphaltCondition=Object.freeze({unknown:0,poor:1,severe:2,good:3,intermediate:4,majorUnknown:5});
const asphaltConditions={excellent:3,very_good:3,good:3,new:3,perfect:3,
  intermediate:4,fair:4,moderate:4,average:4,satisfactory:4,
  bad:1,poor:1,very_bad:2,horrible:2,very_horrible:2,impassable:2,very_poor:2};
const primaryRoads=new Set(['motorway','trunk','primary','secondary','motorway_link','trunk_link','primary_link','secondary_link']);
export function roadWearLevel(attrs={},id=L.asphalt,roadClass,subclass){
  if(id!==L.asphalt)return AsphaltCondition.unknown;
  // Surface-specific condition is more direct than an OSM smoothness rating,
  // which describes rideability rather than specifically the presence of cracks.
  for(const value of [attrs['surface:condition'],attrs.condition,attrs.smoothness]){
    const key=String(value??'').trim().toLowerCase().replace(/[- ]+/g,'_');
    if(Object.hasOwn(asphaltConditions,key))return asphaltConditions[key];
  }
  // Road hierarchy is only a conservative fallback, never proof of condition.
  return primaryRoads.has(roadClass)||primaryRoads.has(subclass)?AsphaltCondition.majorUnknown:AsphaltCondition.unknown;
}
// Preserve original material codes, with synthetic two-track 33 and natural path 34.
export const packRoadMaterial=(id,wear=0)=>id+1+40*wear;
export const unpackRoadMaterial=byte=>({id:byte%40-1,wear:Math.floor(byte/40)});
// Deck vertices use floats, so reserve the next byte as a tunnel flag. The
// whole terrain condition byte (including 3/4/5) remains intact.
export const DECK_TUNNEL_FLAG=256;
export const packDeckMaterial=(id,wear=0,tunnel=false)=>packRoadMaterial(id,wear)+(tunnel?DECK_TUNNEL_FLAG:0);
export const unpackDeckMaterial=code=>({...unpackRoadMaterial(code%DECK_TUNNEL_FLAG),tunnel:code>=DECK_TUNNEL_FLAG});
export async function localGround(signal){
  const response=await fetch(new URL('./assets/ground/materials-v2.png',import.meta.url),{signal});
  if(!response.ok)throw Error('Local terrain pack HTTP '+response.status);
  const bitmap=await createImageBitmap(await response.blob(),{colorSpaceConversion:'none'});
  try{
    const all=[...materialFiles,...asphaltOverlays],n=256,cols=8,rows=Math.ceil(all.length/cols);
    if(bitmap.width!==n*cols||bitmap.height!==n*rows)throw Error('Invalid terrain pack dimensions');
    const canvas=document.createElement('canvas');canvas.width=canvas.height=n;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    return all.map((_,i)=>{
      ctx.clearRect(0,0,n,n);
      ctx.drawImage(bitmap,(i%cols)*n,Math.floor(i/cols)*n,n,n,0,0,n,n);
      return new Uint8Array(ctx.getImageData(0,0,n,n).data.buffer);
    });
  }finally{bitmap.close();}
}
