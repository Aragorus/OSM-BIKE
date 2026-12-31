import {structureSegmentKey,roadMargin} from './live-roads.js?v=structure-continuity1';
import {segmentBounds} from './osm-index.js';
import {hiddenRail} from './osm-detail.js?v=building-gen1';

// A ride-level cache of complete bridge and tunnel components, not of individual scene
// tiles. Vector tiles and DEM tiles are deliberately independent of scene tiles.
const seamPad=.85,scenePad=35,limit=4096;
const structure=w=>!w.rail&&(w.tunnel?w.tags?.tunnel!=='no'&&w.tags?.tunnel!=='building_passage':w.bridge&&w.tags?.bridge!=='no');
const near=(a,b,pad=0)=>a[0]<=b[2]+pad&&a[2]>=b[0]-pad&&a[1]<=b[3]+pad&&a[3]>=b[1]-pad;
const boundsOf=ways=>ways.reduce((box,w)=>{const a=segmentBounds(w.a,w.b);return [Math.min(box[0],a[0]),Math.min(box[1],a[1]),Math.max(box[2],a[2]),Math.max(box[3],a[3])];},[Infinity,Infinity,-Infinity,-Infinity]);
const sorted=(a,b)=>a<b?-1:a>b?1:0;
export function sourceTileKeys(grid,[l,b,r,t],pad=0){
  const [u,v]=grid.at(r+pad,t+pad),[x,y]=grid.at(l-pad,b-pad),keys=[];
  for(let j=Math.max(0,Math.floor(v));j<=Math.min(grid.n-1,Math.floor(y));j++)for(let i=Math.floor(u);i<=Math.floor(x);i++)keys.push(i+'/'+j);
  return keys;
}
// Include mapped rail corridors in the canonical crossing solve too. Their
// render/collision rows still belong to the existing rail generator.
function* crossingRails(data){
  for(const f of data.objects??[]){
    const t=f.t??{};if(f.node||!t.railway||hiddenRail(t)||['abandoned','disused','razed','construction','proposed'].includes(t.railway))continue;
    let station=0;
    for(let i=1;i<f.p.length;i++){
      const a=f.p[i-1],b=f.p[i],length=Math.hypot(a[0]-b[0],a[1]-b[1]);
      if(length<.01)continue;
      yield {a,b,station,rail:true,railKind:'rail_'+t.railway,c:'rail',id:'rail:'+f.id,tags:t,bridge:!!t.bridge&&t.bridge!=='no',layer:Number(t.layer)||0,dirt:false};
      station+=length;
    }
  }
}
function crossesSceneSeam(bounds,side){
  return Math.floor((bounds[0]-scenePad)/side)!==Math.floor((bounds[2]+scenePad)/side)||
    Math.floor((bounds[1]-scenePad)/side)!==Math.floor((bounds[3]+scenePad)/side);
}
export function structureProfileSource({sourceGrid,loadVectors,solve,side,signal}){
  const indexes=new WeakMap(),known=new Map();
  // Endpoint lookup avoids repeatedly scanning large MVT transportation lists.
  function records(tile,data){
    let index=indexes.get(data);if(index)return index;
    const entries=[],bins=new Map();
    for(const way of data.ways){
      if(!structure(way))continue;
      const rec={way,key:structureSegmentKey(way),tile};entries.push(rec);
      for(const end of [0,1]){
        const p=end?way.b:way.a,k=Math.floor(p[0])+'/'+Math.floor(p[1]);
        if(!bins.has(k))bins.set(k,[]);bins.get(k).push({rec,end,p});
      }
    }
    index={entries,bins};indexes.set(data,index);return index;
  }
  async function discover(seed,loaded){
    const component=new Map([[seed.key,seed]]),queue=[seed],parents=new Map(),vertices=new Map(),tiles=new Set();
    const node=(rec,end)=>{const k=rec.key+'@'+end;if(!parents.has(k)){parents.set(k,k);vertices.set(k,end?rec.way.b:rec.way.a);}return k;};
    const root=k=>{while(parents.get(k)!==k){parents.set(k,parents.get(parents.get(k)));k=parents.get(k);}return k;};
    function join(a,b){a=root(a);b=root(b);if(a!==b)parents.set(a<b?b:a,a<b?a:b);}
    for(let i=0;i<queue.length;i++){
      signal?.throwIfAborted();if(queue.length>limit)return null;
      const rec=queue[i];
      for(const end of [0,1]){
        const p=end?rec.way.b:rec.way.a,k=node(rec,end);
        const keys=sourceTileKeys(sourceGrid,[p[0],p[1],p[0],p[1]],seamPad);
        for(const tile of keys){
          tiles.add(tile);if(tiles.size>40)return null;
          let data=loaded.get(tile);if(!data){data=await loadVectors(tile);loaded.set(tile,data);}
          const {bins}=records(tile,data);
          for(let x=Math.floor(p[0]-seamPad);x<=Math.floor(p[0]+seamPad);x++)for(let z=Math.floor(p[1]-seamPad);z<=Math.floor(p[1]+seamPad);z++)for(const other of bins.get(x+'/'+z)??[]){
            const w=other.rec.way;if((rec.way.layer??0)!==(w.layer??0)||!!rec.way.tunnel!==!!w.tunnel)continue;
            const d=Math.hypot(p[0]-other.p[0],p[1]-other.p[1]);
            // Same quantized coordinate is a real junction. Only stitch a
            // small MVT quantization discrepancy across a source tile edge,
            // on the same road, not parallel carriageways or a crossing.
            if(d>.014&&!(tile!==rec.tile&&rec.way.id===w.id&&d<=seamPad))continue;
            join(k,node(other.rec,other.end));
            if(!component.has(other.rec.key)){component.set(other.rec.key,other.rec);queue.push(other.rec);}
          }
        }
      }
    }
    const groups=new Map();
    for(const k of [...vertices.keys()].sort(sorted)){const r=root(k),p=vertices.get(k);if(!groups.has(r))groups.set(r,p);}
    return [...component.values()].sort((a,b)=>sorted(a.key,b.key)).map(rec=>({...rec.way,structureSourceKey:rec.key,a:groups.get(root(node(rec,0))),b:groups.get(root(node(rec,1)))}));
  }
  async function componentFor(seed,loaded){
    if(known.has(seed.key))return known.get(seed.key);
    const ways=await discover(seed,loaded);if(!ways)return null;
    const keys=ways.map(structureSegmentKey);
    if(known.has(keys[0]))return known.get(keys[0]);
    const bounds=boundsOf(ways);
    const stitched=ways.some(w=>structureSegmentKey({...w,structureSourceKey:undefined})!==w.structureSourceKey);
    if(!stitched&&!crossesSceneSeam(bounds,side)){for(const key of keys)known.set(key,Promise.resolve(null));return null;}
    if(Math.max(bounds[2]-bounds[0],bounds[3]-bounds[1])>12000)return null;
    const inputKeys=sourceTileKeys(sourceGrid,bounds,roadMargin+10);
    if(inputKeys.length>48)return null;
    // Canonical inputs are selected around the entire structure, not the current
    // scene tile. Include crossing roads so a clearance correction at the far
    // end cannot change the deck or bore height independently in another tile.
    const promise=(async()=>{
      const members=new Map(ways.map(w=>[structureSegmentKey(w),w])),corridor=new Map();
      await Promise.all(inputKeys.map(async tile=>{
        const data=loaded.get(tile)??await loadVectors(tile);loaded.set(tile,data);
      }));
      for(const tile of inputKeys)for(const w of [...loaded.get(tile).ways,...crossingRails(loaded.get(tile))]){
        if(!near(segmentBounds(w.a,w.b),bounds,roadMargin+5))continue;
        const key=structureSegmentKey(w);corridor.set(key,members.get(key)??w);
      }
      for(const [key,w] of members)corridor.set(key,w);
      const profiles=await solve({bounds,keys,ways:[...corridor.entries()].sort((a,b)=>sorted(a[0],b[0])).map(([,w])=>w)});
      // Reject malformed/partial samples instead of pinning one endpoint to NaN.
      for(const w of ways){const key=structureSegmentKey(w),p=profiles.get(key);if(!p)continue;
        const count=Math.ceil(Math.hypot(w.b[0]-w.a[0],w.b[1]-w.a[1])/6)+1;
        if(p.points.length!==count*3||!p.points.every(Number.isFinite)||!(p.width>0))throw Error('Incomplete structure profile');
      }
      return {ways,profiles};
    })();
    for(const k of keys)known.set(k,promise);
    // Bound a long ride's cache by components/segment records. Pending plans
    // remain usable by the callers holding their promises.
    while(known.size>16384)known.delete(known.keys().next().value);
    try{return await promise;}catch(e){for(const k of keys)if(known.get(k)===promise)known.delete(k);throw e;}
  }
  return async(features,east,north)=>{
    const loaded=new Map(features),scene=[east-side,north-side,east,north],seeds=[];
    for(const [tile,data] of features)for(const rec of records(tile,data).entries)if(near(segmentBounds(rec.way.a,rec.way.b),scene,scenePad))seeds.push(rec);
    const ways=new Map(),profiles=new Map(),visited=new Set();
    // Sequential component requests avoid repeatedly discovering the same
    // structure; downloads inside a component still share the provider cache.
    for(const seed of seeds){
      if(visited.has(seed.key))continue;visited.add(seed.key);
      let plan;try{plan=await componentFor(seed,loaded);}catch(error){if(signal?.aborted)throw error;continue;}
      if(!plan)continue;
      for(const w of plan.ways){const key=structureSegmentKey(w);visited.add(key);ways.set(key,w);}
      for(const [key,value] of plan.profiles)if(value)profiles.set(key,value);
    }
    return {ways,profiles};
  };
}

// Compatibility for the bridge-only test fixtures and previous source callers.
export const bridgeProfileSource=structureProfileSource;
