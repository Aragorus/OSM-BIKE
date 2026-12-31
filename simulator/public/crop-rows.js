import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';
import {inside} from './osm-detail.js?v=building-gen1';

// Finite plant clusters, not continuous strips. Grain is represented by
// handfuls of stalks on two intersecting cutouts. Larger crops use smaller
// clusters or individual plants. Dimensions are metres; density is bounded.
export const cropLayouts={
  wheat:{spacing:1.75,length:2.45,width:2.15,jitter:.52,yaw:Math.PI},
  corn:{spacing:1.65,length:2.1,width:1.85,jitter:.36,yaw:1.3},
  sugarcane:{spacing:1.7,length:2.2,width:1.95,jitter:.42,yaw:1.5},
  sunflower:{spacing:1.6,length:1.85,width:1.45,jitter:.35,yaw:Math.PI},
  vineyard:{spacing:2.5,length:2.4,width:1.75,jitter:.12,yaw:.5,single:true},
  cabbage:{spacing:1.6,length:1.6,width:.85,jitter:.25,yaw:Math.PI,single:true},
  vegetables:{spacing:1.6,length:1.6,width:.76,jitter:.36,yaw:Math.PI,single:true}
};
const hash=(a,b=0,c=0)=>{let h=Math.imul(a|0,0x9e3779b1)^Math.imul(b|0,0x85ebca6b)^Math.imul(c|0,0xc2b2ae35);h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return ((h^(h>>>16))>>>0)/4294967296;};
const strHash=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);return h;};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const farm=c=>c===C.farm||c===C.vineyard;
const isParcel=z=>farm(z.code)||z.t?.crop||z.t?.produce||['farmland','vineyard','allotments','plant_nursery'].includes(z.t?.landuse);
const rect=(l,b,r,t)=>[[l,b],[r,b],[r,t],[l,t]];
const area=b=>(b[2]-b[0])*(b[3]-b[1]);
const contains=(p,x,z)=>x>=p.bounds[0]&&x<=p.bounds[2]&&z>=p.bounds[1]&&z<=p.bounds[3]&&inside([x,z],p.rings[0])&&!p.rings.slice(1).some(r=>inside([x,z],r));
const intersects=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];
const DEFAULT_BLOCK=256;
export function fallbackField(x,z){
  const i=Math.floor(x/DEFAULT_BLOCK),j=Math.floor(z/DEFAULT_BLOCK);
  return {fieldCentre:[(i+.5)*DEFAULT_BLOCK,(j+.5)*DEFAULT_BLOCK],fieldId:'inferred/'+i+'/'+j};
}
function fieldTags(p){
  const b=p.bounds;
  // Stable ids are available even if a vector feature is clipped. No
  // per-scenery-tile random seeds or per-cell crop changes.
  return {...p.t,fieldCentre:p.t?.fieldCentre??[(b[0]+b[2])*.5,(b[1]+b[3])*.5],fieldId:p.osmId??(p.vectorId!=null?'vector/'+p.vectorId:p.t?.fieldId)};
}
export function cropParcels(grid){
  const candidates=[...(grid.vegetationZones??[]).filter(isParcel).map(z=>({...z,priority:0})),...(grid.fields??[]).map(z=>({...z,priority:1}))];
  return candidates.filter(p=>p.rings?.[0]?.length>=3&&p.bounds&&area(p.bounds)>0).sort((a,b)=>a.priority-b.priority||area(a.bounds)-area(b.bounds)||String(a.osmId??a.vectorId??'').localeCompare(String(b.osmId??b.vectorId??'')));
}
export function parcelTagsAt(grid,x,z,parcels=cropParcels(grid)){
  const p=parcels.find(p=>contains(p,x,z));
  return p?fieldTags(p):fallbackField(x,z);
}
function heading(p){
  const bearing=Number(p.t?.['row:direction']);
  if(p.t?.['row:direction']!=null&&Number.isFinite(bearing))return ((90-bearing)*Math.PI/180+Math.PI*4)%Math.PI;
  // Clipped vector parcels have no reliable full-field orientation. An id
  // gives them a consistent heading across source tiles until detail arrives.
  if(p.vectorId!=null&&p.vectorClipped&&!p.osmId)return hash(strHash(p.vectorId))*Math.PI;
  if(p.synthetic)return Math.PI/12;
  let best=-1,angle=0;
  const r=p.rings[0];
  for(let i=0;i<r.length;i++){
    const a=r[i],b=r[(i+1)%r.length],dx=b[0]-a[0],dz=b[1]-a[1],d=dx*dx+dz*dz;
    const h=(Math.atan2(dz,dx)+Math.PI)%Math.PI;
    if(d>best+1e-6||Math.abs(d-best)<1e-6&&h<angle){best=d;angle=h;}
  }
  return angle;
}
// Seed a staggered lattice in world coordinates, then jitter each plant
// independently along and across the row. Each centre has exactly one tile
// owner. Yield per row to stay within the streaming generation budget.
export function* cropBundleSites(grid,height,describe){
  const e=grid.east*M,n=grid.north*M,span=TILE_SIZE*M,tile=[e-span,n-span,e,n],pSize=span/256;
  const parcels=cropParcels(grid).filter(p=>intersects(p.bounds,tile));
  // Tile-local spatial lookup preserves exact polygon ownership while avoiding
  // a linear scan of every field for every sample.
  const bins=Array.from({length:16*16},()=>[]),bin=(x,z)=>clamp(Math.floor((e-x)/span*16),0,15)+16*clamp(Math.floor((n-z)/span*16),0,15);
  for(const p of parcels){
    const [l,b,r,t]=p.bounds;
    for(let j=clamp(Math.floor((n-t)/span*16),0,15);j<=clamp(Math.floor((n-b)/span*16),0,15);j++)
    for(let i=clamp(Math.floor((e-r)/span*16),0,15);i<=clamp(Math.floor((e-l)/span*16),0,15);i++)bins[j*16+i].push(p);
  }
  const owner=(x,z)=>bins[bin(x,z)].find(p=>contains(p,x,z));
  const nearMapped=(x,z)=>owner(x-pSize,z)||owner(x+pSize,z)||owner(x,z-pSize)||owner(x,z+pSize);
  const coverAt=(x,z)=>grid.cover[clamp(Math.floor((n-z)/pSize),0,255)*256+clamp(Math.floor((e-x)/pSize),0,255)];
  const inferred=new Map(),types=new Map();
  for(let j=0;j<256;j++){
    if(j%8===0)yield [];
    for(let i=0;i<256;i++){
      const c=grid.cover[j*256+i];if(!farm(c))continue;
      const x=e-(i+.5)*pSize,z=n-(j+.5)*pSize,p=owner(x,z);
      if(p){if(!types.has(p)||c===C.vineyard)types.set(p,c);continue;}
      if(nearMapped(x,z))continue;
      const t=fallbackField(x,z),key=t.fieldId+'/'+c;
      if(inferred.has(key))continue;
      const [cx,cz]=t.fieldCentre,d=DEFAULT_BLOCK/2,b=[cx-d,cz-d,cx+d,cz+d];
      const f={t,bounds:b,rings:[rect(...b)],synthetic:true};inferred.set(key,f);types.set(f,c);
    }
  }
  // Raster cover may contain no interior cell centre for a very thin shape;
  // in that case there is not enough terrain coverage to render crops.
  const blocked=(x,z,margin)=>grid.blockGrass?.((e-x)/span,(n-z)/span)||grid.clearRoad&&!grid.clearRoad(x,z,Math.max(3,margin))||grid.clearTunnel&&!grid.clearTunnel(x,z,Math.max(.5,margin))||grid.buildingBounds?.some(([l,b,r,t])=>x>l-2&&x<r+2&&z>b-2&&z<t+2);
  for(const p of [...parcels,...inferred.values()]){
    const c=types.get(p);if(!c)continue;
    const desc=describe(fieldTags(p),c);if(!desc)continue;
    const layout=cropLayouts[desc.kind];if(!layout)continue;
    const seed=p.synthetic?strHash('inferred-field'):strHash(p.osmId??p.vectorId??JSON.stringify(p.bounds));
    const angle=heading(p);
    const dx=Math.cos(angle),dz=Math.sin(angle);
    const project=([x,z])=>[x*dx+z*dz,-x*dz+z*dx],world=(u,v)=>[u*dx-v*dz,u*dz+v*dx];
    const corners=rect(Math.max(tile[0],p.bounds[0]),Math.max(tile[1],p.bounds[1]),Math.min(tile[2],p.bounds[2]),Math.min(tile[3],p.bounds[3])).map(project);
    const us=corners.map(q=>q[0]),vs=corners.map(q=>q[1]);
    const loU=Math.min(...us),hiU=Math.max(...us),loV=Math.min(...vs),hiV=Math.max(...vs);
    const {spacing,length,width,jitter}=layout;
    const good=(x,z,margin=0)=>{
      const o=owner(x,z);
      return coverAt(x,z)===c&&(p.synthetic?!o&&!nearMapped(x,z):o===p)&&!blocked(x,z,margin);
    };
    for(let row=Math.floor(loV/spacing)-1;row<=Math.ceil(hiV/spacing)+1;row++){
      const sites=[];
      for(let index=Math.floor(loU/length)-2;index<=Math.ceil(hiU/length)+1;index++){
        const stagger=(row%2+2)%2*.5;
        const u=(index+.5+stagger+(hash(seed,row,index)-.5)*jitter)*length;
        const v=(row+.5+(hash(seed^0x13177,index,row)-.5)*jitter)*spacing;
        const [x,z]=world(u,v);
        if(x<=tile[0]||x>tile[2]||z<=tile[1]||z>tile[3]||!contains(p,x,z))continue;
        const w=width*(.83+.34*hash(seed^0x83a,row,index)),radius=w*.5;
        if(!good(x,z,radius))continue;
        const yaw=angle+(hash(seed^0x25a91,row,index)-.5)*layout.yaw;
        const wx=Math.cos(yaw)*w,wz=Math.sin(yaw)*w;
        // Test the footprint in all directions, including potential distant
        // billboard orientations, so cards do not overhang protected areas.
        const offsets=[[wx/2,wz/2],[-wx/2,-wz/2],[-wz/2,wx/2],[wz/2,-wx/2]];
        if(offsets.some(([ox,oz])=>!good(x+ox,z+oz,radius)))continue;
        const y=height(x,z),ys=offsets.map(([ox,oz])=>height(x+ox,z+oz));
        if(![y,...ys].every(Number.isFinite))continue;
        const dy=ys[0]-ys[1],dyCross=ys[2]-ys[3];
        if(Math.hypot(dy,dyCross)>w*.65)continue;
        sites.push({desc,x,z,y,dx:wx,dz:wz,dy,dyCross,heightScale:.80+.36*hash(seed^0x7f12,row,index),shade:.86+.24*hash(seed^0x7fd1,index,row)});
      }
      yield sites;
    }
  }
}
