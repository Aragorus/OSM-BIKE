import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {SpatialIndex,segmentBounds} from './osm-index.js';
import {tunnelBore} from './tunnel-bore.js';

const signTypes=new Set(['traffic_sign','traffic_signals','stop','give_way','maxspeed','city_limit','bus_stop','speed_camera','milestone','viewpoint','street_lamp','pole']);
const clamp=x=>Math.max(0,Math.min(1,x));
function project(s,x,z){
  const t=clamp(((x-s.a[0])*s.dx+(z-s.a[1])*s.dz)/s.len2);
  return [s.a[0]+s.dx*t,s.a[1]+s.dz*t];
}
function inside(x,z,p){let hit=false;for(let i=0,j=p.length-1;i<p.length;j=i++){
  const [a,b]=p[i],[c,d]=p[j];if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)hit=!hit;
}return hit;}
// All positions and padding below are metres, matching actual generated road widths.
export function roadsideClearance(grid,rows=[],includeTunnels=false){
  const roads=new SpatialIndex(24),polys=new SpatialIndex(24),east=grid.east*M,north=grid.north*M;
  for(const row of rows){
    if(row.rail||row.tunnel&&!includeTunnels)continue;
    const [x,z,u,v,w]=row,a=[east-x*M,north-z*M],b=[east-u*M,north-v*M],dx=b[0]-a[0],dz=b[1]-a[1],len2=dx*dx+dz*dz;
    if(!(len2>.000001&&w>0))continue;
    const r=row.tunnel?tunnelBore(row,w*M/2).outer:w*M/2;
    const box=segmentBounds(a,b);roads.add({a,b,dx,dz,len2,r},[box[0]-r,box[1]-r,box[2]+r,box[3]+r]);
  }
  for(const polygon of grid.streets?.intersections??grid.streets?.corners??[]){
    const p=polygon.map(([x,z])=>[east-x,north-z]);if(p.length<3)continue;
    const x=p.map(q=>q[0]),z=p.map(q=>q[1]);polys.add(p,[Math.min(...x),Math.min(...z),Math.max(...x),Math.max(...z)]);
  }
  function clear(x,z,pad=0){
    if(!includeTunnels&&grid.clearTunnel&&!grid.clearTunnel(x,z,pad))return false;
    for(const s of roads.around([x,z],pad)){
      const p=project(s,x,z);if(Math.hypot(p[0]-x,p[1]-z)<s.r+pad)return false;
    }
    for(const p of polys.around([x,z],pad)){
      if(inside(x,z,p))return false;
      if(pad>0)for(let i=0;i<p.length;i++){
        const a=p[i],b=p[(i+1)%p.length],dx=b[0]-a[0],dz=b[1]-a[1];
        const q=project({a,dx,dz,len2:dx*dx+dz*dz||1},x,z);
        if(Math.hypot(q[0]-x,q[1]-z)<pad)return false;
      }
    }
    return true;
  }
  function place(prop){
    const [kind,x,z]=prop;if(!signTypes.has(kind))return prop;
    const pad=kind==='city_limit'?1.3:kind==='milestone'||kind==='pole'||kind==='street_lamp'?.25:.62;
    const free=(x,z)=>clear(x,z,pad)&&!grid.buildingBounds?.some(([l,b,r,t])=>x>l-pad&&x<r+pad&&z>b-pad&&z<t+pad);
    if(free(x,z))return prop;
    const nearest=roads.around([x,z],18).map(s=>{const p=project(s,x,z);return {s,p,d:Math.hypot(p[0]-x,p[1]-z)};}).sort((a,b)=>a.d-b.d);
    for(const {s,p} of nearest.slice(0,3)){
      const len=Math.sqrt(s.len2),dx=s.dx/len,dz=s.dz/len,nx=-dz,nz=dx,side=(x-p[0])*nx+(z-p[1])*nz<0?-1:1;
      for(const extra of [.2,1.1,2.4,4,6])for(const along of [0,1.8,-1.8,3.8,-3.8,6,-6])for(const sign of [side,-side]){
        const offset=sign*(s.r+pad+extra),u=p[0]+dx*along+nx*offset,v=p[1]+dz*along+nz*offset;
        if(!free(u,v))continue;
        return [kind,u,v,Math.atan2(dz*sign,dx*sign),...prop.slice(4)];
      }
    }
    return null; // No safe roadside position: never leave a sign in a lane.
  }
  // Subdivide rails only near a conflict. Keep valid edge spans connected.
  function railSpans(a,b,pad=.15){
    const parts=[],n=Math.max(1,Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/.45));
    const at=i=>a.map((v,k)=>v+(b[k]-v)*i/n),valid=p=>clear(p[0],p[1],pad);
    let start=null;
    for(let i=0;i<n;i++){
      const l=at(i),r=at(i+1),mid=l.map((v,k)=>(v+r[k])*.5),ok=valid(l)&&valid(mid)&&valid(r);
      if(ok){if(start===null)start=l;if(i===n-1)parts.push([start,r]);}
      else if(start!==null){parts.push([start,l]);start=null;}
    }
    return parts;
  }
  return {clear,place,railSpans};
}
