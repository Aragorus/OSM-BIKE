// Snap the directional shadow camera in its own coordinate system. Moving
// along a light-space axis by one texel then preserves the world-space grid.
export function stabilizedShadowCenter(position,direction,halfExtent,mapSize){
  const length=Math.hypot(direction.x,direction.y,direction.z);
  if(!length||!(halfExtent>0)||!(mapSize>0))return {x:position.x,y:position.y,z:position.z};
  const x=direction.x/length,y=direction.y/length,z=direction.z/length;
  // Match the directional camera's world-up convention, with a fallback
  // when the sun is directly overhead.
  let rx=z,ry=0,rz=-x;
  if(Math.hypot(rx,rz)<1e-6){rx=0;ry=-z;rz=y;}
  const rl=Math.hypot(rx,ry,rz);rx/=rl;ry/=rl;rz/=rl;
  const ux=y*rz-z*ry,uy=z*rx-x*rz,uz=x*ry-y*rx;
  const texel=2*halfExtent/mapSize;
  const snap=v=>Math.round(v/texel)*texel;
  const r=snap(position.x*rx+position.y*ry+position.z*rz);
  const u=snap(position.x*ux+position.y*uy+position.z*uz);
  const d=snap(position.x*x+position.y*y+position.z*z);
  return {x:r*rx+u*ux+d*x,y:r*ry+u*uy+d*y,z:r*rz+u*uz+d*z};
}
