import clip from './vendor/polygon-clipping.js';
import {owns,midpoint,boundsOf,inside} from './osm-detail.js?v=building-gen1';
import {SpatialIndex} from './osm-index.js';

const polygon=h=>[h.p,...(h.holes??[])];
function ringKey(ring){
  const pts=ring.map(([x,z])=>Math.round(x*100)+','+Math.round(z*100));
  if(pts.length>1&&pts[0]===pts.at(-1))pts.pop();
  let first=0;
  for(let i=1;i<pts.length;i++)if(pts[i]<pts[first])first=i;
  const forward=pts.slice(first).concat(pts.slice(0,first)),reverse=[forward[0],...forward.slice(1).reverse()];
  return [forward.join(';'),reverse.join(';')].sort()[0];
}
function key(h){
  return [h.base??0,ringKey(h.p),...(h.holes??[]).map(ringKey).sort()].join('|');
}
function unique(list){
  const seen=new Map();
  for(const h of list){
    if(!h.p||h.p.length<3)continue;
    const k=key(h),old=seen.get(k);
    if(!old||(!old.explicitHeight&&h.explicitHeight))seen.set(k,h);
  }
  return [...seen.values()];
}
function area(p){
  let sum=0;
  for(let i=0,j=p.length-1;i<p.length;j=i++)sum+=p[j][0]*p[i][1]-p[j][1]*p[i][0];
  return Math.abs(sum)/2;
}
const netArea=([outer,...holes])=>area(outer)-holes.reduce((sum,h)=>sum+area(h),0);
function intersectionArea(a,b){
  try{return clip.intersection(polygon(a),polygon(b)).reduce((acc,r)=>acc+netArea(r),0);}
  catch{return 0;}
}
// Only discard a volume that is inside a taller solid from floor to roof.
// The sub-metre tolerance handles vector rounding along a common wall.
function enclosed(h,other){
  if(!((other.h??other.renderHeight)>(h.h??h.renderHeight))||(other.base??0)>(h.base??0))return false;
  const [l,b,r,t]=h.bounds,[x,y,u,v]=other.bounds;
  if(l<x-.5||b<y-.5||r>u+.5||t>v+.5)return false;
  const size=netArea(polygon(h));
  return size>0&&intersectionArea(h,other)>=size-Math.min(1,size*.04);
}
function matches(v,h,sameSource=false){
  if(Math.abs((v.base??0)-(h.base??0))>.5)return false;
  const [l,bottom,r,top]=v.bounds,[x,y,u,w]=h.bounds;
  const overlap=Math.max(0,Math.min(r,u)-Math.max(l,x))*Math.max(0,Math.min(top,w)-Math.max(bottom,y));
  if(!overlap)return false;
  if(!sameSource&&h.osmId!=null&&(h.osmId===v.id||h.osmId===Math.floor(v.id/10)))return true;
  const a=netArea(polygon(v)),b=netArea(polygon(h));
  const required=(sameSource ? .92 : .72)*Math.max(a,b);
  if(Math.min(overlap,a,b)<required)return false;
  return intersectionArea(v,h)>required;
}

// Collapse independently mapped or differently simplified copies within a
// source. Pick a stable winner even if neighbouring tiles arrive in reverse.
function distinct(list){
  const index=new SpatialIndex(),out=[];
  const quality=h=>4*Number(Boolean(h.holes?.length))+2*Number(Boolean(h.explicitHeight))+Number(Boolean(h.levels));
  for(const h of unique(list).sort((a,b)=>quality(b)-quality(a)||(a.id??0)-(b.id??0)||
      a.bounds[0]-b.bounds[0]||a.bounds[1]-b.bounds[1])){
    if(index.query(...h.bounds).some(p=>matches(h,p,true)))continue;
    index.add(h,h.bounds);out.push(h);
  }
  return out;
}
const cache=new WeakMap();
function buildingIndex(source){
  if(cache.has(source))return cache.get(source);
  const index=new SpatialIndex();
  for(const h of source)index.add(h,h.bounds);
  cache.set(source,index);
  return index;
}
// Reconcile partially overlapping footprints from different sources before
// triangulation. Only same-base solids compete here; upper storeys keep
// their vertical separation. Retain the owner's original anchor after cuts.
function subtractOverlaps(rows){
  const accepted=new SpatialIndex(),out=[];
  const height=h=>h.h??h.renderHeight??0;
  const order=(a,b)=>b.priority-a.priority||height(b.h)-height(a.h)||
    (a.h.id??0)-(b.h.id??0)||a.h.bounds[0]-b.h.bounds[0]||a.h.bounds[1]-b.h.bounds[1];
  for(const entry of rows.sort(order)){
    const {h}=entry,[l,b,r,t]=h.bounds;
    const conflicts=accepted.query(l,b,r,t).filter(other=>{
      if(Math.abs((h.base??0)-(other.base??0))>.12)return false;
      const [x,y,u,v]=other.bounds;
      return Math.min(r,u)-Math.max(l,x)>.015&&Math.min(t,v)-Math.max(b,y)>.015&&intersectionArea(h,other)>.035;
    });
    let pieces=[h];
    if(conflicts.length){
      try{
        const result=clip.difference(polygon(h),...conflicts.map(polygon));
        pieces=result.filter(poly=>{
          const size=netArea(poly),box=boundsOf(poly[0]);
          // Tiny rounding slivers at the sides of duplicate footprints
          // cannot be meaningfully reconstructed as individual buildings.
          return size>=.5&&Math.min(box[2]-box[0],box[3]-box[1])>.22&&
            !(entry.priority===0&&size<1.5);
        }).map(([outer,...inner])=>{
          const p=outer.slice(0,-1);
          return {...h,p,holes:inner.map(r=>r.slice(0,-1)),bounds:boundsOf(p)};
        });
      }catch{} // Invalid source geometry falls back to the original.
    }
    for(const piece of pieces){accepted.add(piece,piece.bounds);out.push({...entry,h:piece});}
  }
  return out;
}

// Polygon subtraction can leave one long edge facing several shorter
// neighbours. Insert their shared endpoints before storefront assignment
// so the facade renderer suppresses the buried party walls on both sides.
function alignSharedEdges(rows){
  const eps=.0001,index=new SpatialIndex(24);
  const box=(a,b)=>[Math.min(a[0],b[0])-eps,Math.min(a[1],b[1])-eps,
    Math.max(a[0],b[0])+eps,Math.max(a[1],b[1])+eps];
  for(const {h} of rows){
    if(h.base>0)continue;
    for(const ring of polygon(h))for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length];
      index.add({a,b,h},box(a,b));
    }
  }
  return rows.map(row=>{
    const {h}=row;if(h.base>0)return row;
    let changed=false;
    const rings=polygon(h).map(ring=>{
      const points=[];
      for(let i=0;i<ring.length;i++){
        const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
        points.push(a);if(len<.1)continue;
        const cuts=[];
        for(const other of index.query(...box(a,b))){
          if(other.h===h)continue;
          const project=p=>[(p[0]-a[0])*dx/len+(p[1]-a[1])*dz/len,
            Math.abs((p[0]-a[0])*dz-(p[1]-a[1])*dx)/len];
          const [l,dl]=project(other.a),[r,dr]=project(other.b);
          if(dl>eps||dr>eps||Math.min(len,Math.max(l,r))-Math.max(0,Math.min(l,r))<.05)continue;
          for(const d of [l,r])if(d>.01&&d<len-.01)cuts.push(d);
        }
        let last=0;
        for(const d of cuts.sort((a,b)=>a-b))if(d-last>.01){
          changed=true;points.push([a[0]+dx*d/len,a[1]+dz*d/len]);last=d;
        }
      }
      return points;
    });
    if(!changed||rings[0].length>800)return row;
    return {...row,h:{...h,p:rings[0],holes:rings.slice(1)}};
  });
}

// Only the tile owning the original midpoint emits the pieces, even when a
// subtraction splits the footprint or moves its centre across a boundary.
export function mergeBuildings(vector,detail,e,n,s,nearby){
  const index=buildingIndex(detail?.buildings??[]);
  const owned=h=>owns(midpoint(h.bounds),e,n,s);
  const raw=index.query(e-s-30,n-s-30,e+30,n+30);
  const parts=distinct(raw.filter(h=>h.part));
  const parents=distinct(raw.filter(h=>!h.part));
  const canonical=new SpatialIndex();
  for(const h of [...parents,...parts])canonical.add(h,h.bounds);
  const matched=new Map(),out=[],rawParents=new Set(parents);
  for(const v of distinct(vector)){
    const best=canonical.query(...v.bounds).find(h=>matches(v,h));
    if(best)matched.set(best,v);
    else parents.push(v);
  }
  const solids=new SpatialIndex();
  for(const p of parts)solids.add(p,p.bounds);
  for(const h of parents){
    const v=matched.get(h);
    const parent=v?{...v,...h,h:h.h??v.h,flat:h.roofShape?h.flat:v.flat,
      explicitHeight:h.explicitHeight||v.explicitHeight,levels:h.levels??v.levels}:{...h};
    const base=parent.base??0;
    // A residential upper part on the same footprint begins at its mapped
    // minimum level. Do not extrude the parent through those storeys.
    const upper=canonical.query(...h.bounds).filter(p=>p.part&&(p.base??0)>base+.2&&
      (p.h??Infinity)>p.base&&intersectionArea(h,p)>=netArea(polygon(h))*.97)
      .sort((a,b)=>a.base-b.base)[0];
    if(upper&&(!parent.h||parent.h>upper.base+.05)){
      parent.h=upper.base;parent.explicitHeight=true;parent.roofShape='flat';parent.roofHeight=0;parent.flat=true;
      parent.levels=upper.minLevel??Math.max(1,Math.round((upper.base-base)/3));
    }
    const original=v&&Math.hypot(...midpoint(v.bounds).map((x,i)=>x-midpoint(h.bounds)[i]))<2?v:h;
    const own=owned(original),priority=rawParents.has(h)?2:0;
    const add=piece=>{solids.add(piece,piece.bounds);out.push({h:piece,own,priority});};
    const cuts=canonical.query(...h.bounds).filter(p=>p.part&&p.p?.length>=3&&
      (p.base??0)<=base+.05&&(p.h??Infinity)>base);
    if(!cuts.length){
      add(parent);
      continue;
    }
    try{
      const remaining=clip.difference(polygon(h),...cuts.map(polygon));
      for(const [outer,...inner] of remaining){
        if(area(outer)<.5)continue;
        // The triangulator expects open rings.
        const p=outer.slice(0,-1);
        const piece={...parent,p,holes:inner.map(r=>r.slice(0,-1)),bounds:boundsOf(p)};
        add(piece);
      }
    }catch{add(parent);} // Keep usable geometry when a source polygon is invalid.
  }
  const mappedParts=parts.map(part=>{
    const point=midpoint(part.bounds),[l,b,r,t]=part.bounds;
    const parent=canonical.query(...part.bounds).filter(h=>!h.part&&
      h.bounds[0]<=l+.5&&h.bounds[1]<=b+.5&&h.bounds[2]>=r-.5&&h.bounds[3]>=t-.5&&
      inside(point,h.p)&&!h.holes?.some(ring=>inside(point,ring)))
      .sort((a,b)=>area(a.p)-area(b.p)||(a.osmId??a.id??0)-(b.osmId??b.id??0))[0];
    if(!parent)return part;
    const inherited={...part,architectureId:parent.osmId??parent.id};
    for(const k of ['wallMaterial','wallColor','roofColor','roofMaterial','architecture'])
      if(inherited[k]==null&&parent[k]!=null)inherited[k]=parent[k];
    if(!part.roofShape||part.roofShape===parent.roofShape){
      for(const k of ['roofShape','roofDirection','roofOrientation','roofHeight','roofAngle'])
        if(inherited[k]==null&&parent[k]!=null)inherited[k]=parent[k];
    }
    inherited.flat=inherited.roofShape==='flat';
    if(part.h==null&&parent.h>(part.base??0)){
      inherited.h=parent.h;inherited.explicitHeight=parent.explicitHeight;
      if(!part.base)inherited.levels=parent.levels;
    }
    return inherited;
  });
  const rows=[...mappedParts.map((h,i)=>({h,own:owned(parts[i]),priority:3})),...out];
  const visible=alignSharedEdges(subtractOverlaps(rows.filter(({h})=>
    !solids.query(...h.bounds).some(other=>other!==h&&enclosed(h,other)))));
  if(nearby)nearby.push(...visible.filter(row=>!row.own).map(row=>row.h));
  return unique(visible.filter(row=>row.own).map(row=>row.h));
}
