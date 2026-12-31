// Native counterparts of the material sampling functions in hillside.js,
// terrain-palette.js, asphalt-finish.js and dolomites-textures.js. Keep the
// constants in metre/linear-light units, rather than grading the atlas by eye.
import {G,N} from './gpu-runtime.js';
const luminance=c=>N.dot(c,N.vec3(.30,.55,.15));
const oneMinus=x=>N.float(1).sub(x);
export const wave=(p,a,b)=>N.dot(p,N.vec2(a,b));
let noiseFn;
export function noise(p,alpine=false){
  if(!noiseFn){const hash=N.wgslFn(`fn wowTerrainHash(q:vec2<f32>, alpine:bool)->f32 {
    var s=fract(q.xyx*select(vec3<f32>(.1031),vec3<f32>(.1031,.1030,.0973),alpine));s+=vec3<f32>(dot(s,s.yzx+vec3<f32>(33.33)));return fract((s.x+s.y)*s.z);
  }`);noiseFn=N.wgslFn(`fn wowTerrainNoise(p:vec2<f32>, alpine:bool)->f32 {
    let i=floor(p);var f=fract(p);f=f*f*(vec2<f32>(3.)-2.*f);
    return mix(mix(wowTerrainHash(i,alpine),wowTerrainHash(i+vec2<f32>(1.,0.),alpine),f.x),mix(wowTerrainHash(i+vec2<f32>(0.,1.),alpine),wowTerrainHash(i+vec2<f32>(1.),alpine),f.x),f.y)-select(0.,.5,alpine);
  }`,[hash]);}
  return noiseFn({p,alpine:N.bool(alpine)});
}
export function reliefPalette(h,grade,island){
  const col=s=>N.vec3(...new G.Color(s).toArray());
  return island?N.mix(col('#ab9c69'),col('#958f88'),N.smoothstep(.025,.36,grade)):
    N.mix(N.mix(col('#4f673a'),col('#a19b66'),N.smoothstep(1490,2090,h)),col('#958f88'),N.smoothstep(2400,3050,h).max(N.smoothstep(.055,.43,grade)));
}
export function filteredAtlas(texture,uv,layer,dx=uv.dFdx(),dy=uv.dFdy(),minTexels=1.8,minScale=1){
  const k=N.float(minTexels).div(dx.length().max(dy.length()).max(.000001).mul(texture.image.width)).max(minScale);
  return N.texture(texture,uv).depth(N.int(layer)).grad(dx.mul(k),dy.mul(k));
}
export function detailAtlas(texture,uv,layer,dx,dy){
  const sharp=luminance(filteredAtlas(texture,uv,layer,dx,dy).rgb),avg=luminance(N.texture(texture,uv).depth(N.int(layer)).level(5).rgb);
  return sharp.add(.006).div(avg.add(.006)).pow(.9).clamp(.43,1.9).sub(1);
}
export function rockWeights(n){
  const a=n.abs(),s=a.xz.pow(4),use=N.smoothstep(.025,.18,oneMinus(a.y));
  return N.mix(N.vec3(0,1,0),N.vec3(s.x,0,s.y).div(s.x.add(s.y).max(1e-8)),use);
}
export function karstSample(texture,p,n,layer,distance,gx,gy,local){
  const close=oneMinus(N.smoothstep(8,48,distance)),axis=rockWeights(n),field=noise(p.xz.div(38).add(p.y.mul(.009)),true),strata=noise(N.vec2(p.y.mul(.15).add(p.x.mul(.025)).add(p.z.mul(.014)),p.x.mul(.039).sub(p.z.mul(.029))),true);
  const rot=(v)=>N.vec2(v.x.mul(.9848078).sub(v.y.mul(.1736482)),v.x.mul(.1736482).add(v.y.mul(.9848078)));
  const sample=N.Fn(()=>{const base=N.vec3(0).toVar(),fine=N.float(0).toVar();
    for(const [a,uv,dx,dy] of [[axis.x,p.zy,gx.zy,gy.zy],[axis.y,p.xz,gx.xz,gy.xz],[axis.z,p.xy,gx.xy,gy.xy]])N.If(a.greaterThan(.002),()=>{
      const broad=filteredAtlas(texture,uv.div(32),layer,dx.div(32),dy.div(32),3.2,1.35).rgb.toVar(),micro=luminance(broad).toVar();
      N.If(close.greaterThan(.001),()=>{const grains=filteredAtlas(texture,rot(uv).div(9).add(N.vec2(.367,.193)),layer,rot(dx).div(9),rot(dy).div(9),2.4,1.35).rgb.toVar();micro.assign(N.mix(micro,luminance(grains),close.mul(.28)));broad.assign(N.mix(broad,grains,close.mul(.18)));});
      base.addAssign(broad.mul(a));fine.addAssign(micro.mul(a));
    });return N.vec4(base,fine);})();
  const average=local?N.select(layer.greaterThan(10),N.float(.289),N.select(layer.greaterThan(4.5),N.float(.040),N.float(.439))):N.float(.20);
  const grain=luminance(sample.rgb).div(average).clamp(.27,2.1),flakes=sample.a.div(average).clamp(.24,2.25),bedding=strata.mul(.22).add(field.mul(.20)).add(1),facet=grain.mul(.76).add(.24).clamp(.40,1.83).mul(bedding);
  const mineral=local?N.select(layer.greaterThan(10),N.vec3(.36,.235,.127),N.select(layer.greaterThan(4.5),N.vec3(.143,.15,.157),N.vec3(.29,.265,.224))):N.vec3(.234,.217,.187);
  const chroma=sample.rgb.div(luminance(sample.rgb).max(.004)).clamp(.43,1.95),stone=mineral.mul(N.mix(N.vec3(1),chroma,.32)).mul(facet),lichen=N.smoothstep(.23,.48,field.add(strata.mul(.26))).mul(N.smoothstep(.24,.80,n.y.abs()));
  const rgb=N.mix(stone,N.vec3(.10,.12,.064).mul(facet),lichen.mul(.26)).mul(N.mix(.83,1.20,N.smoothstep(.12,.78,N.float(.51))));
  return {rgb,detail:N.mix(grain,flakes,close.mul(.25)).max(.12).pow(1.22).mul(bedding).clamp(.48,1.75),height:grain.sub(1).mul(.052).add(flakes.sub(grain).mul(.018)).add(strata.mul(.025)),axis};
}
export function satelliteLinear(rgb){return N.mix(rgb.div(12.92),rgb.add(.055).div(1.055).pow(2.4),N.step(N.vec3(.04045),rgb));}
export function asphaltConfidence(photo,fade){const y=luminance(photo.rgb),presence=photo.a.mul(255).sub(1).div(254).clamp(0,1),chroma=photo.r.max(photo.g).max(photo.b).sub(photo.r.min(photo.g).min(photo.b));return fade.mul(N.smoothstep(0,1/255,photo.a)).mul(oneMinus(N.smoothstep(.12,.54,presence))).mul(N.smoothstep(.065,.15,y)).mul(oneMinus(N.smoothstep(.82,.98,y))).mul(oneMinus(N.smoothstep(.12,.28,chroma)));}
export function asphaltTint(photo,fade){const y=luminance(photo.rgb);return N.mix(N.vec3(1.16),N.mix(N.vec3(1),photo.rgb.div(y.max(.065)).clamp(.83,1.17),.45).mul(y.max(.065).div(.29).pow(2.1).clamp(.58,5.6)),asphaltConfidence(photo,fade));}
export function asphaltFinish(texture,base,xz,dx,dy,photo,fade,wear,dist,alpine){
  const tint=asphaltTint(photo,fade),pale=N.smoothstep(.32,.68,luminance(photo.rgb)).mul(asphaltConfidence(photo,fade)),patches=wave(xz,.085,.061).sin().mul(.24).add(wave(xz,.27,-.17).cos().mul(.16)).add(.5),weather=pale.mul(.22).add(.035).add(N.select(wear.equal(2),N.float(.20),N.select(wear.equal(1),N.float(.11),N.select(wear.equal(4),N.float(.07),N.select(wear.equal(3),N.float(0),N.float(.025)))))).clamp(0,.48);
  const initial=base.mul(tint).mul(1.4).mul(alpine.mul(.38).add(1)).mul(weather.mul(patches.sub(.29)).add(1)),colour=N.mix(initial,N.vec3(luminance(initial)),weather.mul(.58));
  const confirmed=wear.equal(1).or(wear.equal(2)),fadeWear=N.select(confirmed,oneMinus(N.smoothstep(105,220,dist)),oneMinus(N.smoothstep(45,135,dist))),damage=noise(xz.div(46).add(N.vec2(17,31))).mul(.64).add(noise(xz.div(10.5).add(N.vec2(43,89))).mul(.36));
  const limits=N.select(wear.equal(2),N.vec2(.20,.47),N.select(wear.equal(1),N.vec2(.34,.60),N.select(wear.equal(4),N.vec2(.46,.66),N.select(wear.equal(5),N.vec2(.66,.80),N.vec2(.54,.69))))),coverage=N.smoothstep(limits.x,limits.y,damage),breakup=N.mix(.12,1,N.smoothstep(.26,.64,noise(xz.div(2.7).add(N.vec2(87,13))))),strength=N.select(wear.equal(2),N.float(.90),N.select(wear.equal(1),N.float(.74),N.select(wear.equal(4),N.float(.65),N.select(wear.equal(5),N.float(.42),N.float(.57)))));
  return N.Fn(()=>{const result=colour.toVar(),height=N.float(0).toVar();N.If(wear.notEqual(3).and(fadeWear.greaterThan(.001)).and(coverage.greaterThan(.002)),()=>{
    N.If(wear.equal(2),()=>{const patch=N.texture(texture,xz.div(6.5)).depth(N.int(34)).grad(dx.div(6.5),dy.div(6.5));result.assign(N.mix(result,patch.rgb.mul(tint),patch.a.mul(.85).clamp(0,.72).mul(fadeWear).mul(coverage)));});
    const rot=v=>N.vec2(v.x.mul(.956).sub(v.y.mul(.292)),v.x.mul(.292).add(v.y.mul(.956)));
    const warp=N.vec2(wave(xz,.44,.19).sin().add(wave(xz,.91,-.75).sin().mul(.45)),wave(xz,-.24,.39).sin().add(wave(xz,.59,.93).cos().mul(.45))).mul(.21),crack=N.texture(texture,rot(xz).add(warp).div(3.25)).depth(N.int(33)).grad(rot(dx).div(3.25),rot(dy).div(3.25));
    const opacity=crack.a.mul(1.65).clamp(0,.83).mul(fadeWear).mul(strength).mul(coverage).mul(breakup);result.assign(N.mix(result,crack.rgb.mul(tint).mul(.8).min(result.mul(.26)),opacity));height.assign(opacity.mul(-.004));
  });return N.vec4(result,height);})();
}
export function gravelAlbedo(texture,xz,dx,dy,period,layer){
  const rot=v=>N.vec2(v.x.mul(.9659258).sub(v.y.mul(.2588190)),v.x.mul(.2588190).add(v.y.mul(.9659258))),q=rot(xz).div(period).add(N.vec2(.273,.619));
  const seam=v=>{const f=v.fract(),e=f.min(N.vec2(1).sub(f));return e.x.min(e.y);},a=N.smoothstep(.018,.105,seam(q)),b=N.smoothstep(.018,.105,seam(q.add(1/3))),w=N.smoothstep(.29,.71,noise(xz.div(period.mul(1.35)).add(N.vec2(23,71)))),weights=[a.mul(oneMinus(w.mul(b))),b.mul(oneMinus(oneMinus(w).mul(a))),oneMinus(a).mul(oneMinus(b))];
  return N.Fn(()=>{const color=N.vec3(0).toVar();for(let i=0;i<3;i++){const o=v=>i===0?v:i===1?N.vec2(v.y.negate(),v.x):v.negate();N.If(weights[i].greaterThan(.001),()=>{color.addAssign(filteredAtlas(texture,o(q.add(i/3)),layer,o(rot(dx)).div(period),o(rot(dy)).div(period)).rgb.mul(weights[i]));});}return color.mul(N.mix(.96,1.04,noise(xz.div(7.7).add(N.vec2(37,5)))));})();
}
export function gravelColour(surface,photo,fade,layer){const y=luminance(photo.rgb),presence=photo.a.mul(255).sub(1).div(254).clamp(0,1),confidence=fade.mul(N.smoothstep(0,1/255,photo.a)).mul(oneMinus(N.smoothstep(.20,.65,presence))).mul(N.smoothstep(.065,.17,y)).mul(oneMinus(N.smoothstep(.76,.91,y))).mul(oneMinus(N.smoothstep(.025,.11,photo.b.sub(photo.r))));const pigment=photo.rgb.div(y.max(.065)).clamp(.67,1.38),brightness=y.max(.065).div(.46).pow(1.05).clamp(.66,1.55),tinted=surface.mul(N.mix(N.vec3(1),pigment.mul(brightness),confidence.mul(.85)));return N.mix(tinted,luminance(tinted).mul(N.vec3(1.12,1.04,.72)),.76).mul(N.select(layer.lessThan(17.5),N.float(1.18),N.select(layer.lessThan(18.5),N.float(1.45),N.select(layer.lessThan(19.5),N.float(2.80),N.float(2.30)))));}
