// The same grade runs in linear light on both sides of the mesh transition,
// before scene fog. Keep deep night dark and roll off the lift on bright snow.
export const terrainLightGLSL=`
vec3 terrainLight(vec3 light,float meters){
  float y=dot(light,vec3(.2126,.7152,.0722));
  float lift=smoothstep(500.,2250.,meters)*(1.-smoothstep(.42,.91,y));
  vec3 colour=max(vec3(0.),light+.24*lift*(light-vec3(y)))*(1.+.14*lift);
  float aerial=smoothstep(400.,12500.,meters);
  vec3 haze=vec3(.021,.044,.075)*smoothstep(.0,.075,y);
  return mix(colour,colour*vec3(.75,.89,1.05)+haze,aerial);
}
`;

// Don't put a Promise on the grid (which may cross a worker boundary).
const pending=new WeakMap();
export function retainImagery(grid,job){
  const done=job.catch(()=>null).then(photo=>{
    if(photo){grid.satelliteFallback=photo;if(!grid.satellite?.provider)grid.satellite=photo;}
    pending.delete(grid);
    return photo;
  });
  pending.set(grid,done);
}
export function pendingImagery(grid){return pending.get(grid);}

// A surface can be evicted while the provider is still resolving.
export function applyLateImagery(job,texture,start,clock){
  let active=true;
  job.then(photo=>{
    if(!active||!photo||texture.userData.regional)return;
    texture.image.data=photo.rgb;
    texture.needsUpdate=true;
    start.value=clock.value;
  });
  return ()=>{active=false;};
}
