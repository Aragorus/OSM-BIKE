// Resolve a map click without inventing sea-level anchors on expansion maps.
export async function roadDrawPoint(x,z,{hit,requireAnchor=false,pack,fallbackHeight=0,signal}={}){
 if(hit)return [...hit.point];
 if(requireAnchor)throw Error('Click an existing road to anchor the start, or enable Start anywhere.');
 if(pack){
  if(!pack.tileAt(x,z))throw Error('Choose a point on supplied mainland terrain.');
  const height=await pack.groundHeight(x,z,signal);
  if(!Number.isFinite(height))throw Error('Choose a point on solid terrain or an existing road.');
  return [x,height,z];
 }
 return [x,Number.isFinite(fallbackHeight)?fallbackHeight:0,z];
}
