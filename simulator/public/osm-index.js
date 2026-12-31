// Source coordinates are metres. Preserve insertion order for equal-distance
// matches. Very long lines go in a separate list to bound cell allocations.
export class SpatialIndex {
  constructor(step=64){this.step=step;this.cells=new Map();this.large=[];this.serial=0;}
  add(value,bounds){
    const row={value,bounds,id:this.serial++};
    const [l,b,r,t]=bounds.map(x=>Math.floor(x/this.step));
    if((r-l+1)*(t-b+1)>256){this.large.push(row);return;}
    for(let i=l;i<=r;i++)for(let j=b;j<=t;j++){
      const key=i+':'+j;
      let bucket=this.cells.get(key);
      if(!bucket)this.cells.set(key,bucket=[]);
      bucket.push(row);
    }
  }
  query(l,b,r,t){
    const rows=new Set();
    const scan=bucket=>{
      if(!bucket)return;
      for(const row of bucket){
        const a=row.bounds;
        if(a[0]<=r&&a[1]<=t&&a[2]>=l&&a[3]>=b)rows.add(row);
      }
    };
    scan(this.large);
    const x=Math.floor(l/this.step),y=Math.floor(b/this.step),X=Math.floor(r/this.step),Y=Math.floor(t/this.step);
    if((X-x+1)*(Y-y+1)>4096){for(const bucket of this.cells.values())scan(bucket);}
    else for(let i=x;i<=X;i++)for(let j=y;j<=Y;j++)scan(this.cells.get(i+':'+j));
    return [...rows].sort((a,b)=>a.id-b.id).map(row=>row.value);
  }
  around([x,z],r){return this.query(x-r,z-r,x+r,z+r);}
}
export const segmentBounds=([x,z],[u,v])=>[Math.min(x,u),Math.min(z,v),Math.max(x,u),Math.max(z,v)];
const paths=new WeakMap();
export function pathSegments(p){
  let cached=paths.get(p);
  if(cached)return cached;
  const segments=[],index=p.length>12?new SpatialIndex(40):null;
  let length=0;
  for(let i=1;i<p.length;i++){
    const a=p[i-1],b=p[i],dx=b[0]-a[0],dz=b[1]-a[1],d=Math.hypot(dx,dz);
    const seg={a,dx,dz,d,offset:length};
    if(index)index.add(seg,segmentBounds(a,b));else segments.push(seg);
    length+=d;
  }
  cached={length,near:mid=>index?index.around(mid,12):segments};
  paths.set(p,cached);
  return cached;
}
