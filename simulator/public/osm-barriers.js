import {SpatialIndex} from './osm-index.js';
import {metres} from './osm-detail.js?v=building-gen1';

export const boundaries=new Set(['wall','city_wall','retaining_wall','fence','hedge','chain']);
const gaps=new Set(['gate','lift_gate','swing_gate','entrance','wicket_gate','kissing_gate','stile','cycle_barrier','bollard']);
export function barrierWriter(features,roads,lines){
  const gates=new SpatialIndex(24),seen=new Set();
  for(const f of features)if(f.node&&gaps.has(f.t.barrier)){
    const [x,z]=f.p[0],small=['wicket_gate','stile','kissing_gate','cycle_barrier','bollard'].includes(f.t.barrier);
    gates.add([x,z,metres(f.t.width)??(small?1.45:3.2)],[x,z,x,z]);
  }
  return (kind,t,[x,z],[u,v])=>{
    if(t.location==='underground'||t.indoor==='yes')return;
    const len=Math.hypot(u-x,v-z);
    if(len<.04)return;
    const point=(a,b)=>Math.round(a*5)+'/'+Math.round(b*5);
    const a=point(x,z),b=point(u,v),key=kind+':'+(a<b?a+':'+b:b+':'+a);
    if(seen.has(key))return;
    seen.add(key);
    const dx=(u-x)/len,dz=(v-z)/len,intervals=[];
    const box=[Math.min(x,u)-6,Math.min(z,v)-6,Math.max(x,u)+6,Math.max(z,v)+6];
    function cut(d,r){
      if(d+r>0&&d-r<len)intervals.push([Math.max(0,d-r),Math.min(len,d+r)]);
    }
    for(const [gx,gz,w] of gates.query(...box)){
      if(Math.abs((gx-x)*dz-(gz-z)*dx)<.65)cut((gx-x)*dx+(gz-z)*dz,Math.min(6,w*.5+.14));
    }
    // A transverse surface crossing needs a break, even if a gate node
    // or crossing lies just beyond this piece on the adjacent tile.
    for(const w of kind==='chain'?[]:roads.query(...box)){
      if(w.rail||w.bridge||w.tunnel||(w.layer||0)!==(Number(t.layer)||0))continue;
      const rx=w.b[0]-w.a[0],rz=w.b[1]-w.a[1],det=dx*rz-dz*rx;
      const sine=Math.abs(det)/(Math.hypot(rx,rz)||1);
      if(sine<.36)continue;
      const ax=w.a[0]-x,az=w.a[1]-z,f=(ax*dz-az*dx)/det;
      if(f<-.001||f>1.001)continue;
      const width=metres(w.tags?.width)??(w.c==='path'?1.7:w.c==='service'?3.2:5.6);
      cut((ax*rz-az*rx)/det,Math.min(6,(width*.5+.2)/sine));
    }
    const value=String(t.colour??t.color??'').trim().toLowerCase();
    const colours={black:'#272927',white:'#eeeae1',grey:'#858584',gray:'#858584',brown:'#79573e',green:'#466447',red:'#a54d3d',blue:'#426986',yellow:'#d8bd69',beige:'#b9a78e',silver:'#a6aaac'};
    const colour=/^#[0-9a-f]{6}$/i.test(value)?value:/^#[0-9a-f]{3}$/i.test(value)?'#'+[...value.slice(1)].map(c=>c+c).join(''):colours[value];
    const meta={width:metres(t.width),material:t.material??t.wall??t.fence_type,
      wall:t.wall,fenceType:t.fence_type,colour};
    if(kind==='hedge')Object.assign(meta,{hedgeType:t.hedge_type??t.hedge??(t.barrier==='hedge_bank'?'bank':undefined),species:t.species??t.genus,leafType:t.leaf_type});
    const h=metres(t.height)??0;
    let start=0;
    function emit(end){
      if(end-start>.04)lines.push([kind,x+dx*start,z+dz*start,x+dx*end,z+dz*end,h,meta]);
    }
    for(const [l,r] of intervals.sort((a,b)=>a[0]-b[0])){
      emit(l);start=Math.max(start,r);
    }
    emit(len);
  };
}

