import {G,N} from './gpu-runtime.js';
export function nativeGrassMaterial(map,uniforms,gpuCards=false){
  const m=new G.MeshStandardNodeMaterial({map,alphaTest:.43,side:G.DoubleSide,roughness:.94});
  m.name='WOW grass '+(gpuCards?'GPU placement':'CPU placement');m.userData.gpuGrass=true;
  const place=N.attribute('place','vec4'),shape=N.attribute('shape','vec4'),look=N.attribute('look','vec4'),soil=N.attribute('soilColor','vec4'),edge=N.attribute("position","vec3").x,top=N.attribute("position","vec3").y;
  const world=N.modelWorldMatrix.mul(N.vec4(place.xyz,1)).xyz,far=N.length(world.sub(N.cameraPosition)).mul(.9144),part=soil.w.mul(255).div(far.max(.001)).pow(1.4).min(1),grow=N.select(part.greaterThanEqual(1),N.float(1),part.sub(look.w).div(part.mul(.3).max(.00001)).clamp(0,1)).mul(N.float(1).sub(N.smoothstep(98,126,far)));
  const widen=part.max(.001).pow(-.34).min(2.7),c=place.w.cos(),s=place.w.sin(),lean=shape.z.mul(grow),wide=shape.x.mul(widen).mul(grow),tall=shape.y.mul(grow).mul(N.mix(1,widen,.45));
  const wind=N.uniform(0).onRenderUpdate(()=>uniforms.grassTime.value),pulse=place.x.mul(.83).add(place.z.mul(.41)).add(wind.mul(1.3)).sin().mul(.07).add(.09);
  m.positionNode=N.vec3(place.x.add(edge.mul(c).mul(wide)).sub(s.mul(lean).mul(top)).add(pulse.mul(top).mul(tall)),place.y.add(edge.mul(shape.w).mul(widen).mul(grow)).add(tall.mul(top.sub(.035))),place.z.add(edge.mul(s).mul(wide)).add(c.mul(lean).mul(top)));
  const panel=look.z.mul(.5).floor(),mirror=look.z.mod(2).mul(2).sub(1),uv=N.vec2(panel.mod(2).add(.5).sub(mirror.mul(edge).mul(.497)),panel.mul(.5).floor().add(.003).add(top.mul(.994))).mul(.5);
  const tex=N.texture(map,uv),lum=N.dot(tex.rgb,N.vec3(.30,.58,.12)),tone=lum.max(0).sqrt().mul(.62).add(.70).clamp(.70,1.24);
  let ground=soil.xyz;
  if(!gpuCards){
    const low=N.attribute('lowPhoto','vec4'),high=N.attribute('highPhoto','vec4');
    const l=low.a.mul(N.uniform(1).onRenderUpdate(()=>uniforms.uLowPhotoBlend.value)),h=high.a.mul(N.uniform(1).onRenderUpdate(()=>uniforms.uHighPhotoBlend.value));
    ground=N.mix(ground,low.rgb.mul(l).add(high.rgb.mul(h)).div(l.add(h).max(.0001)).pow(2.2),l.add(h).clamp(0,1));
  }
  m.colorNode=N.vec4(N.mix(ground.mul(N.mix(.76,1.18,top)).mul(tone),ground.mul(N.mix(.78,1.03,top)),N.smoothstep(14,90,far).mul(.72)),tex.a);
  m.normalNode=N.transformNormalToView(N.vec3(edge.mul(c).mul(.53).sub(s.mul(.23)),1,edge.mul(s).mul(.53).add(c.mul(.23))).normalize());return m;
}
