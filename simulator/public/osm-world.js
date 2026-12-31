import {jitterTreeRow,treeVariation} from './tree-variation.js';
import {boundaries,barrierWriter} from './osm-barriers.js?v=building-gen1';
import {SpatialIndex,segmentBounds} from './osm-index.js';
export {mergeBuildings} from './osm-footprints.js?v=building-gen1';
import {owns,inside,metres,hiddenRail,plantMeta,vegetationKind,roadMatch} from './osm-detail.js?v=building-gen1';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const between=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
export function clipSegment(a,b,e,n,s){
  let lo=0,hi=1;
  for(const [k,min,max] of [[0,e-s,e],[1,n-s,n]]){
    const d=b[k]-a[k];if(Math.abs(d)<1e-8){if(a[k]<=min||a[k]>max)return null;continue;}
    const t=(min-a[k])/d,u=(max-a[k])/d;lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));
  }
  return hi-lo>1e-7?[between(a,b,lo),between(a,b,hi),lo,hi]:null;
}
const propKinds=new Set(['traffic_sign','street_lamp','traffic_signals','stop','give_way','bus_stop','crossing','milestone','speed_camera','mini_roundabout','bollard','gate','lift_gate','tower','pole','bench','drinking_water','waste_basket','viewpoint','maxspeed','city_limit']);
const lineKinds=new Set(['guard_rail','hedge','fence','retaining_wall','wall','kerb','handrail','chain','cable_barrier','ditch','city_wall','line','minor_line','pier']);
function pointKind(t){
  if(t.barrier==='swing_gate'||t.barrier==='wicket_gate')return 'gate';
  if(t.barrier==='gate'||t.barrier==='lift_gate')return t.barrier;
  if(t.barrier==='entrance')return 'barrier_gap';
  if(t.traffic_sign){const v=t.traffic_sign;return ({'ES:R1':'give_way','ES:R2':'stop','ES:R301':'maxspeed','ES:S500':'city_limit','stop':'stop','give_way':'give_way'})[v.split(':').slice(0,2).join(':')]??(v.includes('maxspeed')?'maxspeed':'traffic_sign');}
  if(t.traffic_calming)return 'calming';
  if(t.entrance)return 'entrance';
  if(t.natural==='tree')return 'tree';
  if(t.power==='generator')return t['generator:source']==='wind'?'wind_turbine':'generator';
  if(t.railway==='level_crossing'||t.railway==='crossing')return 'level_crossing';
  if(t.aerialway)return 'aerialway_'+t.aerialway;
  return t.highway??t.barrier??t.power??t.amenity??t.tourism??t.natural??t.waterway??t.man_made??t.historic??t.railway;
}
function lineKind(t){
  if(t.natural==='tree_row')return 'tree_row';
  if(t.power==='generator')return 'generator';
  if(t.power)return t.power;
  if(t.barrier==='hedge_bank'||t.natural==='hedge')return 'hedge';
  if(t.historic==='citywalls')return 'city_wall';
  if(t.barrier==='railing')return 'fence';
  if(t.barrier)return t.barrier;
  if(t.waterway)return 'water_'+t.waterway;
  if(t.railway)return 'rail_'+t.railway;
  if(t.aerialway)return 'aerial_'+t.aerialway;
  if(t.man_made)return t.man_made;
  if(t.natural==='cliff')return 'cliff';
  if(t.historic)return t.historic;
  return null;
}
function plant(p,t,trees,palms,surveyed=false){
  const k=vegetationKind(t)??1,h=clamp(metres(t.height)??(k===2?1.6:k===7?12:9),.45,55);
  const meta=plantMeta(t,true);
  if(surveyed)meta.surveyed=true;else meta.row=true;
  if(k===4)palms.push({x:p[0],z:p[1],h,tropical:false,yaw:treeVariation(p[0],p[1],meta).yaw,meta});
  else trees.push([p[0],p[1],h,k,false,false,meta]);
}
const kinds=new WeakMap();
function classify(f){
  if(!kinds.has(f))kinds.set(f,f.node?pointKind(f.t):lineKind(f.t));
  return kinds.get(f);
}
// Preserve the 12 m duplicate rule (any previous vertex vs first vertex).
function mergeFeatures(raw,vectors){
  const detailedBarriers=new Set(raw.filter(f=>!f.node&&f.id!=null&&boundaries.has(classify(f))).map(f=>classify(f)+':'+f.id));
  const features=[],cells=new Map(),detailedTracks=new Set();
  for(const f of raw)if(!f.node&&f.t.railway&&f.id!=null)detailedTracks.add(f.id);
  function add(f,check){
    const kind=classify(f);
    if(!kind||!f.p.length)return;
    const prefix=(f.node?'P':'L')+kind+':';
    if(!f.node&&boundaries.has(kind)){
      if(!check||!detailedBarriers.has(kind+':'+f.id)&&!detailedBarriers.has(kind+':'+Math.floor(f.id/10)))features.push(f);
      return;
    }
    if(kind.startsWith('rail_')&&!f.node){
      if(check&&(detailedTracks.has(f.id)||detailedTracks.has(Math.floor(f.id/10))))return;
      features.push(f);return;
    }
    if(check){
      const [x,z]=f.p[0],u=Math.floor(x/12),v=Math.floor(z/12);
      for(let i=u-1;i<=u+1;i++)for(let j=v-1;j<=v+1;j++){
        const bucket=cells.get(prefix+i+':'+j);
        if(bucket?.some(([a,b])=>(x-a)**2+(z-b)**2<144))return;
      }
    }
    features.push(f);
    for(const p of f.p){
      const key=prefix+Math.floor(p[0]/12)+':'+Math.floor(p[1]/12);
      let bucket=cells.get(key);
      if(!bucket)cells.set(key,bucket=[]);
      bucket.push(p);
    }
  }
  for(const f of raw)add(f,false);
  for(const f of vectors)add(f,true);
  return features;
}
export function localFeatures(detail,vectors,e,n,s,ways,barriersOnly=false){
  const props=[],lines=[],objects=[],trees=[],palms=[],entrances=[],waterways=[],railWays=[],tracks=new Set();
  const roads=new SpatialIndex(40);
  for(const w of ways)roads.add(w,segmentBounds(w.a,w.b));
  const nearRoad=(p,surface=false)=>{
    // A hit inside the smaller circle is nearer than any unvisited segment.
    for(const radius of [24,100]){
      let angle=null,best=radius*radius;
      for(const {a,b,rail,bridge,tunnel} of roads.around(p,radius)){
        if(surface&&(rail||bridge||tunnel))continue;
        const dx=b[0]-a[0],dz=b[1]-a[1],x=p[0]-a[0],z=p[1]-a[1];
        const f=clamp((x*dx+z*dz)/(dx*dx+dz*dz||1),0,1);
        const d=(x-f*dx)**2+(z-f*dz)**2;
        if(d<best){best=d;angle=Math.atan2(dz,dx);}
      }
      if(angle!==null)return angle;
    }
    return 0;
  };
  let features;
  if(barriersOnly){
    // Vector features are already on screen. Accept only additional OSM
    // boundaries and gate nodes, never a second set of roads or buildings.
    const drawn=new Set();
    const key=(f,id)=>(f.node?'P':'L')+classify(f)+':'+id;
    for(const f of vectors)if(f.id!=null&&classify(f)){
      drawn.add(key(f,f.id));drawn.add(key(f,Math.floor(f.id/10)));
    }
    features=(detail.features??[]).filter(f=>!drawn.has(key(f,f.id))&&(f.node?!!f.t.barrier:boundaries.has(classify(f))));
  }else features=mergeFeatures(detail?.features??[],vectors??[]);
  // Preserve individually surveyed trees when an avenue is also mapped as
  // a continuous row. Include nodes across tile boundaries in this check.
  const surveyed=new SpatialIndex(12);
  for(const f of features)if(f.node&&f.t.natural==='tree'&&f.p.length){
    const [x,z]=f.p[0];surveyed.add(f.p[0],[x,z,x,z]);
  }
  const barrier=barrierWriter(barriersOnly?detail.features??[]:features,roads,lines);
  for(const f of features){
    const {t,p,node}=f;
    if(!p.length)continue;
    if(node){
      const k=classify(f),[x,z]=p[0];
      if(k!=='chain'&&!owns(p[0],e,n,s))continue;
      if(!k||k==='barrier_gap'||barriersOnly&&k!=='gate'&&k!=='lift_gate'&&k!=='chain')continue;
      if(k==='chain'){
        if(t.location==='underground'||t.indoor==='yes')continue;
        const angle=nearRoad(p[0],true)+Math.PI/2,r=clamp((metres(t.width)??3)/2,.4,6);
        const dx=Math.cos(angle)*r,dz=Math.sin(angle)*r;
        const clip=clipSegment([x-dx,z-dz],[x+dx,z+dz],e,n,s);
        if(clip)lines.push(['chain',...clip[0],...clip[1],metres(t.height)??0,{material:'metal'}]);
        continue;
      }
      if(k==='tree'){plant(p[0],t,trees,palms,true);continue;}
      if(k==='entrance'){entrances.push({p:p[0],t});continue;}
      const angle=nearRoad(p[0]);
      if(propKinds.has(k))props.push([k,x,z,angle,Math.max(1,metres(t.width)??3.2),t.maxspeed??t.name??t.ref??(t.traffic_sign?.split(':').at(-1))]);
      else objects.push({kind:k,p:[p[0]],t,angle,id:f.id});
      continue;
    }
    const kind=classify(f);
    if(!kind)continue;
    const rail=kind.startsWith('rail_');
    if(rail&&(hiddenRail(t)||['abandoned','disused','razed','construction','proposed'].includes(t.railway)))continue;
    const spacing=kind==='tree_row'?Math.max(3,metres(t['tree:spacing'])??8):0;
    let station=0;
    for(let i=1;i<p.length;i++){
      const a=p[i-1],b=p[i],len=Math.hypot(a[0]-b[0],a[1]-b[1]);if(len<.01)continue;
      if(rail){
        // A shared endpoint is normal for track fragments and switches.
        // Deduplicate segments, never discard an entire parallel line.
        const key=[a,b].map(v=>v.map(x=>Math.round(x*10)).join('/')).sort().join(':')+':'+(Number(t.layer)||0)+':'+(!!t.bridge&&t.bridge!=='no');
        if(!tracks.has(key)){
          tracks.add(key);
          railWays.push({rail:true,railKind:kind,c:'rail',id:'rail:'+f.id,a,b,station,tags:t,
            bridge:!!t.bridge&&t.bridge!=='no',layer:Number(t.layer)||0,dirt:false});
        }
      }
      if(['water_river','water_stream','water_canal','water_drain','water_ditch'].includes(kind)&&clipSegment(a,b,e+50,n+50,s+100))
        waterways.push({kind,p:[a,b],t,id:f.id});
      if(spacing){for(let d=(spacing-station%spacing)%spacing;d<len;d+=spacing){const q=between(a,b,d/len),xy=jitterTreeRow(...q,Math.atan2(b[1]-a[1],b[0]-a[0]),spacing);if(owns(xy,e,n,s)&&!surveyed.around(q,3).some(p=>Math.hypot(p[0]-q[0],p[1]-q[1])<3)&&!surveyed.around(xy,3).some(p=>Math.hypot(p[0]-xy[0],p[1]-xy[1])<3))plant(xy,t,trees,palms);}}
      else {const clip=clipSegment(a,b,e,n,s);if(clip){const [u,v,lo]=clip;if(boundaries.has(kind))barrier(kind,t,u,v);else if(lineKinds.has(kind))lines.push([kind,...u,...v,metres(t.height)??0]);else objects.push({kind,p:[u,v],t,station:station+len*lo,id:f.id});}}
      station+=len;
    }
  }
  if(barriersOnly)return {lines,props};
  // Way attributes can specify street lighting and rows of trees even if the
  // individual objects have not been mapped. Use way chainage for stable spacing.
  for(const w of ways){
    const match=roadMatch(detail,w),t={...w.tags,...match?.tags},station=match?.station??w.station??0,dx=w.b[0]-w.a[0],dz=w.b[1]-w.a[1],len=Math.hypot(dx,dz);if(len<.01)continue;
    const wdt=metres(t.width)??(w.c==='path'?2:6),angle=Math.atan2(dz,dx);
    if(/^\d+(?:\s*mph)?$/i.test(t.maxspeed??'')){
      for(let d=(250-station%250)%250;d<len;d+=250){
        const q=between(w.a,w.b,d/len),offset=wdt/2+1.15,xy=[q[0]+dz/len*offset,q[1]-dx/len*offset];
        if(owns(xy,e,n,s)&&!props.some(p=>p[0]==='maxspeed'&&Math.hypot(p[1]-xy[0],p[2]-xy[1])<35))props.push(['maxspeed',...xy,angle,0,t.maxspeed]);
      }
    }
    for(const [key,interval,kind] of [['lit',36,'street_lamp'],['tree_lined',12,'tree']]){
      if(!['yes','both','left','right'].includes(t[key]))continue;
      for(let d=(interval-station%interval)%interval;d<len;d+=interval){
        const q=between(w.a,w.b,d/len),sides=t[key]==='left'?[1]:t[key]==='right'?[-1]:kind==='tree'?[1,-1]:[(Math.floor((station+d)/interval)%2)*2-1];
        for(const side of sides){const offset=wdt/2+2,base=[q[0]-dz/len*offset*side,q[1]+dx/len*offset*side],xy=kind==='tree'?jitterTreeRow(...base,angle,interval,5,side):base;if(!owns(xy,e,n,s))continue;
          if(kind==='tree'){if(!surveyed.around(xy,6).some(p=>Math.hypot(p[0]-xy[0],p[1]-xy[1])<6)&&!trees.some(p=>Math.hypot(p[0]-xy[0],p[1]-xy[1])<6))plant(xy,t,trees,palms);}
          else if(!props.some(p=>p[0]==='street_lamp'&&Math.hypot(p[1]-xy[0],p[2]-xy[1])<17))props.push([kind,...xy,angle,0,null]);
        }
      }
    }
  }
  return {props,lines,objects,trees,palms,entrances,waterways,railWays};
}
export function vegetationZone(zones,x,z){
  return zones?.find(zone=>x>=zone.bounds[0]&&x<=zone.bounds[2]&&z>=zone.bounds[1]&&z<=zone.bounds[3]&&inside([x,z],zone.rings[0])&&!zone.rings.slice(1).some(r=>inside([x,z],r)))?.t;
}

export function summitRelief(grid,objects,step,metresPerUnit){
  for(const f of objects){
    if(!['peak','volcano'].includes(f.kind)||f.p.length!==1)continue;
    const elevation=metres(f.t.ele),[x,z]=f.p[0];if(!Number.isFinite(elevation))continue;
    const east=grid.east*metresPerUnit,north=grid.north*metresPerUnit,i=Math.round((east-x)/step),j=Math.round((north-z)/step);
    if(i<0||j<0||i>64||j>64)continue;
    const delta=elevation-grid.values[j*65+i]*metresPerUnit;
    if(Math.abs(delta)>80||Math.abs(delta)<.5)continue;
    const radius=30;
    for(let v=Math.max(0,j-5);v<=Math.min(64,j+5);v++)for(let u=Math.max(0,i-5);u<=Math.min(64,i+5);u++){
      const d=Math.hypot(east-u*step-x,north-v*step-z),f=Math.max(0,1-d/radius);
      grid.values[v*65+u]+=delta/metresPerUnit*f*f*(3-2*f);
    }
  }
}
