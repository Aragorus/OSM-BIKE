import {jitterTreeRow} from './tree-variation.js';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {inside,metres} from './osm-detail.js?v=building-gen1';
import {speciesForm,speciesName} from './tree-species.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const hash=(x,z)=>{let n=Math.imul(Math.round(x*13),73856093)^Math.imul(Math.round(z*13),19349663);n=Math.imul(n^(n>>>16),0x7feb352d);return ((n^(n>>>15))>>>0)/4294967296;};
function parcelSpecies(tags,lat,lon){
  const supplied=speciesName(tags);
  if(supplied&&speciesForm(supplied)!==undefined)return supplied;
  if(supplied&&/apple|pear|plum|peach|cherr|almond|lemon|orange|citrus|olive/i.test(supplied))return supplied;
  // A coherent orchard uses one inferred species, not a random forest.
  return lat>=29&&lat<=45&&lon>=-12&&lon<=36?'olive':'apple';
}
function parcelAngle(zone){
  let angle=0,longest=0;const ring=zone?.rings?.[0]??[];
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1],l=dx*dx+dz*dz;
    if(l>longest){longest=l;angle=Math.atan2(dz,dx);}
  }
  return ((angle%Math.PI)+Math.PI)%Math.PI;
}
function contains(zone,x,z){
  const [l,b,r,t]=zone.bounds;
  return x>=l&&x<=r&&z>=b&&z<=t&&inside([x,z],zone.rings[0])&&!zone.rings.slice(1).some(ring=>inside([x,z],ring));
}
// Stable, cross-tile rows with explicit mapped trees taking precedence. Rows
// are inferred when OSM only contains an orchard polygon, not surveyed tree positions.
export function orchardSites({east,north,size,cover,vegetation=[],zones=[],latitude,longitude,occupied=()=>false,clear=()=>true,mapped=()=>false}){
  if(!cover?.includes(C.orchard))return [];
  const detailed=vegetation.filter(z=>z.t?.landuse==='orchard'&&z.rings?.[0]?.length>=3);
  const mappedZones=zones.filter(z=>z.code===C.orchard&&z.rings?.[0]?.length>=3);
  const parcels=[...new Set([...detailed,...mappedZones])],out=[];
  // Mapped detail outranks generalized vector parcels. Both outrank the raster-only fallback.
  const owner=(x,z)=>parcels.find(p=>contains(p,x,z));
  const tileCorners=[[east,north],[east-size,north],[east,north-size],[east-size,north-size]];
  for(const zone of [...parcels,null]){
    if(zone&&(zone.bounds[0]>=east||zone.bounds[1]>=north||zone.bounds[2]<=east-size||zone.bounds[3]<=north-size))continue;
    const tags=zone?.t??{},species=parcelSpecies(tags,latitude,longitude),olive=/olive|olea/i.test(species);
    const kind=olive?3:20,spacing=clamp(metres(tags['tree:spacing'])??(olive?7.4:5.8),4.5,12);
    const row=clamp(metres(tags['row:spacing'])??(olive?8.2:7.0),5.2,14);
    const a=parcelAngle(zone),ca=Math.cos(a),sa=Math.sin(a);
    const us=tileCorners.map(([x,z])=>ca*x+sa*z),vs=tileCorners.map(([x,z])=>-sa*x+ca*z);
    for(let j=Math.ceil(Math.min(...vs)/row-.5)-1;j<=Math.floor(Math.max(...vs)/row-.5)+1;j++)for(let i=Math.ceil(Math.min(...us)/spacing-.5)-1;i<=Math.floor(Math.max(...us)/spacing-.5)+1;i++){
      const u=(i+.5)*spacing,v=(j+.5)*row,[x,z]=jitterTreeRow(ca*u-sa*v,sa*u+ca*v,a,spacing,row,7);
      if(x>east||x<=east-size||z>north||z<=north-size)continue;
      const col=Math.floor((east-x)/size*256),r=Math.floor((north-z)/size*256);
      if(cover[r*256+col]!==C.orchard||owner(x,z)!==(zone??undefined)||occupied(x,z)||!clear(x,z,1.3)||mapped(x,z))continue;
      const h=metres(tags.height)??((olive?4.8:3.3)+hash(x,z)*(olive?1.7:1.6));
      out.push([x,z,h,kind,true,false,{species,crown:metres(tags.diameter_crown),mapped:false,orchard:true,row:true,heightKnown:metres(tags.height)>0}]);
    }
  }
  return out;
}
