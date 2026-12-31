// Reviewed local-space deck profiles fill native stair/mesh cracks only within
// a bridge's central roadway. They never add visible geometry or extend banks.
export function bridgeDeckGeometry({profile,halfWidth}){
  if(!Array.isArray(profile)||profile.length<2||profile.length>512||!Number.isFinite(halfWidth)||halfWidth<=0||halfWidth>20||profile.some((p,i)=>p.length!==2||!p.every(Number.isFinite)||i&&p[0]<=profile[i-1][0]))throw Error('Invalid bridge support profile');
  const positions=new Float32Array(profile.length*6),indices=[];
  profile.forEach(([x,y],i)=>{positions.set([x,y,-halfWidth,x,y,halfWidth],i*6);if(i){const a=(i-1)*2,b=a+1,c=i*2,d=c+1;indices.push(a,b,c,b,d,c);}});
  return{positions,collision:new Uint32Array(indices)};
}
