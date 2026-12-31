import {grassTrackProfile,grassyTrailCover} from './terrain-wear.js?v=ground-parallax-safe1';
import {terrainRoadTexture,NATURAL_PATH_MATERIAL} from './local-ground.js?v=ground-parallax-safe1';
import {tunnelBore,TUNNEL_ROOF} from './tunnel-bore.js';
import {SpatialIndex,segmentBounds} from './osm-index.js';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {roadAttributes,roadMatch,surfaceKind,surfaceRoughness} from './osm-detail.js?v=building-gen1';
import {paintAndRails} from './road-details.js?v=regional-landscape1';
import {TILE_SIZE} from './adt.js?v=river3';
import {applyRoadbed,gridHeight,CELLS,SUBDIVISIONS} from './dolomites-grid.js?v=channel2';

const side=TILE_SIZE*M,spacing=6,passes=48;
const gradeMargin=spacing*(passes+3)+96,abutmentReach=200;
export const roadMargin=gradeMargin+abutmentReach;
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
const clamp=t=>Math.max(0,Math.min(1,t));
const priority=width=>width>=5.5?6:width>=4?4:width>=3?2:1;
const tunnelPortal=p=>p.links.filter(l=>l.tunnel||l.p.guess==='tunnel').length<2;
// Independent of the streamed scene tile and optional Overpass metadata.
export const structureSegmentKey=w=>w.structureSourceKey??w.bridgeSourceKey??[w.id,w.rail?'rail':'road',w.tunnel?'tunnel':w.bridge?'bridge':'land',w.layer??0,...w.a,...w.b].join('/');
export const bridgeSegmentKey=structureSegmentKey;

// Tunnel portals still use a bounded search for the two approaches.
function abutment(start,link){
  let prev=start,dist=0;
  while(link?.span&&(dist+=link.length)<=abutmentReach){
    const p=link.p;
    if(p.approach)return {h:p.h,dist};
    if(p.links.length!==2)break;
    link=p.links.find(e=>e.p!==prev);
    prev=p;
  }
}
function tunnelHeight(p){
  const lift=-6;
  const [a,b]=p.links.map(link=>abutment(p,link)).filter(Boolean);
  if(a&&b){
    const deck=(a.h*b.dist+b.h*a.dist)/(a.dist+b.dist);
    const near=a.dist<b.dist?a:b;
    const blend=smooth((Math.max(a.dist,b.dist)/abutmentReach-.8)*5);
    const one=near.h+(p.h+lift-near.h)*smooth(near.dist/abutmentReach);
    return deck+(one-deck)*blend;
  }
  // Long or partially mapped span. Ease from a known approach toward
  // an estimated clearance without introducing a step at the search limit.
  const estimate=p.h+lift;
  return a?a.h+(estimate-a.h)*smooth(a.dist/abutmentReach):estimate;
}

// Follow the connected deck, including reversed OSM ways. A junction or
// surveyed node ends a run, while an ordinary way boundary does not.
function bridgeRuns(edges){
  const links=new Map(),runs=[],seen=new Set();
  for(const e of edges){
    if(!e.way.bridge||e.way.tunnel||e.measured)continue;
    for(const p of [e.a,e.b]){
      if(!links.has(p))links.set(p,[]);
      links.get(p).push(e);
    }
  }
  const through=p=>links.get(p).length===2&&p.deck==null&&p.links.length===2;
  function walk(p,edge){
    if(seen.has(edge))return;
    const run=[{p,s:0}];
    let s=0;
    while(!seen.has(edge)){
      seen.add(edge);
      const q=edge.a===p?edge.b:edge.a;
      s+=Math.hypot(q.x-p.x,q.z-p.z);
      run.push({p:q,s});p=q;
      if(!through(p))break;
      const [a,b]=links.get(p);edge=a===edge?b:a;
    }
    runs.push(run);
  }
  for(const [p,list] of links)if(!through(p))for(const e of list)walk(p,e);
  for(const [p,list] of links)walk(p,list[0]); // Closed elevated loops.
  return runs;
}

// Anchor both banks. If only one bank is available, extend its elevation
// across the missing end rather than using a clipped point in the valley.
function gradeBridges(runs,bankHeight){
  for(const run of runs){
    const a=run[0].p,{p:b,s:length}=run.at(-1);
    for(const p of [a,b]){
      if(p.deck!=null||p.guess||p.bank)continue;
      const h=bankHeight(p.x,p.z);
      p.missingBank=!Number.isFinite(h);
      p.h=p.missingBank?5.75:Math.max(.95,h);
      p.bank=true;
    }
    const left=a.deck!=null||!a.missingBank&&(a.approach||b.missingBank);
    const right=b.deck!=null||!b.missingBank&&(b.approach||a.missingBank);
    if(left&&!right&&b.links.length===1)b.h=a.h;
    if(right&&!left&&a.links.length===1)a.h=b.h;
    for(let i=1;i<run.length-1;i++){
      const {p,s}=run[i];
      p.h=a.h+(b.h-a.h)*s/length;
    }
  }
}

// Clearance corrections can lift multiple points on the same viaduct.
// Keep their upper envelope so the deck cannot dip between crossings.
function crownBridges(runs){
  for(const run of runs){
    const hull=[];
    for(const c of run){
      while(hull.length>1){
        const a=hull.at(-2),b=hull.at(-1);
        if((b.p.h-a.p.h)*(c.s-b.s)>(c.p.h-b.p.h)*(b.s-a.s))break;
        hull.pop();
      }
      hull.push(c);
    }
    let j=1;
    for(let i=1;i<run.length-1;i++){
      const c=run[i];
      while(hull[j].s<c.s)j++;
      const a=hull[j-1],b=hull[j];
      if(c!==b)c.p.h=a.p.h+(b.p.h-a.p.h)*(c.s-a.s)/(b.s-a.s);
    }
  }
}

// A sharp excursion needs two opposing slopes and compatible approaches.
// Never convert a sustained climb or a junction into an inferred structure.
function inferSpans(nodes,edges){
  function flank(p,link){
    let d=0;
    const points=[];
    while(link&&!link.span&&d<42){
      const prev=p;
      d+=link.length;p=link.p;
      points.push([p,d]);
      if(p.links.length!==2)break;
      link=p.links.find(e=>e.p!==prev);
    }
    return {d,h:p.h,points};
  }
  for(const p of nodes.values()){
    if(p.links.length!==2||p.links.some(l=>l.span||l.dirt||l.w<3||Math.abs(l.p.h-p.h)/l.length<.23))continue;
    const [a,b]=p.links.map(l=>flank(p,l));
    if(Math.min(a.d,b.d)<38||Math.abs(a.h-b.h)>9)continue;
    const delta=p.h-(a.h+b.h)/2;
    if(Math.abs(delta)<12||Math.min(Math.abs(a.h-p.h)/a.d,Math.abs(b.h-p.h)/b.d)<.22)continue;
    const kind=delta>0?'tunnel':'bridge';
    for(const [q,d] of [[p,0],...a.points,...b.points]){
      if(d>33||q.bridge||q.tunnel||Math.abs(delta)<=(q.rank||0))continue;
      q.rank=Math.abs(delta);q.guess=kind;
      q.corrected=q.h-delta*(1-smooth(d/36));
    }
  }
  for(const e of edges){
    const kind=e.a.guess||e.b.guess;
    // A DEM depression alone does not establish a bridge. Smooth the road
    // and let its continuous roadbed support it; require mapped bridge/layer
    // information for an actual elevated span.
    if(kind==='tunnel'&&e.way.tags?.[kind]!=='no'&&!e.way.bridge&&!e.way.tunnel)e.way={...e.way,[kind]:true,inferred:true};
  }
  for(const p of nodes.values())if(p.guess)p.h=p.corrected;
}

// Reserve headroom at crossings, spreading the correction along the
// connected approaches instead of moving unrelated roads at the same XY.
function separateCrossings(edges,runs){
  const special=edges.filter(e=>e.way.bridge||e.way.tunnel||e.way.rail);
  if(!special.length)return;
  const bins=new SpatialIndex(20),constraints=[];
  const bounds=({a,b},r)=>[Math.min(a.x,b.x)-r,Math.min(a.z,b.z)-r,Math.max(a.x,b.x)+r,Math.max(a.z,b.z)+r];
  const level=w=>Number(w.layer)||(w.tunnel?-1:w.bridge?1:0);
  const height=(e,t)=>e.a.h+(e.b.h-e.a.h)*t;
  function distance(p,{a,b}){
    const x=b.x-a.x,z=b.z-a.z,t=clamp(((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z||1));
    return Math.hypot(p.x-a.x-t*x,p.z-a.z-t*z);
  }
  for(const e of edges)bins.add(e,bounds(e,e.w/2));
  for(const e of special){
    const {a,b,way}=e,x=b.x-a.x,z=b.z-a.z;
    for(const f of bins.query(...bounds(e,2))){
      const {a:c,b:d,way:w}=f;
      if(c===a||d===a||c===b||d===b)continue;
      const u=d.x-c.x,v=d.z-c.z,det=x*v-z*u;
      const t=((c.x-a.x)*v-(c.z-a.z)*u)/det,r=((c.x-a.x)*z-(c.z-a.z)*x)/det;
      const crosses=Math.abs(det)>.0001&&t>=-1e-6&&t<=1.000001&&r>=-1e-6&&r<=1.000001;
      const above=level(way)>level(w),below=level(way)<level(w);
      // Protect the full lower corridor, including skew and parallel spans.
      if(way.bridge&&above&&(crosses||Math.min(distance(a,f),distance(b,f),distance(c,e),distance(d,e))<f.w/2+1.6))e.noPier=true;
      if(!crosses)continue;
      if(way.rail&&!w.rail&&!way.bridge&&!w.bridge&&!w.tunnel&&!above&&!below){
        e.crossing=true;
        constraints.push({e,f,t,r,sign:0});
      }else if(!e.measured&&(way.bridge&&above||way.tunnel&&below)){
        constraints.push({e,f,t,r,sign:way.tunnel?-1:1});
      }
    }
  }
  // Solve the ground crossings first, then work outwards by relative layer.
  // Refit each bridge envelope before the next deck reads its height.
  const groups=new Map();
  for(const rule of constraints){
    const key=rule.sign?Math.abs(level(rule.e.way)):0;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(rule);
  }
  for(const key of [...groups.keys()].sort((a,b)=>a-b)){
    const queue=[],touched=new Set();
    function adjust(p,delta){
      if(p.deck!=null||Math.abs(delta)<=Math.abs(p.adjust||0)+.001)return;
      p.adjust=delta;queue.push(p);touched.add(p);
    }
    for(const {e,f,t,r,sign} of groups.get(key)){
      const gap=height(e,t)-height(f,r);
      if(sign&&gap*sign>=7)continue;
      // Opposite structures share a deficit, preserving both approaches.
      const share=!f.measured&&(e.way.tunnel&&f.way.bridge||e.way.bridge&&f.way.tunnel) ? .5 : 1;
      const delta=(sign*7-gap)*share;
      adjust(e.a,delta);adjust(e.b,delta);
    }
    for(let i=0;i<queue.length;i++){
      const a=queue[i];
      for(const {p,length} of a.links){
        const value=Math.abs(a.adjust)-length*.105;
        if(value>0)adjust(p,Math.sign(a.adjust)*value);
      }
    }
    for(const p of touched)p.h+=p.adjust;
    for(let pass=0;pass<5;pass++){
      for(const p of touched){
        if(p.links.length!==2)continue;
        const [a,b]=p.links;
        p.next=.5*(p.h+(a.p.h*b.length+b.p.h*a.length)/(a.length+b.length));
      }
      for(const p of touched)if(p.links.length===2)p.h=p.next;
    }
    for(const p of touched)p.adjust=0;
    crownBridges(runs);
  }
}

// A vector tile may simplify a through-road past a side street's endpoint.
// Split only at coincident endpoints on the same level. Never weld a pair
// of interior crossings, parallel roads or independent grade-separated decks.
function splitApproaches(ways){
  const bins=new Map(),cell=32;
  const eligible=w=>!w.bridge&&!w.tunnel&&!w.rail;
  for(const w of ways)if(eligible(w))for(const p of [w.a,w.b]){
    const key=Math.floor(p[0]/cell)+'/'+Math.floor(p[1]/cell);
    if(!bins.has(key))bins.set(key,[]);
    bins.get(key).push([p,w]);
  }
  const out=[];
  for(const w of ways){
    const [x,z]=w.a,[u,v]=w.b,dx=u-x,dz=v-z,len=Math.hypot(dx,dz);
    if(!eligible(w)||len<.2){out.push(w);continue;}
    const cuts=[];
    for(let i=Math.floor((Math.min(x,u)-.02)/cell);i<=Math.floor((Math.max(x,u)+.02)/cell);i++)
      for(let j=Math.floor((Math.min(z,v)-.02)/cell);j<=Math.floor((Math.max(z,v)+.02)/cell);j++){
        for(const [p,other] of bins.get(i+'/'+j)??[]){
          if(w===other||(w.layer??0)!==(other.layer??0))continue;
          const a=p[0]-x,b=p[1]-z,t=(a*dx+b*dz)/len;
          if(t>.05&&t<len-.05&&Math.abs(a*dz-b*dx)<.015*len)cuts.push([t,p]);
        }
      }
    let a=w.a,start=0;
    for(const [t,p] of cuts.sort((a,b)=>a[0]-b[0])){
      if(t-start<.05)continue;
      out.push({...w,a,b:p,station:(w.station??0)+start});a=p;start=t;
    }
    out.push(start?{...w,a,station:(w.station??0)+start}:w);
  }
  return out;
}

// Build a local network from OSM only. Every pass reads the previous pass,
// so samples beyond the fixed margin cannot affect a neighbouring tile.
export function liveSegments(ways,east,north,widths,sample,detail=null,survey=null,bankHeight=sample,options={}){
  const {profiles,collect,bounds=[east-side,north-side,east,north]}=options;
  const nodes=new Map(),edges=[],landEnds=new Set();
  const near=(a,b,d)=>Math.min(a.x,b.x)<=bounds[2]+d&&Math.max(a.x,b.x)>=bounds[0]-d&&
    Math.min(a.z,b.z)<=bounds[3]+d&&Math.max(a.z,b.z)>=bounds[1]-d;
  // A shared XY inside a structure is not an at-grade intersection.
  // Only a terminating span can join an approach at its portal.
  const keyOf=(x,z)=>Math.round(x*100)+'/'+Math.round(z*100);
  ways=ways.map(original=>{const match=original.rail?null:roadMatch(detail,original),tags={...original.tags,...match?.tags},attrs=roadAttributes(tags,original),key=original.structureSourceKey??original.bridgeSourceKey??(original.bridge||original.tunnel?structureSegmentKey(original):undefined),profile=key?profiles?.get(key):undefined;
    if(profile){Object.assign(attrs,{bridge:!profile.tunnel,tunnel:!!profile.tunnel,layer:original.layer??0,width:profile.width});}
    return {...original,...attrs,tags,attrs,structureSourceKey:key,profile,station:profile?original.station:match?.station??original.station,spanLength:match?.spanLength};});
  // A clipped parking approach ends at the facade. Raw tunnel metadata
  // on the hidden portion must not produce another portal here.
  for(const w of ways)if(w.garageWidth){
    Object.assign(w.tags,{tunnel:'no',bridge:'no',layer:'0',edge_markings:'no'});
    Object.assign(w.attrs,{tunnel:false,bridge:false,layer:0,width:w.garageWidth});
    Object.assign(w,w.attrs);
  }
  // A mapped layer alone is not a bridge. Infer a grade-separated span
  // only at a real crossing with a different layer, preserving shared junctions.
  let wayIndex;
  for(const w of ways){
    if(w.bridge||w.tunnel||!w.layer||w.tags.bridge==='no'||w.tags.tunnel==='no')continue;
    const dx=w.b[0]-w.a[0],dz=w.b[1]-w.a[1];
    if(!wayIndex){
      wayIndex=new SpatialIndex(40);
      for(const v of ways)wayIndex.add(v,segmentBounds(v.a,v.b));
    }
    for(const v of wayIndex.query(...segmentBounds(w.a,w.b))){
      if(v===w||v.id===w.id||w.layer===(v.layer??0))continue;
      if(Math.max(w.a[0],w.b[0])<Math.min(v.a[0],v.b[0])||Math.min(w.a[0],w.b[0])>Math.max(v.a[0],v.b[0])||Math.max(w.a[1],w.b[1])<Math.min(v.a[1],v.b[1])||Math.min(w.a[1],w.b[1])>Math.max(v.a[1],v.b[1]))continue;
      const ux=v.b[0]-v.a[0],uz=v.b[1]-v.a[1],det=dx*uz-dz*ux;if(Math.abs(det)<.01)continue;
      const px=v.a[0]-w.a[0],pz=v.a[1]-w.a[1],a=(px*uz-pz*ux)/det,b=(px*dz-pz*dx)/det;
      if(a<=.01||a>=.99||b<=.01||b>=.99)continue;
      if(w.layer>(v.layer??0)&&w.layer>0)w.bridge=true;
      else if(w.layer<(v.layer??0)&&w.layer<0)w.tunnel=true;
      if(w.bridge||w.tunnel){w.inferred=true;break;}
    }
  }
  ways=splitApproaches(ways);
  const levels=new Map();
  for(const w of ways)if(w.bridge||w.tunnel){
    const kind=(w.tunnel?'t':'b')+(w.layer??0)+':';
    for(const p of [w.a,w.b]){
      const key=(w.rail?'rail/':'')+kind+keyOf(...p);
      levels.set(key,(levels.get(key)||0)+1);
    }
  }
  function point(x,z,kind,end,prefix,fixed=false){
    const xy=keyOf(x,z);
    const key=prefix+(kind&&(!end||levels.get(prefix+kind+xy)>1)?kind+xy:xy);
    let p=nodes.get(key);
    if(!p){
      // Bridge runs and fixed tunnel profiles resolve heights after all connections are known.
      p={x,z,h:fixed||kind.startsWith('b')?0:Math.max(.95,sample(x,z)),links:[],next:0};
      nodes.set(key,p);
    }
    return p;
  }
  for(const way of ways){
    const attrs=way.attrs;
    const {a:[x,z],b:[u,v],station,c,id,dirt,bridge}=way;
    const prefix=way.rail?'rail/':'';
    const measured=!way.rail&&bridge&&survey?.matches(id);
    const kind=way.tunnel?'t'+(way.layer??0)+':':bridge?'b'+(way.layer??0)+':':'',span=!!kind;
    const dx=u-x,dz=v-z,len=Math.hypot(dx,dz),n=Math.ceil(len/spacing);
    const margin=span?roadMargin:gradeMargin;
    if(!span){
      landEnds.add(prefix+Math.round(x*100)+'/'+Math.round(z*100));
      landEnds.add(prefix+Math.round(u*100)+'/'+Math.round(v*100));
    }
    const w=way.rail?2.9:measured?(c==='path'?3.2:9.5):attrs.width??widths[c];
    if(!Number.isFinite(w))continue;
    const extend=bridge&&!way.tunnel&&!measured||!!way.profile&&way.tunnel;
    const fullDeck=extend&&(!!way.profile||!!collect);
    if(len<.01||!extend&&!near({x,z},{x:u,z:v},margin))continue;
    for(let i=0;i<n;i++){
      const ax=x+dx*i/n,az=z+dz*i/n;
      let end=i+1;
      // Keep remote structure topology up to the actual banks, without
      // subdividing remote stretches or enlarging the street solver grid.
      if(extend&&!fullDeck){
        while(end<n&&!near({x:x+dx*end/n,z:z+dz*end/n},{x:ax,z:az},margin))end++;
      }
      const bx=x+dx*end/n,bz=z+dz*end/n;
      if(!extend&&!near({x:ax,z:az},{x:bx,z:bz},margin))continue;
      const levelKey=kind||('ground:'+(way.layer??0)+':');
      const interior=levelKey+keyOf(x,z)+'>'+keyOf(u,v)+':';
      const endpoint=kind||(way.layer?levelKey:'');
      const fixed=!!way.profile&&span&&!measured;
      const a=point(ax,az,i===0?endpoint:interior,i===0&&!!kind,prefix,fixed);
      const b=point(bx,bz,end===n?endpoint:interior,end===n&&!!kind,prefix,fixed);
      if(i===0)a.sourceNode=true;
      if(end===n)b.sourceNode=true;
      if(fixed){
        for(const [p,j] of [[a,i],[b,end]]){
          const at=j*3,deck=way.profile.points;
          if(Number.isFinite(deck[at+2])){p.deck=deck[at+2];p.deckPosition=[deck[at],deck[at+1]];}
        }
      }
      const start=i;
      i=end-1;
      if(a===b)continue;
      const length=len*(end-start)/n,weight=priority(w)/Math.max(.35,length);
      a.links.push({p:b,weight,length,w,dirt,bridge,tunnel:!!way.tunnel,span});b.links.push({p:a,weight,length,w,dirt,bridge,tunnel:!!way.tunnel,span});
      for(const p of [a,b]){
        if(!span)p.approach=true;
        else{
          p.bridge=bridge;p.tunnel=!!way.tunnel;
          if(measured)p.deck=survey.height(p.x,p.z);
        }
      }
      edges.push({a,b,w,dirt,id,station:station+len*start/n,way,measured,start,end,n});
    }
  }
  // Bridge vertices stand above the DEM. Shared land endpoints grade
  // both the approach and the deck, preserving the surface below a span.
  for(const key of landEnds){
    const p=nodes.get(key);
    if(p)p.approach=true;
  }
  for(const p of nodes.values()){
    if(p.deck!=null)p.h=p.deck;
    else if(p.tunnel&&!p.approach)p.h=tunnelHeight(p);
  }
  inferSpans(nodes,edges);
  const runs=bridgeRuns(edges);
  gradeBridges(runs,bankHeight);
  // Estimate the underlying sustained grade. Only short unsupported
  // deviations pay an extra penalty. Preserve measured bridge anchors.
  for(const a of nodes.values()){
    const grades=a.links.map(l=>(l.p.h-a.h)/l.length);
    a.limit=grades.length===2&&grades[0]*grades[1]<0?
      Math.max(.15,Math.min(...grades.map(Math.abs))+.025):.15;
  }
  // Diffuse elevations along connected roads, never straight across a
  // switchback. Inverse lengths leave an existing constant incline intact.
  for(let pass=0;pass<passes;pass++){
    for(const a of nodes.values()){
      let sum=0,total=0;
      for(const {p,weight,length} of a.links){
        const delta=p.h-a.h;
        const excess=Math.max(0,Math.abs(delta)-length*a.limit);
        const d=a.links.length===1?0:delta;
        sum+=(d+(a.links.length===1?0:.45*Math.sign(delta)*excess))*weight;
        total+=weight;
      }
      // Let the land approach ease into the bank, without pulling a
      // distant end to a different height in each tile's smoothing pass.
      a.next=a.deck??(a.bank?a.h:total?a.h+.64*sum/total:a.h);
    }
    for(const a of nodes.values())a.h=a.next;
  }
  // Explicit gradients gently correct local DEM artefacts. Preserve endpoints
  // and avoid forcing mismatched/ambiguous incline tags onto an intersection.
  for(let pass=0;pass<6;pass++){
    for(const {a,b,way,measured} of edges){
      if(measured||way.bridge||way.tunnel||a.bank||b.bank||!Number.isFinite(way.attrs.incline)||a.links.length!==2||b.links.length!==2)continue;
      const d=Math.hypot(a.x-b.x,a.z-b.z),error=(b.h-a.h)-d*way.attrs.incline;
      if(Math.abs(error)>d*.25)continue;
      a.h+=error*.10;b.h-=error*.10;
    }
  }
  // Fit a local grade plane to all at-grade arms. A connected junction
  // has one height and one slope, even where an uphill side road arrives.
  // Limit its influence to the approaches and never connect across decks.
  for(const a of nodes.values()){
    if(a.links.length<3||a.links.some(l=>l.span)||a.deck!=null||a.guess)continue;
    let xx=0,xz=0,zz=0,xh=0,zh=0;
    for(const {p,length,weight} of a.links){
      const x=(p.x-a.x)/length,z=(p.z-a.z)/length,h=(p.h-a.h)/length,w=weight*length;
      xx+=w*x*x;xz+=w*x*z;zz+=w*z*z;xh+=w*x*h;zh+=w*z*h;
    }
    const det=xx*zz-xz*xz;
    if(det<.001)continue;
    const gx=(xh*zz-zh*xz)/det,gz=(zh*xx-xh*xz)/det;
    for(const link of a.links){
      let prev=a,l=link,run=0;
      while(l&&!l.span&&(run+=l.length)<16){
        const p=l.p;
        if(p.links.length!==2||p.guess||p.deck!=null)break;
        const target=a.h+gx*(p.x-a.x)+gz*(p.z-a.z);
        const delta=Math.max(-.55,Math.min(.55,target-p.h));
        p.correction=(p.correction||0)+delta*(1-smooth(run/16));
        p.constraints=(p.constraints||0)+1;
        l=p.links.find(q=>q.p!==prev);prev=p;
      }
    }
  }
  for(const p of nodes.values())if(p.constraints)p.h+=p.correction/p.constraints;
  // Refit to the smoothed approaches before imposing clearance constraints.
  gradeBridges(runs,bankHeight);
  separateCrossings(edges,runs);
  crownBridges(runs);
  // Round sharp joins within one metre of the source polyline. Preserve
  // intersections and dead ends. Compute all shifts before moving nodes.
  for(const a of nodes.values()){
    if(a.links.length!==2)continue;
    const [{p:b,length:l},{p:c,length:r}]=a.links;
    const dx=(b.x-a.x)/l+(c.x-a.x)/r,dz=(b.z-a.z)/l+(c.z-a.z)/r;
    const f=Math.min(.22*Math.min(l,r),.85/Math.max(.001,Math.hypot(dx,dz)));
    a.shift=[dx*f,dz*f];
  }
  for(const a of nodes.values())if(a.deckPosition){[a.x,a.z]=a.deckPosition;}else if(a.shift){a.x+=a.shift[0];a.z+=a.shift[1];}
  if(collect){
    // Record the final, rounded geometry and height at each exact source
    // station. All neighboring tiles then use these same deck or bore vertices.
    for(const {a,b,w,way,start,end,n,measured} of edges){
      if(!(way.bridge||way.tunnel)||measured||!collect.has(way.structureSourceKey))continue;
      let plan=collect.get(way.structureSourceKey);
      if(!plan){plan={width:w,tunnel:!!way.tunnel,points:new Float64Array((n+1)*3).fill(NaN)};collect.set(way.structureSourceKey,plan);}
      plan.points.set([a.x,a.z,a.h],start*3);plan.points.set([b.x,b.z,b.h],end*3);
      if(way.tunnel){
        if(start===0)plan.startPortal=tunnelPortal(a);
        if(end===n)plan.endPortal=tunnelPortal(b);
      }
    }
    return collect;
  }
  const out=[];
  for(const {a,b,w,dirt,id,station,way,measured,noPier,crossing,start,end,n} of edges){
    if(!near(a,b,30))continue;
    const row=[(east-a.x)/M,(north-a.z)/M,(east-b.x)/M,(north-b.z)/M,w/M,+dirt,station,a.h,b.h,id];
    if(w<5.5||dirt)row.push(0);
    if(way.bridge){row.bridge=true;row.survey=!!measured;row.cycle=way.subclass==='cycleway';}
    if(way.tunnel){
      row.tunnel=true;
      row.startPortal=way.profile?.tunnel?start===0&&!!way.profile.startPortal:tunnelPortal(a);
      row.endPortal=way.profile?.tunnel?end===n&&!!way.profile.endPortal:tunnelPortal(b);
    }
    if(way.inferred)row.inferred=true;
    row.sourceEnds=(a.sourceNode?1:0)|(b.sourceNode?2:0);row.roadClass=way.c;row.subclass=way.subclass;row.attrs={...way.attrs,spanLength:way.spanLength};row.surface=surfaceKind(way.attrs.surface,dirt);
    if(noPier)row.noPier=true;
    if(way.rail){
      row.rail=true;row.railKind=way.railKind;row.tags=way.tags;row.paint='none';
      if(crossing)row.crossing=true;
      out.push(row);continue;
    }
    row.roughness=surfaceRoughness(row.surface,way.attrs.smoothness,way.attrs.tracktype);
    row.cycle=way.subclass==='cycleway'||way.attrs.cycling==='designated';
    if(way.tunnel||way.bridge||!dirt&&(w>=4||way.c==='service'&&detail))row.shoulder=[railSeat(a,b,w,1,sample),railSeat(b,a,w,-1,sample)];
    paintAndRails(row,way,detail);
    if(!row.bridge&&!row.tunnel&&w<4&&!row.guard)delete row.shoulder;
    out.push(row);
  }
  return out;
}

// The two segments meeting at a bend share one mitred offset at the
// smoothed centre height. Sample exposure outside the cut, including
// across tile boundaries where the scenery height sampler is clamped.
function railSeat(a,b,width,sign,sample){
  const normal=p=>{
    const dx=p.x-a.x,dz=p.z-a.z,l=Math.hypot(dx,dz)||1;
    return [-dz/l,dx/l];
  };
  const [nx,nz]=normal(b),radius=width*.5+.63;
  let x=nx*radius,z=nz*radius;
  const neighbours=a.links.filter(e=>e.p!==b&&(e.span||e.bridge||e.w>=3&&!e.dirt));
  if(neighbours.length===1){
    const other=neighbours[0], [u,v]=normal(other.p);
    const scale=Math.min(1.25,1/Math.max(.001,1-nx*u-nz*v));
    const r=(width+other.w)*.25+.63;
    if(Math.hypot(nx-u,nz-v)>.5){x=(nx-u)*scale*r;z=(nz-v)*scale*r;}
  }
  const len=Math.hypot(x,z)||1,dx=sign*x/len,dz=sign*z/len;
  return {x:a.x,z:a.z,h:a.h,dx:x*sign,dz:z*sign,
    left:a.h-sample(a.x+dx*19,a.z+dz*19),right:a.h-sample(a.x-dx*19,a.z-dz*19)};
}

export function railPoint(seats,t,side){
  const [a,b]=seats;
  return [a.x+(b.x-a.x)*t+side*(a.dx+(b.dx-a.dx)*t),
          a.z+(b.z-a.z)*t+side*(a.dz+(b.dz-a.dz)*t),a.h+(b.h-a.h)*t];
}

// Refine only road corridors using the same triangles for tyre contact,
// camera and rendering. Keep the full carriageway and rail seats level
// before feathering the cut into the original slope.
export function liveRoadbed(grid,segments){
  if(!segments.length)return;
  const n=CELLS*SUBDIVISIONS,step=side/n,F=n+1;
  const total=new Float64Array(F*F),weights=new Float64Array(F*F),masks=new Float32Array(F*F);
  const hits=[];
  // When two stacked switchbacks influence one cell, assign the closer
  // road edge. Averaging the two bench elevations destroys both grades.
  const owner=new Float32Array(F*F).fill(Infinity),anchor=new Float32Array(F*F);
  for(const row of segments){
    if(row.bridge||row.tunnel||row.crossing&&row.rail)continue;
    const [a,b,c,d,w,,s,h,y]=row;
    const x=a*M,z=b*M,dx=(c-a)*M,dz=(d-b)*M,len2=dx*dx+dz*dz;
    if(len2<.0001)continue;
    const width=w*M,rank=priority(width),radius=width*.5;
    const extra=(row.attrs?.sidewalk&&row.attrs.sidewalk!=='no'?1.65:0)+(row.attrs?.cycleway==='track'?1.6:0);
    const narrow=row.rail||row.roadClass==='path'||row.roadClass==='track';
    const flat=radius+(narrow ? .85 : Math.max(3.45,(row.attrs?.shoulderWidth??0)+extra));
    const fade=narrow?4:row.attrs?.cutting?7:row.attrs?.embankment?16:11,reach=flat+fade;
    const min=v=>Math.max(0,Math.floor((v-reach)/step));
    const max=v=>Math.min(n,Math.ceil((v+reach)/step));
    const x0=min(Math.min(x,x+dx)),x1=max(Math.max(x,x+dx));
    const z0=min(Math.min(z,z+dz)),z1=max(Math.max(z,z+dz));
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
      const u=i*step-x,v=j*step-z,axial=(u*dx+v*dz)/len2,t=clamp(axial);
      const lateral=Math.hypot(u-t*dx,v-t*dz);
      if(lateral>=reach)continue;
      const k=j*F+i,mask=smooth((reach-lateral)/fade);
      const edge=lateral-radius,level=h+(y-h)*t;
      if(!weights[k])hits.push(k);
      else if(Math.abs(anchor[k]-level)>2.25||edge*owner[k]<0&&Math.abs(anchor[k]-level)>.35){
        if(edge>=owner[k])continue;
        total[k]=weights[k]=masks[k]=0;
      }
      if(edge<owner[k]){owner[k]=edge;anchor[k]=level;}
      // A trail running down the cliff must not cut across a main road.
      // Blend contributions in the shoulder, avoiding nearest-way steps.
      const offset=Math.max(0,lateral-radius+.8);
      const influence=mask*rank**4/(1+offset*offset)**2;
      // Extrapolate the tangent over short joins. Clamping to either
      // endpoint here puts a flat spot at every segment boundary.
      const along=t+Math.max(-3,Math.min(3,axial-t));
      total[k]+=(h+(y-h)*along)*influence;weights[k]+=influence;
      masks[k]=Math.max(masks[k],mask);
    }
  }
  const records=[];
  for(const k of hits){
    const i=k%F,j=(k-i)/F;
    const base=gridHeight(grid,grid.east-i*step/M,grid.north-j*step/M);
    const target=total[k]/weights[k]/M;
    const delta=(target-base)*masks[k];
    if(Math.abs(delta)>.001)records.push(k,base+delta);
  }
  if(records.length){
    applyRoadbed(grid,records);
    for(let i=0;i<records.length;i+=2){
      const k=records[i],x=k%F,z=(k-x)/F;
      if(!(x%SUBDIVISIONS||z%SUBDIVISIONS))grid.values[z/SUBDIVISIONS*(CELLS+1)+x/SUBDIVISIONS]=records[i+1];
    }
  }
  bindClearance(grid,segments);
}
export function bindClearance(grid,segments){
  const bins=new Map(),tunnels=new Map();
  for(const row of segments){
    const [a,b,c,d,w]=row;
    const radius=row.tunnel?tunnelBore(row,w*M/2).outer/M:w/2;
    const r=radius+6/M,table=row.tunnel?tunnels:bins;
    for(let i=Math.floor((Math.min(a,c)-r)/16);i<=Math.floor((Math.max(a,c)+r)/16);i++)
      for(let j=Math.floor((Math.min(b,d)-r)/16);j<=Math.floor((Math.max(b,d)+r)/16);j++){
        const key=i*10000+j;if(!table.has(key))table.set(key,[]);table.get(key).push(row);
      }
  }
  const key=(x,z)=>Math.floor((grid.east-x/M)/16)*10000+Math.floor((grid.north-z/M)/16);
  // Only clear exposed tunnel bores and portal approaches. Do not remove
  // vegetation from the ground above a fully buried tunnel.
  grid.clearTunnel=(x,z,margin=.2)=>!(tunnels.get(key(x,z))??[]).some(row=>{
    const [a,b,c,d,w,,,h,y]=row,dx=c-a,dz=d-b,u=grid.east-x/M-a,v=grid.north-z/M-b;
    const t=clamp((u*dx+v*dz)/(dx*dx+dz*dz||1));
    const radius=tunnelBore(row,w*M/2).outer+Math.max(.5,margin);
    if((u-t*dx)**2+(v-t*dz)**2>(radius/M)**2)return false;
    const top=h+(y-h)*t+TUNNEL_ROOF;
    const ground=grid.values?gridHeight(grid,x/M,z/M):null;
    return ground==null||ground*M<=top+.35;
  });
  // Scattered vegetation needs a wide verge. Surveyed trunks can stand
  // on a narrow pavement as long as they clear the carriageway.
  grid.clearRoad=(x,z,margin=3)=>grid.clearTunnel(x,z,margin)&&!(bins.get(key(x,z))??[]).some(([a,b,c,d,w])=>{
    const dx=c-a,dz=d-b,u=grid.east-x/M-a,v=grid.north-z/M-b;
    const t=clamp((u*dx+v*dz)/(dx*dx+dz*dz||1));
    return (u-t*dx)**2+(v-t*dz)**2<(w*.5+margin/M)**2;
  });
  // Grass alone can return to the transparent shoulders of a natural track.
  // Keep the full clearance for buildings, ordinary roads and larger plants.
  grid.clearGrassRoad=(x,z,margin=.15,kind=0)=>grid.clearTunnel(x,z,margin)&&!(bins.get(key(x,z))??[]).some(row=>{
    const [a,b,c,d,w]=row,dx=c-a,dz=d-b,u=grid.east-x/M-a,v=grid.north-z/M-b;
    const t=clamp((u*dx+v*dz)/(dx*dx+dz*dz||1));
    const d2=(u-t*dx)**2+(v-t*dz)**2;
    if(d2>=(w*.5+margin/M)**2)return false;
    if(!grassyTrailCover(kind)||terrainRoadTexture(row.surface??(row[5]?'gravel':'road'),row.attrs??{},row.roadClass,row.subclass)!==NATURAL_PATH_MATERIAL)return true;
    const width=Math.min(6.2,Math.max(.2,Math.round(w*M/.2)*.2));
    const {offset,half}=grassTrackProfile(x,z,width);
    const signed=Math.sqrt(d2)*M*(u*dz-v*dx<0?-1:1);
    return Math.abs(signed-offset)<half+Math.min(.075,margin*.42);
  });
}
