// Simplify bounded blocks once, rather than walking the whole recording every
// time the minimap turns. Original samples remain intact for export and totals.
const caches=new WeakMap(),BLOCK=64;
function distanceSquared(p,a,b){
  const dx=b[1]-a[1],dz=b[3]-a[3],t=Math.max(0,Math.min(1,((p[1]-a[1])*dx+(p[3]-a[3])*dz)/(dx*dx+dz*dz||1)));
  return (p[1]-a[1]-t*dx)**2+(p[3]-a[3]-t*dz)**2;
}
export function simplifyTrace(points,tolerance=.45){
  if(points.length<3)return points.slice();
  const keep=new Uint8Array(points.length),stack=[[0,points.length-1]];keep[0]=keep[points.length-1]=1;
  while(stack.length){const [a,b]=stack.pop();let distance=tolerance*tolerance,index=-1;
    for(let i=a+1;i<b;i++){const d=distanceSquared(points[i],points[a],points[b]);if(d>distance){distance=d;index=i;}}
    if(index>=0){keep[index]=1;stack.push([a,index],[index,b]);}
  }
  return points.filter((_,i)=>keep[i]);
}
function block(points){
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
  for(const p of points){minX=Math.min(minX,p[1]);maxX=Math.max(maxX,p[1]);minZ=Math.min(minZ,p[3]);maxZ=Math.max(maxZ,p[3]);}
  return {points:simplifyTrace(points),minX,maxX,minZ,maxZ};
}
export function visibleTraceBlocks(points,x,z,radius){
  let cache=caches.get(points);
  if(!cache||points.length<cache.count||cache.first!==points[0]){cache={count:0,first:points[0],start:0,blocks:[]};caches.set(points,cache);}
  while(points.length-cache.start>=BLOCK){cache.blocks.push(block(points.slice(cache.start,cache.start+BLOCK)));cache.start+=BLOCK-1;}
  if(cache.count!==points.length){cache.tail=block(points.slice(cache.start));cache.count=points.length;}
  return [...cache.blocks,cache.tail].filter(b=>b&&b.maxX>=x-radius&&b.minX<=x+radius&&b.maxZ>=z-radius&&b.minZ<=z+radius);
}
