// Distances in metres. OSM scene tiles are 533 1/3 world units across.
const span=1600/3*.9144;
export const MAX_RENDER_DISTANCE=5000,MAX_LOAD_DISTANCE=5000,MAX_DISTANT_IMAGERY_RANGE=30000;
export function distances(value){
  const legacy=({1:485,2:975,4:1950})[value?.drawDistance]??1950;
  const renderDistance=Number.isInteger(value?.renderDistance)?Math.max(250,Math.min(MAX_RENDER_DISTANCE,value.renderDistance)):legacy;
  const loadDistance=Math.max(renderDistance,Math.min(MAX_LOAD_DISTANCE,Number.isInteger(value?.loadDistance)?value.loadDistance:renderDistance+450));
  return {renderDistance,loadDistance,drawDistance:Math.ceil(renderDistance/span)};
}

// Test the closest point of the tile footprint, not its centre. A tile that
// straddles the circumference is needed to avoid terrain/road holes.
export function tileDistanceSquared(tile,x,z){
  const dx=Math.max(0,Math.abs((31.5-tile.x)*span-x)-span/2);
  const dz=Math.max(0,Math.abs((31.5-tile.y)*span-z)-span/2);
  return dx*dx+dz*dz;
}
export const MAX_SCENERY_RADIUS=2*span;
// Both terrain and close scenery are discs around the actual rider, not
// square windows that move only when the rider crosses a tile boundary.
export function rideWindow(index,x,z,range){
  const ground=[],scenery=[],cx=Math.floor(32-x/span),cy=Math.floor(32-z/span);
  const r=Math.ceil(range/span),objects=Math.min(range,MAX_SCENERY_RADIUS);
  for(let i=cx-r;i<=cx+r;i++)for(let j=cy-r;j<=cy+r;j++){
    const t=index.get(i+'/'+j);
    if(t&&tileDistanceSquared(t,x,z)<=range*range)ground.push(t);
  }
  const rank=t=>((31.5-t.x)*span-x)**2+((31.5-t.y)*span-z)**2;
  ground.sort((a,b)=>rank(a)-rank(b));
  // Keep the existing 25-tile safety budget; prefer the closest intersecting
  // footprints, with no corner tiles wholly outside the scenery radius.
  for(const t of ground)if(tileDistanceSquared(t,x,z)<=objects*objects&&scenery.length<25)scenery.push(t);
  return {ground,textures:ground,scenery};
}

// Warm the same source caches used by live rides. Only schedule one request
// per idle streaming tick, and never run the road solver in the preload ring.
export function preloadSources(sources,signal){
  let pending=false,queue=[],lastX=Infinity,lastZ=Infinity,lastRange=0;
  return (x,z,range)=>{
    if(signal.aborted||pending)return;
    if(lastRange!==range||Math.hypot(x-lastX,z-lastZ)>120){
      lastX=x;lastZ=z;lastRange=range;queue=[];
      for(const [grid,read,capacity] of sources){
        const [u,v]=grid.at(x,z),r=Math.min(range/grid.span,Math.ceil(Math.sqrt(capacity)));
        const jobs=[];
        for(let i=Math.floor(u-r);i<=u+r;i++)for(let j=Math.floor(v-r);j<=v+r;j++){
          const distance=Math.hypot(Math.max(0,Math.abs(i+.5-u)-.5),Math.max(0,Math.abs(j+.5-v)-.5))*grid.span;
          if(distance<=range&&j>=0&&j<grid.n)jobs.push({distance,read,key:i+'/'+j});
        }
        queue.push(...jobs.sort((a,b)=>a.distance-b.distance).slice(0,capacity));
      }
      queue.sort((a,b)=>a.distance-b.distance);
    }
    const job=queue.shift();
    if(!job)return;
    pending=true;
    Promise.resolve().then(()=>job.read(job.key)).catch(()=>{}).finally(()=>{pending=false;});
  };
}
