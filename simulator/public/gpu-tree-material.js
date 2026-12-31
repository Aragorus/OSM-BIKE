// Materials consume the GPU-compacted placement attributes directly.
import {G,N} from './gpu-runtime.js';
export function nativeGpuTreeMaterial(texture,sprite,band){
  const mat=new G.MeshLambertNodeMaterial({vertexColors:false,alphaTest:sprite?.18:.38,side:G.DoubleSide});
  mat.name='WOW GPU '+(sprite?'tree impostor':'tree mesh');mat.userData.gpuTree=true;
  const root=N.attribute('procRoot','vec4'),axes=N.attribute('procAxes','vec4'),tint=N.attribute('procTint','vec4');
  const pos=N.attribute('position','vec3'),size=N.length(axes.xy).max(.00001);
  let layer;
  if(sprite){
    const worldRoot=N.modelWorldMatrix.mul(N.vec4(root.xyz,1)).xyz;
    const ray=N.cameraPosition.sub(worldRoot),angle=N.atan(ray.x,ray.z);
    const yaw=N.atan(axes.y,axes.x);
    mat.positionNode=N.vec3(root.x.add(pos.x.mul(angle.cos()).mul(size)),root.y.add(pos.y.mul(axes.z)),root.z.sub(pos.x.mul(angle.sin()).mul(size)));
    mat.normalNode=N.transformNormalToView(N.vec3(0,1,.04).normalize());
    layer=N.int(angle.sub(yaw).div(Math.PI/4).round().add(8).mod(8).add(2));
  }else{
    mat.positionNode=N.vec3(root.x.add(axes.x.mul(pos.x)).add(axes.y.mul(axes.w).mul(pos.z)),root.y.add(axes.z.mul(pos.y)),root.z.sub(axes.y.mul(pos.x)).add(axes.x.mul(axes.w).mul(pos.z)));
    const n=N.attribute('normal','vec3'),c=axes.x.div(size),s=axes.y.div(size);
    const nx=n.x.div(size),ny=n.y.div(axes.z.max(.00001)),nz=n.z.div(size.mul(axes.w).max(.00001));
    mat.normalNode=N.transformNormalToView(N.vec3(c.mul(nx).add(s.mul(nz)),ny,c.mul(nz).sub(s.mul(nx))).normalize());
    layer=N.int(N.attribute('procPart','float').round());
  }
  const tex=N.texture(texture,N.uv()).depth(layer);
  const rgb=(sprite?tex.rgb.div(tex.a.max(.20)).mul(.6**2.2):tex.rgb.mul(N.attribute('color','vec3'))).mul(tint.rgb);
  const limits=N.uniform(band.value??new G.Vector4(...band)).onRenderUpdate(()=>band.value??new G.Vector4(...band));
  const dist=N.length(N.positionWorld.xz.sub(N.cameraPosition.xz)).mul(.9144);
  const range=N.select(limits.y.lessThanEqual(limits.x),N.float(1),N.smoothstep(limits.x,limits.y,dist)).mul(N.float(1).sub(N.smoothstep(limits.z,limits.w,dist)));
  const pattern=N.fract(N.fract(N.dot(N.screenCoordinate.xy,N.vec2(.06711056,.00583715))).mul(52.9829189));
  const lodMask=sprite?N.step(root.w,pattern):N.float(1).sub(N.step(root.w,pattern));
  mat.colorNode=N.vec4(rgb,tex.a.mul(lodMask).mul(N.step(pattern,range)));
  return mat;
}
