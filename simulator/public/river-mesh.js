import clip from './vendor/polygon-clipping.js';
import {ShapeUtils,Vector2} from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const rectangle=(l,b,r,t)=>[[[l,b],[r,b],[r,t],[l,t],[l,b]]];
// Clip a convex shape by a half plane. All intersections are interpolated,
// not snapped; the resulting shoreline is independent of the height lattice.
function half(poly,evaluate){
  if(!poly.length)return poly;
  const out=[];let a=poly.at(-1),d=evaluate(a);
  for(const b of poly){
    const e=evaluate(b);
    if((d>=0)!==(e>=0)){
      const t=d/(d-e);
      out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);
    }
    if(e>=0)out.push(b);
    a=b;d=e;
  }
  return out;
}

// Unite all vector river polygons and buffered OSM centerlines before
// tessellation, so intersecting segments cannot render twice. Split precisely
// along the terrain's triangle diagonals. Fully covered cells retain the
// existing compact representation; only actual banks need explicit triangles.
export function vectorRiverCells(zones,east,north,pixel,n){
  if(!zones.length)return null;
  const W=n+2,edge=rectangle(-1,-1,n+1,n+1),polygons=[];
  try{
    for(const z of zones){
      if(z.bounds[0]>east+pixel||z.bounds[2]<east-(n+1)*pixel||z.bounds[1]>north+pixel||z.bounds[3]<north-(n+1)*pixel)continue;
      const shape=z.rings.map(r=>r.map(([x,y])=>[(east-x)/pixel,(north-y)/pixel]));
      const local=clip.intersection(shape,edge);
      if(local.length)polygons.push(local);
    }
    if(!polygons.length)return null;
    const merged=clip.union(...polygons),coverage=new Uint8Array(W*W),pieces=new Map();
    // A tile entirely covered by a wide mapped river needs no bank tessellation.
    if(merged.length===1&&merged[0].length===1){
      const ring=merged[0][0],area=Math.abs(ring.reduce((sum,p,i)=>i?sum+ring[i-1][0]*p[1]-p[0]*ring[i-1][1]:sum,0))/2;
      if(Math.abs(area-W*W)<1e-7)return {coverage:coverage.fill(1),pieces};
    }
    const areas=new Float64Array(W*W);
    function add(poly,i,j){
      const k=(j+1)*W+i+1;
      for(let m=1;m+1<poly.length;m++){
        const a=poly[0],b=poly[m],c=poly[m+1],det=cross(a,b,c);
        if(Math.abs(det)<1e-10)continue;
        coverage[k]=1;areas[k]+=Math.abs(det)*.5;
        // Outside-apron cells affect bed continuity but never need render data.
        if(i<0||j<0||i>=n||j>=n)continue;
        if(!pieces.has(k))pieces.set(k,[]);
        const out=pieces.get(k);
        for(const [x,y] of det<0?[a,b,c]:[a,c,b])out.push(x-i,y-j);
      }
    }
    for(const [outer,...holes] of merged){
      const ring=r=>r.slice(0,-1).map(([x,y])=>new Vector2(x,y));
      const contour=ring(outer),cutouts=holes.map(ring),triangles=ShapeUtils.triangulateShape(contour,cutouts);
      const vertices=contour.concat(...cutouts).map(p=>[p.x,p.y]);
      for(const face of triangles){
        const t=face.map(i=>vertices[i]);
        const y0=Math.max(-1,Math.floor(Math.min(...t.map(p=>p[1])))),y1=Math.min(n,Math.ceil(Math.max(...t.map(p=>p[1])))-1);
        for(let j=y0;j<=y1;j++){
          const strip=half(half(t,p=>p[1]-j),p=>j+1-p[1]);
          if(strip.length<3)continue;
          const x0=Math.max(-1,Math.floor(Math.min(...strip.map(p=>p[0])))),x1=Math.min(n,Math.ceil(Math.max(...strip.map(p=>p[0])))-1);
          for(let i=x0;i<=x1;i++){
            const square=half(half(strip,p=>p[0]-i),p=>i+1-p[0]);
            if(square.length<3)continue;
            add(half(square,p=>i+j+1-p[0]-p[1]),i,j);
            add(half(square,p=>p[0]+p[1]-i-j-1),i,j);
          }
        }
      }
    }
    for(const [k,p] of pieces){
      if(areas[k]>.999999)pieces.delete(k);
      else pieces.set(k,new Float32Array(p));
    }
    return {coverage,pieces};
  }catch{
    // One invalid OSM polygon must not prevent a terrain tile from loading.
    // The existing conservative raster renderer remains the fallback.
    return null;
  }
}
