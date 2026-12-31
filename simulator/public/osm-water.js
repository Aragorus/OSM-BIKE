import {Cover as C,rasterCover} from './earth-cover.js?v=ground-parallax-safe1';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';
import {metres,inside} from './osm-detail.js?v=building-gen1';
import {gridHeight,applyRoadbed} from './dolomites-grid.js?v=channel2';
import {vectorRiverCells} from './river-mesh.js?v=river3';
const n=256,cell=TILE_SIZE/n,size=TILE_SIZE*M,pixel=size/n;
const fresh=k=>k===C.water||k===C.pool;
const defaults={water_river:9,water_stream:2.6,water_canal:5,water_drain:1.9,water_ditch:1.4};
export function waterwayZones(objects){
  const out=[];
  for(const {kind,p,t={}} of objects){
    if(!defaults[kind]||p.length!==2||t.tunnel&&t.tunnel!=='no'||t.covered==='yes')continue;
    const [a,b]=p,dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);if(l<.05)continue;
    const r=Math.max(.5,Math.min(45,(metres(t.width)??defaults[kind])*.5));
    // Rounded caps join consecutive original OSM segments without right-angle
    // corners, gaps, or arbitrary 3 m extensions. Respect mapped narrow widths.
    const angle=Math.atan2(dz,dx),ring=[];
    for(const [point,start] of [[b,angle-Math.PI/2],[a,angle+Math.PI/2]])
      for(let i=0;i<=8;i++){const a=start+Math.PI*i/8;ring.push([point[0]+r*Math.cos(a),point[1]+r*Math.sin(a)]);}
    out.push({code:C.water,waterType:'river',flow:[dx/l,dz/l],centerline:[a,b],radius:r,t,rings:[ring],bounds:[Math.min(a[0],b[0])-r,Math.min(a[1],b[1])-r,Math.max(a[0],b[0])+r,Math.max(a[1],b[1])+r]});
  }
  return out;
}
// Sample along the centerline rather than uphill on the riverbank.
// The same uncut source segments are used by neighbouring tiles.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// Fit the directed OSM channel once per tile. The lattice is anchored to
// segment endpoints so adjoining tiles share stations. Pool uphill DEM
// samples along each chain, then join tributaries at a common water level.
export function fitChannels(channels,sample,east,north,conform=false){
  const nodes=new Map(),edges=[];
  function vertex(x,z){
    const key=Math.round(x*100)+','+Math.round(z*100);
    if(!nodes.has(key))nodes.set(key,{h:sample(x,z),raw:sample(x,z),incoming:[],out:[]});
    return nodes.get(key);
  }
  const profiles=new Map();
  for(const zone of channels){
    const [a,b]=zone.centerline,[dx,dz]=zone.flow;
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]),step=length/Math.ceil(length/6);
    let lo=0,hi=length;
    for(const [p,d,max] of [[a[0],dx,east],[a[1],dz,north]]){
      if(Math.abs(d)<1e-8)continue;
      const l=(max-size-110-p)/d,r=(max+110-p)/d;
      lo=Math.max(lo,Math.min(l,r));hi=Math.min(hi,Math.max(l,r));
    }
    const start=Math.floor(lo/step),points=[];
    for(let i=start;i<=Math.ceil(hi/step-1e-8);i++){
      const v=vertex(a[0]+i*step*dx,a[1]+i*step*dz),prev=points.at(-1);
      if(prev&&prev!==v){
        const edge={from:prev,to:v};
        edges.push(edge);prev.out.push(edge);v.incoming.push(edge);
      }
      points.push(v);
    }
    if(points.length>1)profiles.set(zone,{points,start,step});
  }
  const junction=v=>v.incoming.length!==1||v.out.length!==1;
  function fit(edge){
    if(edge.done)return;
    const chain=[edge.from];
    while(edge&&!edge.done){
      edge.done=true;chain.push(edge.to);
      edge=junction(edge.to)?null:edge.to.out[0];
    }
    const blocks=[];
    for(let i=0;i<chain.length;i++){
      const h=chain[i].h;
      const value=i&&i+1<chain.length?.25*(chain[i-1].h+2*h+chain[i+1].h):h;
      const block={sum:value,n:1};
      while(blocks.length&&blocks.at(-1).sum/blocks.at(-1).n<block.sum/block.n){
        const prev=blocks.pop();block.sum+=prev.sum;block.n+=prev.n;
      }
      blocks.push(block);
    }
    let i=0;
    for(const b of blocks)for(let k=0;k<b.n;k++)chain[i++].h=b.sum/b.n;
  }
  for(const e of edges)if(junction(e.from))fit(e);
  for(const e of edges)fit(e);
  // A later tributary may have shifted a shared node. Propagate its lower
  // level downstream without reversing the flow vector on individual cells.
  const queue=[];
  for(const e of edges)if(e.to.h>e.from.h)queue.push(e);
  for(let i=0;i<queue.length;i++){
    const {from,to}=queue[i];
    if(to.h<=from.h)continue;
    to.h=from.h;queue.push(...to.out);
  }
  // A poor DEM or reversed source way must not hold metres of water above a valley.
  if(conform)for(const v of nodes.values())v.h=clamp(v.h,v.raw-1.6,v.raw+.08);
  return profiles;
}
function channelProfile(x,z,channels,profiles){
  let nearest=null,best=Infinity;
  for(const zone of channels){
    if(x<zone.bounds[0]-5||x>zone.bounds[2]+5||z<zone.bounds[1]-5||z>zone.bounds[3]+5)continue;
    const [a,b]=zone.centerline,[dx,dz]=zone.flow;
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const d=clamp((x-a[0])*dx+(z-a[1])*dz,0,length);
    const px=a[0]+d*dx,pz=a[1]+d*dz,dist=Math.hypot(x-px,z-pz);
    if(dist>zone.radius+5||dist>=best)continue;
    nearest={zone,d,length,px,pz};best=dist;
  }
  if(!nearest)return null;
  const {zone,d}=nearest,profile=profiles.get(zone);
  if(!profile)return null;
  const {points,start,step}=profile;
  const f=clamp(d/step-start,0,points.length-1),i=Math.min(points.length-2,Math.floor(f));
  const a=points[i].h,b=points[i+1].h;
  return {height:a+(b-a)*(f-i),depth:clamp(zone.radius*.48,.6,2.4),flow:b>a+.001?zone.flow.map(d=>-d):zone.flow,grade:(a-b)/step};
}
// Protect the solved carriageway and its flat shoulder, including sidewalks.
 // Rasterise in the same lattice as the refined terrain, with an apron for seams.
export function waterRoadMask(rows){
  const W=n+2,mask=new Uint8Array(W*W);
  for(const row of rows){
    if(row.bridge||row.tunnel)continue;
    const [a,b,c,d,w]=row.map(v=>v*M),dx=c-a,dz=d-b,len2=dx*dx+dz*dz;
    if(len2<.0001)continue;
    const attrs=row.attrs??{},narrow=row.rail||row.roadClass==='path'||row.roadClass==='track';
    const extra=(attrs.sidewalk&&attrs.sidewalk!=='no'?1.65:0)+(attrs.cycleway==='track'?1.6:0);
    const radius=w/2+(narrow?.85:Math.max(3.45,(attrs.shoulderWidth??0)+extra))+pixel*Math.SQRT1_2;
    const lo=v=>Math.max(-1,Math.floor((v-radius)/pixel-.5)),hi=v=>Math.min(n,Math.ceil((v+radius)/pixel-.5));
    for(let j=lo(Math.min(b,d));j<=hi(Math.max(b,d));j++)for(let i=lo(Math.min(a,c));i<=hi(Math.max(a,c));i++){
      const u=(i+.5)*pixel-a,v=(j+.5)*pixel-b,t=clamp((u*dx+v*dz)/len2,0,1);
      if(Math.hypot(u-t*dx,v-t*dz)<=radius)mask[(j+1)*W+i+1]=1;
    }
  }
  return mask;
}
export function inlandLiquids(grid,zones,sample,roads=[]){
  if(!grid.cover)return [];
  const apron=grid.materials;
  const waterZones=zones.filter(z=>fresh(z.code)),riverZones=waterZones.filter(z=>z.waterType==='river');
  if(!waterZones.length&&!grid.cover.some(fresh)&&!apron?.some((c,i)=>i%2===0&&fresh(c)))return [];
  const east=grid.east*M,north=grid.north*M,F=n+1,W=n+2;
  const vector=vectorRiverCells(riverZones,east,north,pixel,n);
  const shoreline=waterZones.length===riverZones.length?vector:vectorRiverCells(waterZones,east,north,pixel,n);
  const rivers=vector?null:rasterCover(riverZones,east,north,pixel,n);
  const channels=riverZones.filter(z=>z.centerline),tagged=zones.filter(z=>fresh(z.code)&&Number.isFinite(metres(z.t?.ele)));
  const profiles=fitChannels(channels,sample,east,north,true);
  const blocked=waterRoadMask(roads),protectedCell=(u,v)=>blocked[(v+1)*(n+2)+u+1];
  const levels=new Float32Array(F*F),wet=new Uint8Array(n*n),river=new Uint8Array(n*n),grades=new Float32Array(F*F),directions=new Float32Array(F*F*2);
  const exact=(u,v)=>vector?.coverage[(v+1)*W+u+1];
  const shore=(u,v)=>shoreline?.coverage[(v+1)*W+u+1];
  const baseCover=(u,v)=>apron?apron[2*((v+1)*W+u+1)]:grid.cover[clamp(v,0,n-1)*n+clamp(u,0,n-1)];
  const at=(u,v)=>{
    const code=baseCover(u,v);
    return protectedCell(u,v)?0:code===C.ocean?code:shoreline?(shore(u,v)?C.water:0):exact(u,v)?C.water:code;
  };
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=j*n+i;if(!fresh(at(i,j)))continue;
    wet[k]=1;river[k]=vector?Number(Boolean(exact(i,j))):Number(rivers[k]===C.water);
  }
  function wetCount(i,j){
    let count=0;for(const dy of [-1,0])for(const dx of [-1,0])count+=Number(fresh(at(i+dx,j+dy)));
    return count;
  }
  // Bin source channel segments so a wet vertex examines only nearby waterways.
  const bins=new Map(),bin=32,key=(x,z)=>Math.floor(x/bin)+'/'+Math.floor(z/bin);
  for(const zone of channels){
    const [l,b,r,t]=zone.bounds;
    for(let j=Math.floor(Math.max(b-5,north-size-1)/bin);j<=Math.floor(Math.min(t+5,north+1)/bin);j++)
      for(let i=Math.floor(Math.max(l-5,east-size-1)/bin);i<=Math.floor(Math.min(r+5,east+1)/bin);i++){
        const k=i+'/'+j;if(!bins.has(k))bins.set(k,[]);bins.get(k).push(zone);
      }
  }
  const bank=(i,j)=>{
    for(const dy of [-4,0,4])for(const dx of [-4,0,4])
      if(!fresh(at(clamp(i+dx,-1,n),clamp(j+dy,-1,n))))return true;
    return false;
  };
  const records=[],coarse=[];
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const k=j*F+i,x=east-i*pixel,z=north-j*pixel,count=wetCount(i,j);
    if(!count){levels[k]=gridHeight(grid,x/M,z/M);continue;}
    const dem=sample(x,z);
    const zone=tagged.find(q=>x>=q.bounds[0]&&x<=q.bounds[2]&&z>=q.bounds[1]&&z<=q.bounds[3]&&inside([x,z],q.rings[0])&&!q.rings.slice(1).some(r=>inside([x,z],r)));
    const target=metres(zone?.t?.ele),profile=channelProfile(x,z,bins.get(key(x,z))??[],profiles);
    let water=dem;
    if(profile){water=profile.height;
      directions[2*k]=profile.flow[0];directions[2*k+1]=profile.flow[1];grades[k]=Math.abs(profile.grade);
    }else{
      // Water pixels adjacent to the vertex provide a symmetric, seam-safe
      // estimate which excludes the dry bank from lake elevation.
      let sum=0;for(const dy of [-1,0])for(const dx of [-1,0])if(fresh(at(i+dx,j+dy)))sum+=sample(x-(dx+.5)*pixel,z-(dy+.5)*pixel);
      water=sum/count;
    }
    if(!profile&&Number.isFinite(target)&&Math.abs(target-dem)<10)water=target;
    const base=gridHeight(grid,x/M,z/M);
    const adjacent=[[-1,-1],[-1,0],[0,-1],[0,0]];
    const flowing=profile||adjacent.some(([dx,dz])=>river[clamp(j+dz,0,n-1)*n+clamp(i+dx,0,n-1)]);
    levels[k]=(water+.16)/M;
    // Never lower a vertex shared with a protected road cell. The wet
    // surface terminates at the embankment, rather than crossing the road.
    if(adjacent.some(([dx,dz])=>protectedCell(i+dx,j+dz))){
      levels[k]=Math.min(levels[k],base-.015/M);continue;
    }
    // A cap against the final terrain prevents suspended sheets, even when
    // interpolation, a steep crossfall or a bad source profile is involved.
    if(flowing)levels[k]=Math.min(levels[k],base+.16/M);
    // Keep an actual bed under the liquid, with a shallower shoreline.
    const depth=(profile?.depth??2.4)*[0,.12,.25,.58,1][count];
    const cut=flowing?Math.max(2.5,depth+1.6):Infinity;
    const bottom=Math.max(base-cut/M,Math.min(base-.08/M,levels[k]-depth/M));
    if(i%4===0&&j%4===0)coarse.push(j/4*65+i/4,bottom);
    // A fully submerged coarse cell already receives the coarse profile.
    // Refine bank vertices and channel vertices to the 1.905 m road lattice.
    if(flowing||count<4||bank(i,j)||adjacent.some(([dx,dz])=>grid.roadbed?.cells[clamp(Math.floor((j+dz)/4),0,63)*64+clamp(Math.floor((i+dx)/4),0,63)]))records.push(k,bottom);
  }
  for(let k=0;k<coarse.length;k+=2)grid.values[coarse[k]]=coarse[k+1];
  if(records.length)applyRoadbed(grid,records);
  const layers=[];
  for(let j=0;j<n;j+=8)for(let i=0;i<n;i+=8)for(const kind of ['lake','river']){
    const mask=new Uint8Array(8);let count=0;
    for(let v=0;v<8;v++)for(let u=0;u<8;u++){const k=(j+v)*n+i+u;if(wet[k]&&Boolean(river[k])===(kind==='river')){mask[v]|=1<<u;count++;}}
    if(!count)continue;
    const index=k=>(j+Math.floor(k/9))*F+i+k%9;
    const heights=Float32Array.from({length:81},(_,k)=>levels[index(k)]);
    const flowDirections=Float32Array.from({length:162},(_,k)=>directions[2*index(k>>1)+(k%2)]);
    const flowGrades=Float32Array.from({length:81},(_,k)=>grades[index(k)]);
    const clipCells=[];
    const clipping=shoreline??(kind==='river'?vector:null);
    if(clipping)for(let v=0;v<8;v++)for(let u=0;u<8;u++)if(mask[v]&(1<<u)){
      const piece=clipping.pieces.get((j+v+1)*W+i+u+1);
      if(piece)clipCells[v*8+u]=piece;
    }
    layers.push({cellSize:cell,flowDirections,flowGrades,east:grid.east-i*cell,north:grid.north-j*cell,x:0,y:0,width:8,height:8,mask,heights,depth:new Uint8Array(81).fill(160),type:1,typeInfo:{kind},live:true,...clipCells.length?{clipCells}:{}});
  }
  return layers;
}
