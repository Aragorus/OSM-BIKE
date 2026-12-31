import {materialLab} from './gpu-material-stages.js';
import {G,N,gpuEnabled} from './gpu-runtime.js';
import {LandTexture as L,repeatMetres,DECK_TUNNEL_FLAG} from './local-ground.js?v=ground-parallax-safe1';
import {Cover as C} from './earth-cover.js?v=naturalblend1';
import {vistaUniforms} from './vista-uniforms.js?v=imageryblend1';
import {groundPbrUniforms} from './ground-pbr-controls.js?v=normal-only1';
import {vegetationClimate} from './vegetation-zone.js';
import {alpineClimate} from './alpine-terrain.js?v=ground-parallax-safe1';
import {nativeVistaColour,nativeWoodland,nativeTerrainLight} from './gpu-horizon-material.js';
import {filteredAtlas,detailAtlas,noise,karstSample,reliefPalette,satelliteLinear,asphaltFinish,gravelAlbedo,gravelColour,wave} from './gpu-terrain-sampling.js';
import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';
const liveUniform=(ref,type)=>N.uniform(ref.value,type).onRenderUpdate(()=>ref.value);
export function createGpuTerrain({base,textures,roads,cover,lanes,mapped,roadMaterials,grid,enabled,photoStart,photoUniform,photoEnabled,detailVisibility,groundRelief,pbrEnabled,east=grid?.east??0,north=grid?.north??0}){
  if(!gpuEnabled)return null;
  // The original terrain deliberately removes dielectric specular from the
  // lighting pass. Only the shoreline gets a restrained separate sheen.
  const mat=new G.MeshPhysicalNodeMaterial({roughness:1,metalness:0,specularIntensity:0,side:G.DoubleSide});
  mat.name='WOW terrain / land + roads';mat.userData.gpuTerrain=true;
  if(!materialLab.has(4)||new URLSearchParams(location.search).has('simpleTerrain')){mat.colorNode=N.vec4(N.attribute('color','vec3'),1);return mat;}
  // Keep bindings independent, but do not bake geographic constants into
  // WGSL. Identical shader source can still reuse the compiled GPU program.
  const tileOrigin=N.uniform(new G.Vector2(east*.9144,north*.9144));
  const u=N.attribute('terrainUV','vec2'),xz=tileOrigin.sub(u.mul(487.68));
  const dist=N.length(N.positionWorld.xz.sub(N.cameraPosition.xz)).mul(.9144),height=N.positionWorld.y.mul(.9144);
  const local=textures.local,live=liveUniform(enabled,'bool'),view=vistaUniforms(textures);
  const grass=local&&['mediterranean','dry'].includes(vegetationClimate(grid?.latitude,grid?.longitude,textures.island))?L.dry:L.grass;
  const classSize=mapped?.image.width??0,border=classSize===258?1:0;
  if(!materialLab.has(5)){mat.colorNode=N.vec4(N.texture(textures.terrain,xz.div(2.54)).depth(N.int(grass)).rgb,1);return mat;}
  const classes=Array(32).fill(local?grass:0);
  const rules=local?[[C.wood,L.forest],[C.farm,L.plowed],[C.vineyard,L.plowed],[C.orchard,L.forestDirt],[C.meadow,L.meadow],[C.grassPitch,L.lawn],[C.scrub,L.dry],[C.heath,L.dry],[C.quarry,L.limestone],[C.gravel,L.gravel],[C.sand,L.sand],[C.dune,L.sand],[C.ocean,L.sand],[C.water,L.sand],[C.pool,L.sand],[C.mud,L.mud],[C.peat,L.mud],[C.wetland,L.forest],[C.reedbed,L.forest],[C.swamp,L.forestDirt],[C.saltmarsh,L.mud],[C.urban,L.dirt],[C.soil,L.dirt],[C.paving,L.slabs],[C.asphalt,L.asphalt],[C.snow,L.snow],[C.ice,L.snow]]:[[C.wood,2],[C.rock,5],[C.sand,6],[C.farm,7]];
  for(const [code,id] of rules)classes[code]=id;
  const lookup=N.uniformArray(classes,'float'),periods=N.uniformArray(repeatMetres,'float');
  const classOf=raw=>raw.mul(255).round().mod(32);
  const layerOf=raw=>lookup.element(N.int(classOf(raw)));
  const atlas=(coords,id,scale=period(id))=>filteredAtlas(textures.terrain,coords,id,dx.div(scale),dy.div(scale));
  const period=id=>periods.element(N.int(id.clamp(0,32)));
  const uvFor=id=>xz.div(period(id));
  // Interpolate the *materials*, not categorical class IDs. Coordinates are
  // world anchored and the 1-pixel halo is included at every shared tile edge.
  const cell=u.mul(classSize-2*border).add(border-.5),f=cell.fract(),ij=cell.floor();
  const mapAt=(i,j)=>N.texture(mapped,ij.add(N.vec2(i+.5,j+.5)).clamp(N.vec2(.5),N.vec2(classSize-.5)).div(N.vec2(classSize,mapped.image.height)));
  const m00=mapped?mapAt(0,0):N.vec4(C.grass/255,0,0,0),m10=mapped?mapAt(1,0):m00,m01=mapped?mapAt(0,1):m00,m11=mapped?mapAt(1,1):m00;
  const blend4=(a,b,c,d)=>N.mix(N.mix(a,b,f.x),N.mix(c,d,f.x),f.y);
  const anyKind=(kind,kinds)=>kinds.map(k=>kind.equal(k)).reduce((a,b)=>a.or(b));
  const naturalKind=k=>anyKind(k,[0,C.rock,C.grass,C.wood,C.scrub,C.heath,C.meadow,C.soil]);
  const coastKind=k=>anyKind(k,[C.sand,C.dune,C.ocean]);
  const nearest=mapped?N.texture(mapped,u.mul(classSize-2*border).add(border).clamp(N.vec2(.5),N.vec2(classSize-.5)).div(N.vec2(classSize,mapped.image.height))):m00;
  const kind=classOf(nearest.r),landId=layerOf(nearest.r);
  const samples=[m00,m10,m01,m11],weighted=fn=>blend4(...samples.map(fn));
  const naturalWeight=weighted(s=>naturalKind(classOf(s.r)).toFloat());
  const normal=N.normalWorldGeometry.normalize(),slope=N.float(1).sub(normal.y.abs()),p=N.vec3(xz.x,height,xz.y),gx=p.dFdx().toVar(),gy=p.dFdy().toVar(),dx=gx.xz,dy=gy.xz;
  const broken=noise(xz.div(14).add(height.mul(.023)),true),ridgeCliff=N.smoothstep(.055,.43,slope.add(broken.mul(.045))),high=N.smoothstep(1780,2490,height);
  const alpine=alpineClimate(grid?.latitude??textures.snowLatitude)?N.smoothstep(1650,2250,height):N.float(0);
  const selectedGrass=N.select(alpine.greaterThanEqual(.5),N.float(L.alpine),N.float(grass));
  const uv=u.mul(192),ux=dx.div(-2.54),uy=dy.div(-2.54);
  const groundSample=(coord,layer,x=coord.dFdx(),y=coord.dFdy())=>filteredAtlas(textures.terrain,coord,N.float(layer),x,y).rgb;
  const rotated=v=>N.vec2(v.y,v.x.negate()).mul(.5);
  const grassBase=groundSample(uv,local?grass:0,ux,uy),lightBase=groundSample(rotated(uv),local&&grass!==0?grass:1,rotated(ux),rotated(uy));
  const g=local?N.mix(grassBase,groundSample(uv,L.alpine,ux,uy),alpine):grassBase,l=local?N.mix(lightBase,groundSample(rotated(uv),L.alpine,rotated(ux),rotated(uy)),alpine):lightBase;
  const zones=cover&&cover.image.width!==66?N.texture(cover,u).rgb:N.vec3(0),hasZones=!!cover&&cover.image.width!==66;
  const forest0=groundSample(uv,2,ux,uy),forest=local?N.mix(forest0,groundSample(uv.mul(.8),11,ux.mul(.8),uy.mul(.8)),N.step(.25,zones.r).mul(.3)):forest0;
  const dirt=groundSample(uv,3,ux,uy),axis0=normal.abs().pow(4),axis=N.mix(N.vec3(0,1,0),axis0.div(N.dot(axis0,N.vec3(1)).max(.000001)),N.smoothstep(.035,.18,slope).mul(N.float(1).sub(N.smoothstep(230,620,dist))));
  const soil=N.Fn(()=>{const c=dirt.mul(axis.y).toVar();N.If(axis.x.greaterThan(.001),()=>{c.addAssign(groundSample(p.zy.div(2.54),3,gx.zy.div(2.54),gy.zy.div(2.54)).mul(axis.x));});N.If(axis.z.greaterThan(.001),()=>{c.addAssign(groundSample(p.xy.div(2.54),3,gx.xy.div(2.54),gy.xy.div(2.54)).mul(axis.z));});return c;})();
  const patches=uv.x.mul(.19634954).sin().mul(.24).add(uv.y.mul(.13089969).cos().mul(.23)).add(.5),pasture=N.mix(g,l,patches.mul(.23).add(.18)),under=N.mix(soil,N.mix(pasture,forest,zones.r),axis.y),detail=N.dot(under,N.vec3(.26,.65,.09)),tone=detail.mul(.9).add(broken.mul(.24)).add(.85).clamp(.58,1.4);
  const rockId=N.float(local&&grass===L.dry?L.sandstone:L.limestone),cliffId=N.select(rockId.equal(4).and(high.greaterThan(.65)),N.float(5),rockId),crag=karstSample(textures.terrain,p,normal,cliffId,dist,gx,gy,local);
  const mappedRock0=weighted(s=>naturalKind(classOf(s.r)).toFloat().mul(grid?.rockFeather?s.g:classOf(s.r).equal(C.rock).toFloat())).div(naturalWeight.max(.0001));
  const mappedRock=grid?.rockFeather?mappedRock0.add(mappedRock0.mul(N.float(1).sub(mappedRock0)).mul(1.1).mul(broken.mul(.7).add(noise(xz.div(5),true).mul(.3)))).clamp(0,1):mappedRock0;
  const relief=reliefPalette(height,slope,textures.island),forestRelief=nativeWoodland(textures,p,normal,dist),originalRelief=N.mix(N.mix(relief,crag.rgb,ridgeCliff),forestRelief.rgb,forestRelief.a),distant=N.smoothstep(430,1700,dist).mul(.96);
  const tint=N.attribute('color','vec3'),meadow=N.mix(tint.mul(detail.mul(3).add(.42)),under.mul(N.vec3(.83,.88,1.3)),.52),outcrop=zones.g.max(N.smoothstep(.045,.43,slope.add(high.mul(.18)).add(patches.sub(.5).mul(.07))));
  let inferred=N.mix(N.mix(meadow,meadow.mul(N.vec3(.55,.78,.62)),zones.r),crag.rgb,outcrop);
  if(textures.island){const shade=(hasZones?zones.g:N.float(.52)).mul(1.06).add(.46).clamp(.53,1.28),canopy=N.mix(N.vec3(.021,.046,.017),N.vec3(.093,.154,.034),broken.mul(.87).add(detail).add(.57).clamp(0,1)),v=N.smoothstep(.18,.84,zones.r.add(broken.mul(.23))).mul(N.float(1).sub(N.smoothstep(.31,.6,slope)));inferred=N.mix(tint.mul(detail.mul(2.7).add(.46)),canopy,v).mul(shade);}
  inferred=N.mix(inferred,crag.rgb,ridgeCliff);
  const woodland=N.mix(inferred,relief,distant),coastal=weighted(s=>coastKind(classOf(s.r)).toFloat()),moisture=weighted(s=>coastKind(classOf(s.r)).toFloat().mul(s.g)),wet=local?N.smoothstep(.025,.7,moisture).mul(coastal):N.float(0);
  const bed=weighted(s=>anyKind(classOf(s.r),[C.ocean,C.water,C.pool]).toFloat());
  let photo=N.vec4(0),photoStrength=N.float(0);
  if(materialLab.has(6)&&cover?.image.width===66){const photoNode=N.texture(cover,u.mul(64).add(1).div(66));photo=photoNode;photoStrength=liveUniform(view.uLowPhotoBlend).mul(N.smoothstep(0,2,liveUniform(assetFadeClock).sub(liveUniform(photoStart??{value:-10}))));}
  const valid=photoStrength.mul(N.smoothstep(0,1/255,photo.a)),presence=photo.a.mul(255).sub(1).div(254).clamp(0,1),photoVegetation=N.smoothstep(.24,.65,presence).mul(N.smoothstep(0,1/255,photo.a)),chunk=liveUniform(detailVisibility??{value:1}),microFade=N.float(1).sub(N.smoothstep(20,75,dist)).mul(chunk);
  const turfPatch=xz.x.mul(.073).add(xz.y.mul(.049)).sin().mul(.26).add(xz.y.mul(.117).sub(xz.x.mul(.041)).cos().mul(.24)).add(.5),alpineScree=alpine.mul(N.smoothstep(.57,.84,turfPatch.add(slope.mul(.36)).add(broken.mul(.17)).add(N.smoothstep(2450,3050,height).mul(.2)))).mul(N.smoothstep(.05,.4,slope).mul(.4).add(.32));
  const naturalClass=k=>anyKind(k,[0,C.grass,C.meadow,C.heath,C.wood,C.scrub,C.rock]);
  // Process each categorical corner independently, but in one shader loop.
  // This retains original class colours and the soft mapped rock overlay.
  const kinds=N.vec4(...samples.map(s=>classOf(s.r))),weights=N.vec4(N.float(1).sub(f.x).mul(N.float(1).sub(f.y)),f.x.mul(N.float(1).sub(f.y)),N.float(1).sub(f.x).mul(f.y),f.x.mul(f.y));
  const material=N.Fn(()=>{const sum=N.vec3(0).toVar(),rockSum=N.float(0).toVar(),micro=N.float(0).toVar(),turf=N.float(0).toVar();
    const w=weights.toVar(),ks=kinds.toVar();
    // Like WebGL, merge duplicate classes before evaluating their textures.
    N.Loop(4,({i})=>{const weight=w.element(i).toVar(),raw=ks.element(i),k=N.select(raw.equal(C.rock),N.float(0),raw);N.If(weight.greaterThan(.00001),()=>{
      N.Loop({name:'j',start:i.add(1),end:4,type:'int',condition:'<'},({j})=>{N.If(ks.element(j).equal(raw),()=>{weight.addAssign(w.element(j));w.element(j).assign(0);});});
      const color=woodland.toVar(),exposed=N.float(0).toVar(),layer=N.float(-1).toVar(),period=N.float(2.54).toVar(),microStrength=N.float(1).toVar();
      const sand=anyKind(k,[C.sand,C.dune,C.ocean,C.water,C.pool]),grassKind=anyKind(k,[C.grass,C.meadow,C.heath]),treeKind=anyKind(k,[C.wood,C.scrub]);
      N.If(sand,()=>{const dry=N.select(k.equal(C.dune),N.vec3(.66,.48,.235),N.vec3(.69,.555,.34)),grain=groundSample(xz.div(3.6),6,dx.div(3.6),dy.div(3.6));const isBed=anyKind(k,[C.ocean,C.water,C.pool]);const moistureAmount=N.select(isBed,N.float(1),N.smoothstep(.025,.70,moisture));color.assign(N.mix(dry,grain,.78).mul(broken.mul(.09).add(.98)));if(local)color.assign(N.mix(color,groundSample(xz.div(3.6),35,dx.div(3.6),dy.div(3.6)).mul(broken.mul(.09).add(.98)),moistureAmount));color.mulAssign(N.float(1).sub(N.smoothstep(.2,2.4,height.negate()).mul(.19).mul(moistureAmount)));layer.assign(6);period.assign(3.6);microStrength.assign(N.float(.48).mul(N.float(1).sub(moistureAmount)));})
      .ElseIf(anyKind(k,[C.gravel,C.quarry]),()=>{color.assign(N.mix(crag.rgb,soil,N.select(k.equal(C.quarry),N.float(.45),N.float(.22))).mul(1.22));N.If(k.equal(C.gravel),()=>{color.assign(N.mix(color,gravelColour(gravelAlbedo(textures.terrain,xz,dx,dy,N.float(repeatMetres[L.gravel]),N.float(L.gravel)),photo,photoStrength,N.float(L.gravel)),.72));layer.assign(L.gravel);period.assign(repeatMetres[L.gravel]);microStrength.assign(.85);});})
      .ElseIf(anyKind(k,[C.ice,C.snow,C.salt]),()=>{color.assign(N.select(k.equal(C.ice),N.vec3(.52,.72,.81),N.select(k.equal(C.snow),groundSample(xz.div(4),13,dx.div(4),dy.div(4)),N.vec3(.77,.71,.58))));})
      .ElseIf(anyKind(k,[C.farm,C.orchard,C.vineyard]),()=>{const crop=groundSample(xz.div(5),7,dx.div(5),dy.div(5)),rows=wave(xz,1.86,.52).cos().mul(.5).add(.5),leaf=N.mix(N.vec3(.124,.183,.042),N.vec3(.28,.225,.063),broken.add(.5)),cropType=nearest.g.mul(255),far=N.select(cropType.greaterThan(2.5).and(cropType.lessThan(3.5)),groundSample(xz.div(5),15,dx.div(5),dy.div(5)),N.select(cropType.greaterThan(1.5).and(cropType.lessThan(2.5)),groundSample(xz.div(5),14,dx.div(5),dy.div(5)),N.mix(crop,N.vec3(.11,.18,.042),rows.mul(.18).add(.58))));color.assign(N.mix(crop,N.select(k.equal(C.farm),far,N.mix(crop,leaf,.48)),N.smoothstep(150,300,dist)).mul(tone));layer.assign(7);period.assign(5);microStrength.assign(.7);})
      .ElseIf(k.equal(C.soil),()=>{color.assign(soil.mul(tone));layer.assign(3);microStrength.assign(.65);})
      .ElseIf(k.equal(C.paving),()=>{color.assign(groundSample(xz.div(1.5),28,dx.div(1.5),dy.div(1.5)));})
      .ElseIf(k.equal(C.asphalt),()=>{color.assign(groundSample(u.mul(244),16,dx.mul(-244/487.68),dy.mul(-244/487.68)).mul(1.4));})
      .ElseIf(k.equal(C.urban),()=>{color.assign(N.mix(N.vec3(.249,.219,.176).mul(tone),inferred,.22));})
      .ElseIf(k.equal(C.grassPitch),()=>{color.assign(groundSample(xz.div(3),10,dx.div(3),dy.div(3)));layer.assign(10);period.assign(1.5);})
      .ElseIf(grassKind,()=>{const soilMix=N.select(k.equal(C.heath),N.float(.48),N.select(k.equal(C.meadow),N.float(.18),N.float(.04)));color.assign(N.mix(N.mix(soil,pasture,axis.y).mul(N.vec3(.91,1,1.15)),soil,soilMix).mul(tone));layer.assign(selectedGrass);period.assign(1.55);microStrength.assign(N.select(k.equal(C.heath),N.float(.8),N.float(1)));})
      .ElseIf(treeKind,()=>{if(!hasZones)color.assign(N.mix(N.mix(forest,groundSample(xz.div(3),11,dx.div(3),dy.div(3)),N.select(k.equal(C.wood),N.float(.42),N.float(0))).mul(N.vec3(.82,1,1.20)).add(N.vec3(.012,.036,.012)),inferred,N.select(k.equal(C.scrub),N.float(.54),N.float(.19))).mul(tone));layer.assign(2);period.assign(1.8);microStrength.assign(.83);})
      .ElseIf(k.equal(0),()=>{layer.assign(selectedGrass);period.assign(1.55);microStrength.assign(N.mix(.55,1,photoVegetation));});
      N.If(naturalClass(k),()=>{const tissue=N.select(anyKind(k,[C.wood,C.scrub,C.heath]),N.float(1),N.select(k.equal(0),N.smoothstep(.28,.65,presence).mul(N.smoothstep(0,1/255,photo.a)),N.float(0))),planted=tissue.mul(N.float(1).sub(N.smoothstep(.42,.60,slope))),vegetated=N.mix(reliefPalette(height,slope.min(.08),textures.island),N.select(k.equal(C.wood),forest,pasture),.38),shared=N.mix(originalRelief,vegetated,planted).toVar();color.assign(N.mix(color,vegetated,planted.mul(.84)));if(textures.island){const green=N.select(k.equal(C.wood),N.float(.67),N.select(k.equal(C.scrub),N.float(.39),N.select(k.equal(C.grass).or(k.equal(C.meadow)),N.float(.48),N.float(.23))));shared.assign(N.mix(shared,reliefPalette(height,slope,false),green));}const textured=N.mix(shared.mul(detail.mul(2.6).add(.65).clamp(.66,1.42)),color,.19);color.assign(N.mix(shared,N.mix(color,textured,N.float(1).sub(N.smoothstep(2150,2580,height))),chunk));});
      N.If(k.equal(C.quarry),()=>{exposed.assign(.82);}).ElseIf(k.equal(0).or(k.equal(C.soil)),()=>{exposed.assign(N.smoothstep(.055,.38,slope.add(broken.mul(.045))).mul(N.float(1).sub(photoVegetation.mul(.84))));}).ElseIf(k.equal(C.grass).or(k.equal(C.meadow)),()=>{exposed.assign(N.smoothstep(.18,.56,slope.add(broken.mul(.045))).mul(N.float(1).sub(photoVegetation.mul(.76))));}).ElseIf(treeKind.or(k.equal(C.heath)),()=>{exposed.assign(N.smoothstep(.35,.68,slope.add(broken.mul(.035))));});
      N.If(naturalKind(k),()=>{exposed.assign(exposed.max(mappedRock));});N.If(anyKind(k,[0,C.grass,C.meadow,C.heath,C.soil,C.scrub]),()=>{exposed.assign(exposed.max(alpineScree.mul(N.select(k.equal(C.scrub),N.float(.42),N.float(1)))));turf.addAssign(weight.mul(N.float(1).sub(exposed)).mul(alpine));});
      color.assign(N.mix(color,crag.rgb,exposed.mul(chunk.mul(.38).add(.52))));rockSum.addAssign(weight.mul(exposed));
      if(local)N.If(microFade.greaterThan(.001).and(layer.greaterThanEqual(0)).and(exposed.lessThan(.999)),()=>{micro.addAssign(weight.mul(N.float(1).sub(exposed)).mul(microStrength).mul(detailAtlas(textures.terrain,xz.div(period),layer,dx.div(period),dy.div(period))));});
      sum.addAssign(color.mul(weight));
    });});
    const colored=N.mix(sum,satelliteLinear(photo.rgb),valid.mul(N.float(1).sub(bed))).mul(N.mix(1,crag.detail,rockSum.mul(chunk).mul(valid).mul(N.float(1).sub(N.smoothstep(240,500,dist))).mul(.85))).mul(micro.mul(microFade).add(1)).mul(N.mix(N.vec3(1),N.vec3(1.24,1.10,.74),turf));
    return N.vec4(colored,rockSum);
  })();
  const rangeDist=xz.sub(liveUniform(view.uRangeCentre)).length(),range=liveUniform(view.uRenderMetres),reliefBlend=N.smoothstep(range.mul(.70),range,rangeDist);
  let ground=N.mix(material.rgb,originalRelief,reliefBlend);
  if(materialLab.has(6))ground=nativeVistaColour(ground,xz,rangeDist,view);
  if(materialLab.has(6)&&cover?.image.width===66&&local)ground=N.mix(ground,groundSample(xz.div(3.6),35,dx.div(3.6),dy.div(3.6)).mul(broken.mul(.09).add(.98)),wet.mul(N.float(1).sub(reliefBlend)));
  if(!materialLab.has(7)){mat.colorNode=N.Fn(()=>{gx.toStack();gy.toStack();return N.vec4(nativeTerrainLight(ground,dist),1);})();return mat;}
  const roadUV=u.sub(.5).mul(512/roads.image.width).add(.5),road=N.texture(roads,roadUV);
  let materialCode=roadMaterials?N.texture(roadMaterials,roadUV).r.mul(255).round():N.float(17),slabWeight=N.float(0),slabId=N.float(L.slabs);
  if(roadMaterials){
    const nearestCode=materialCode;
    const side=roads.image.width,t=roadUV.mul(side).sub(.5),cell=t.floor(),f=t.fract(),weights=[N.float(1).sub(f.x).mul(N.float(1).sub(f.y)),f.x.mul(N.float(1).sub(f.y)),N.float(1).sub(f.x).mul(f.y),f.x.mul(f.y)];
    const codes=[[0,0],[1,0],[0,1],[1,1]].map(([i,j])=>N.texture(roadMaterials,cell.add(N.vec2(i+.5,j+.5)).clamp(.5,side-.5).div(side)).r.mul(255).round());
    const slab=c=>c.mod(40).equal(L.slabs+1).or(c.mod(40).equal(L.concreteRoad+1));
    // Material ID, slab blend and slab ID are consumed throughout the fragment
    // shader (including specular/PBR). Materialize this four-corner lookup once.
    // A bare inline TSL Fn is expanded at each use, producing ~20k WGSL lines.
    const info=N.Fn(()=>{const total=N.float(0).toVar(),amount=N.float(0).toVar(),best=N.float(0).toVar(),bestCode=N.float(0).toVar(),bestSlab=N.float(0).toVar(),sid=N.float(L.slabs).toVar();
      codes.forEach((c,i)=>{const w=weights[i];N.If(c.greaterThan(0),()=>{total.addAssign(w);N.If(slab(c),()=>{amount.addAssign(w);N.If(w.greaterThan(bestSlab),()=>{bestSlab.assign(w);sid.assign(c.mod(40).sub(1));});}).Else(()=>{N.If(w.greaterThan(best),()=>{best.assign(w);bestCode.assign(c);});});});});
      const ratio=amount.div(total.max(.0001)),code=N.select(best.greaterThan(0).and(amount.greaterThan(0).or(nearestCode.equal(0))),bestCode,N.select(nearestCode.equal(0).and(amount.greaterThan(0)),sid.add(1),nearestCode));
      return N.vec3(code,N.smoothstep(.22,.88,ratio),sid);
    })().toVar();materialCode=info.x;slabWeight=info.y;slabId=info.z;
  }
  const code=materialCode.mod(40).sub(1).toVar(),wear=materialCode.div(40).floor().toVar();
  const natural=code.equal(34),track=code.equal(33),asphalt=code.equal(L.asphalt).or(code.lessThan(0));
  const roadId=N.select(code.greaterThanEqual(0).and(code.lessThan(33)),code,N.float(L.asphalt)).toVar();
  const roadPeriod=period(roadId).toVar(),roadUv=xz.div(roadPeriod).toVar(),gravel=roadId.greaterThanEqual(17).and(roadId.lessThanEqual(20));
  const detailPhase=xz.x.mul(.071).add(xz.y.mul(.133)).sin().mul(.5).add(.5);
  let pavement=local?atlas(roadUv,roadId,roadPeriod).rgb:N.texture(textures.asphalt,xz.div(2)).rgb;
  if(local){
    const gravelColor=gravelColour(gravelAlbedo(textures.terrain,xz,dx,dy,roadPeriod,roadId),photo,photoStrength,roadId);
    pavement=N.select(gravel,gravelColor,pavement);
    const damaged=asphaltFinish(textures.terrain,pavement,xz,dx,dy,photo,photoStrength,wear,dist,alpine);
    pavement=N.select(asphalt,damaged.rgb,pavement);
  }
  let overlay=road.a;
  if(lanes){
    const stripe=N.texture(lanes,u.mul(512).add(1).div(514)),signed=stripe.r.mul(65280).add(stripe.g.mul(255)).div(4096).sub(8),d=signed.abs(),aa=N.fwidth(d).mul(.55).clamp(.006,.56),dash=N.smoothstep(14,17,stripe.b.mul(255).mod(32)),edge=d.sub(3.32).abs(),inner=d.add(N.float(1).sub(dash)),distance=N.min(edge,inner),paint=N.float(1).sub(N.smoothstep(N.float(.066).sub(aa),N.float(.075).add(aa),distance)).mul(N.min(1,N.float(.095).div(aa)));
    pavement=N.mix(pavement,N.vec3(.82,.80,.74),paint.mul(N.smoothstep(.97,1,stripe.a)).mul(natural.or(track).not().toFloat()));
    const width=stripe.b.mul(255).mul(.2).clamp(.2,6.2),metric=signed.mul(width).div(7.3);
    const offset=xz.x.mul(.59).add(xz.y.mul(.43)).sin().mul(.065);
    const half=N.min(.49,width.mul(.39)).mul(detailPhase.mul(.23).add(.77));
    const pathMask=N.float(1).sub(N.smoothstep(half.mul(.7),half.add(.10),metric.sub(offset).abs()));
    const two=N.float(1).sub(N.smoothstep(.34,.85,d.sub(1.86).abs()));
    const pathValid=N.smoothstep(.68,.80,stripe.a).mul(N.float(1).sub(N.smoothstep(.82,.88,stripe.a)));
    const trackValid=N.smoothstep(.83,.90,stripe.a).mul(N.float(1).sub(N.smoothstep(.92,.98,stripe.a)));
    overlay=road.a.mul(N.select(natural,pathMask.mul(pathValid),N.select(track,two.mul(trackValid),N.float(1))).max(slabWeight));
    const abrasion=local?atlas(xz.div(3),N.float(L.dirt),N.float(3)).rgb.mul(N.vec3(2.5,2.25,1.8)):ground.mul(.72);
    pavement=N.select(natural.or(track),N.mix(ground,abrasion,N.select(natural,N.float(.84),N.float(.60))),pavement);
  }
  if(local&&roadMaterials)pavement=N.mix(pavement,atlas(uvFor(slabId),slabId).rgb,slabWeight);
  const result=N.mix(ground,pavement,overlay.mul(N.float(1).sub(distant)).mul(N.float(1).sub(reliefBlend))).toVar();
  mat.colorNode=N.Fn(()=>{
    // Derivatives must be evaluated before categorical branches or portal discard.
    // Do not differentiate a UV containing a per-pixel material repeat period.
    gx.toStack();gy.toStack();
    if(mapped?.format===G.RGBAFormat&&!new URLSearchParams(location.search).has("noPortalDiscard")){const roof=nearest.b.mul(65280).add(nearest.a.mul(255)).mul(.25).sub(2048);N.If(nearest.b.greaterThan(0).and(height.lessThan(roof)),()=>{N.Discard();});}
    return N.vec4(N.select(live,nativeTerrainLight(result,dist),N.attribute('color','vec3')),1);
  })();
  if(materialLab.has(8)&&local&&textures.pbr&&!new URLSearchParams(location.search).has("noPbr")){
    const controls=groundPbrUniforms(textures),range=liveUniform(controls.uPbrRange),strength=liveUniform(controls.uPbrNormalStrength),grassStrength=liveUniform(controls.uPbrGrassStrength);
    // Keep the normal-map sampling budget at three lookups instead of
    // multiplying it by the number of land-cover neighbours.
    const packedSample=(id)=>N.texture(textures.pbr,uvFor(id)).depth(N.int(id)).grad(dx.div(period(id)),dy.div(period(id)));
    const packedLand=packedSample(landId),packedRoad=N.mix(packedSample(roadId),packedSample(slabId),slabWeight);
    const p=N.mix(packedLand,packedRoad,overlay);
    const grassy=landId.lessThan(3).or(landId.greaterThanEqual(8).and(landId.lessThanEqual(11)));
    const fade=N.float(1).sub(N.smoothstep(range.mul(.3),range,dist)).mul(liveUniform(controls.uPbrLiveEnabled)).mul(live.toFloat()).mul(liveUniform(groundRelief??{value:1})).mul(liveUniform(pbrEnabled??{value:1})).mul(chunk).mul(N.float(1).sub(reliefBlend));
    const k=strength.mul(N.select(grassy,grassStrength,N.float(1))).mul(fade).mul(N.float(1).sub(wet.mul(.95)));
    const delta=p.xy.mul(255).sub(128).div(127).div(p.z.mul(2).sub(1).max(.45)),offset=delta.mul(N.float(.55).div(N.length(delta).max(.0001)).min(1)).mul(k);
    const world=N.normalWorldGeometry,perturb=N.vec3(offset.x,0,offset.y);
    mat.normalNode=N.transformNormalToView(world.add(perturb.sub(world.mul(N.dot(perturb,world)))).normalize());
    mat.roughnessNode=N.mix(N.float(1),p.a.mul(liveUniform(controls.uPbrRoughness)).clamp(.15,1),fade).mix(N.float(.23),wet.mul(N.float(1).sub(overlay)));
  }
  mat.specularIntensityNode=N.smoothstep(.45,.92,wet).mul(N.float(1).sub(overlay)).mul(N.float(1).sub(N.smoothstep(.1,.85,height.negate().max(0)))).mul(N.float(1).sub(N.smoothstep(80,160,dist))).mul(.18);
  mat.userData.gpuTerrain=true;return mat;
}

// The continuous bridge/tunnel deck uses its existing per-segment packed
// surface and condition, the same native texture family as terrain roads.
export function createGpuDeck(textures,side){
  const mat=new G.MeshStandardNodeMaterial({side,roughness:.92,metalness:0});mat.name='WOW bridge / tunnel deck';mat.userData.gpuDeck=true;
  if(!materialLab.has(7)){mat.color.setHex(0x606060);return mat;}
  const packed=N.attribute('asphaltWear','float').round().mod(DECK_TUNNEL_FLAG),code=packed.mod(40).sub(1),wear=packed.div(40).floor(),id=N.select(code.greaterThanEqual(0).and(code.lessThan(33)),code,N.float(L.asphalt));
  const period=N.uniformArray(repeatMetres,'float').element(N.int(id));
  const xz=N.attribute('position','vec3').xz,uv=xz.div(period),atlas=(u,i)=>N.texture(textures.terrain,u).depth(N.int(i));
  const gravel=id.greaterThanEqual(17).and(id.lessThanEqual(20)),variation=xz.x.mul(.071).add(xz.y.mul(.133)).sin().mul(.5).add(.5),base=atlas(uv,id).rgb;
  const pebbles=N.mix(base,atlas(N.vec2(uv.y.negate(),uv.x).add(N.vec2(.37,.63)),id).rgb,N.smoothstep(.16,.84,variation));
  const grit=N.mix(pebbles,N.dot(pebbles,N.vec3(.30,.55,.15)).mul(N.vec3(1.12,1.04,.72)),.76).mul(N.select(id.equal(19),N.float(2.8),N.float(1.45)));
  const severity=N.select(wear.equal(3),N.float(0),N.select(wear.equal(2),N.float(.72),N.select(wear.equal(1),N.float(.40),N.float(.09))));
  const crack=atlas(xz.div(8.7),N.float(33)).a.mul(severity).mul(N.smoothstep(.35,.8,variation));
  const asphalt=base.mul(1.5).mul(N.float(1).sub(crack.mul(.60)));
  mat.colorNode=N.vec4(N.select(id.equal(L.asphalt),asphalt,N.select(gravel,grit,base)),1);
  if(materialLab.has(8)&&textures.pbr){const p=N.texture(textures.pbr,uv).depth(N.int(id)),controls=groundPbrUniforms(textures),range=liveUniform(controls.uPbrRange),dist=N.length(N.positionWorld.xz.sub(N.cameraPosition.xz)).mul(.9144),fade=N.float(1).sub(N.smoothstep(range.mul(.3),range,dist)).mul(liveUniform(controls.uPbrLiveEnabled));const delta=p.xy.mul(2).sub(1).mul(fade).mul(liveUniform(controls.uPbrNormalStrength)),world=N.normalWorldGeometry,perturb=N.vec3(delta.x,0,delta.y);mat.normalNode=N.transformNormalToView(world.add(perturb.sub(world.mul(N.dot(perturb,world)))).normalize());mat.roughnessNode=N.mix(.96,p.a.mul(liveUniform(controls.uPbrRoughness)).clamp(.15,1),fade);}
  return mat;
}

