import {alpineTurf,alpineTurfPatch} from './alpine-terrain.js?v=ground-parallax-safe1';
import {roadsideClearance} from './roadside-clearance.js?v=facade-paving1';
import {standTagsAt} from './forest-stands.js?v=building-gen1';
import {vegetationKind,plantMeta,metres} from './osm-detail.js?v=building-gen1';
import {vegetationClimate} from './vegetation-zone.js';
import {treeClimate} from './tree-habitat.js?v=regional-landscape1';
import {Cover} from './earth-cover.js?v=ground-parallax-safe1';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {alpineSnowGLSL} from './dolomites-snow.js?v=snow1';

// World-anchored rock material shared by the DEM, protruding rocks and horizon.
// Sample the real rock texture on all three axes. Explicit gradients keep
// the two scales mip-filtered on steep faces and eliminate stretched UVs.
// Existing atlas cells are used; no normal-map or additional texture sampler.
export const karstGLSL=`
const vec3 rockLuma=vec3(.30,.55,.15);
const float ROCK_FACE_REPEAT=32.;
const float ROCK_DETAIL_REPEAT=9.;
// A broad rock/soil transition shared by the detailed terrain and backdrop.
// World-space noise makes the boundary less uniform without changing the DEM.
float mountainRockBlend(float slope,float noise){
  return smoothstep(.055,.43,slope+.045*noise);
}
// Bedding in the source images runs across U. The top projection has no
// world-height axis, so on sloping terrain it can turn that bedding into
// vertical streaks. Fade to the side projections early, where V is always
// true elevation, regardless of which compass direction the slope faces.
vec3 rockProjectionWeights(vec3 n){
 vec3 a=abs(normalize(n));
 vec2 side=a.xz*a.xz;side*=side;
 float sum=side.x+side.y;
 float useSide=smoothstep(.025,.18,1.-a.y);
 return mix(vec3(0.,1.,0.),vec3(side.x,0.,side.y)/max(1e-8,sum),useSide);
}
// All layers share a nearest magnification filter for the retro road and
// ground artwork. Force a small mip footprint on rock alone so its baked
// pixel grain never turns into blocky noise when enlarged.
vec3 rockFiltered(highp sampler2DArray rockMap,vec2 uv,vec2 dx,vec2 dy,float layer,float minTexels){
 float footprint=max(length(dx),length(dy));
 float filterScale=max(1.35,minTexels/(float(textureSize(rockMap,0).x)*max(1e-6,footprint)));
 return textureGrad(rockMap,vec3(uv,layer),dx*filterScale,dy*filterScale).rgb;
}
vec3 rockAxis(highp sampler2DArray rockMap,vec2 p,vec2 dx,vec2 dy,float layer,float closeDetail,out float micro){
 // Metre-scale faces and bedding dominate. The shorter rotated repeat
 // provides a little extra definition only immediately beside the rider.
 vec3 broad=rockFiltered(rockMap,p/ROCK_FACE_REPEAT,dx/ROCK_FACE_REPEAT,dy/ROCK_FACE_REPEAT,layer,3.2);
 micro=dot(broad,rockLuma);
 if(closeDetail>.001){
   mat2 rot=mat2(.9848078,.1736482,-.1736482,.9848078);
   vec2 uv=rot*p/ROCK_DETAIL_REPEAT+vec2(.367,.193);
   vec3 grains=rockFiltered(rockMap,uv,rot*dx/ROCK_DETAIL_REPEAT,rot*dy/ROCK_DETAIL_REPEAT,layer,2.4);
   micro=mix(micro,dot(grains,rockLuma),.28*closeDetail);
   broad=mix(broad,grains,.18*closeDetail);
 }
 return broad;
}
vec3 karst(vec3 p,vec3 n,highp sampler2DArray rockMap,float tone,float layer,float distanceM,
           vec3 gx,vec3 gy,out float photoDetail,out float height){
 vec3 axis=rockProjectionWeights(n);
 float closeDetail=1.-smoothstep(8.,48.,distanceM);
 // Subtle world-anchored shifts of the strata, not distortion of the UVs.
 float field=alpineNoise(p.xz/38.+p.y*.009);
 float strata=alpineNoise(vec2(p.y*.15+p.x*.025+p.z*.014,p.x*.039-p.z*.029));
 vec3 base=vec3(0.);float fine=0.,h=0.;
 if(axis.x>.002){base+=axis.x*rockAxis(rockMap,p.zy,gx.zy,gy.zy,layer,closeDetail,h);fine+=axis.x*h;}
 if(axis.y>.002){base+=axis.y*rockAxis(rockMap,p.xz,gx.xz,gy.xz,layer,closeDetail,h);fine+=axis.y*h;}
 if(axis.z>.002){base+=axis.z*rockAxis(rockMap,p.xy,gx.xy,gy.xy,layer,closeDetail,h);fine+=axis.z*h;}
 // Linear-light averages of the supplied limestone, dark mountain rock
 // and sandstone images. Preserve source contrast without making the dark
 // texture almost black. Fallback atlas uses its own modest normalization.
 bool local=textureSize(rockMap,0).z>=33;
 float average=local?(layer>10.?.289:layer>4.5?.040:.439):.20;
 float grain=clamp(dot(base,rockLuma)/average,.27,2.1);
 float flakes=clamp(fine/average,.24,2.25);
 // The actual texture supplies the fissures; softly vary exposure, mineral
 // bands, and edge chips so identical tiles do not make uniform cliffs.
 float bedding=1.+.22*strata+.20*field;
 float facet=clamp(.24+.76*grain,.40,1.83)*bedding;
 vec3 mineral=local?(layer>10.?vec3(.36,.235,.127):layer>4.5?vec3(.143,.15,.157):vec3(.29,.265,.224)):vec3(.234,.217,.187);
 vec3 chroma=clamp(base/max(.004,dot(base,rockLuma)),vec3(.43),vec3(1.95));
 vec3 stone=mineral*mix(vec3(1.),chroma,.32)*facet;
 float lichen=smoothstep(.23,.48,field+.26*strata)*smoothstep(.24,.80,abs(n.y));
 stone=mix(stone,vec3(.10,.12,.064)*facet,lichen*.26);
 // The photograph controls broad colour, but small rock facets still retain
 // relative contrast even at 100% aerial blend. Mean factor is near one.
 photoDetail=clamp(pow(max(.12,mix(grain,flakes,.25*closeDetail)),1.22)*bedding,.48,1.75);
 // An approximate height signal derived from source luminance, in metres.
 // Fine relief is consumed only by the near terrain lighting pass.
 height=.052*(grain-1.)+.018*(flakes-grain)+.025*strata;
 return stone*mix(.83,1.20,smoothstep(.12,.78,tone));
}
vec3 karst(vec3 p,vec3 n,highp sampler2DArray rockMap,float tone){
 float detail,height;
 return karst(p,n,rockMap,tone,4.,900.,dFdx(p),dFdy(p),detail,height);
}
// Screen-space gradient of the sampled relief, transformed into the actual
// view-space slope. Clamp the normal displacement to avoid sparkling at
// grazing angles, map boundaries or subpixel rock detail.
vec3 rockSurfaceNormal(vec3 pos,vec3 n,vec2 dh,float strength){
 vec3 sx=dFdx(pos),sy=dFdy(pos);
 if(strength<=.001)return n;
 vec3 r1=cross(sy,n),r2=cross(n,sx);
 float det=dot(sx,r1);
 vec3 grad=(dh.x*r1+dh.y*r2)*sign(det)/max(1e-8,abs(det));
 float len=length(grad);
 grad*=min(1.,.34/max(.0001,len));
 return normalize(n-grad*strength);
}
`;

// Mapped buildings and roads take precedence over inferred cover. The same
// tile seed is used after a ride crosses a streaming boundary.
export function hillside(grid,land,segments,houses,trees,height,mediterranean=false,details=null){
 const east=grid.east*M,north=grid.north*M,rocks=[];
 const {limit}=treeClimate(grid,mediterranean);
 const bounds=houses.map(({p})=>{
  const x=p.map(q=>q[0]),z=p.map(q=>q[1]);
  return [Math.min(...x),Math.max(...x),Math.min(...z),Math.max(...z)];
 });
 const rockClearance=roadsideClearance(grid,segments??[],true);
 const ways=(segments??[]).filter(row=>!row.tunnel||!grid.clearTunnel).map(([a,b,c,d,w])=>[east-a*M,north-b*M,(a-c)*M,(b-d)*M,w*M/2]);
 function blocked(x,z,r,allowMeadow=false){
  if(grid.clearTunnel&&!grid.clearTunnel(x,z,r))return true;
  // The coarse cell may straddle a forest edge. Check the actual site,
  // including each satellite-inferred shrub offset from the seed point.
  if(grid.cover){
   const i=Math.floor((east-x)*256/487.68),j=Math.floor((north-z)*256/487.68);
   const code=grid.cover[j*256+i];
   if(code===Cover.farm||code===Cover.meadow&&!allowMeadow||code===Cover.orchard||code===Cover.vineyard)return true;
  }
  if(bounds.some(([l,u,b,t])=>x>l-r&&x<u+r&&z>b-r&&z<t+r))return true;
  return ways.some(([a,b,dx,dz,w])=>{
   const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
   return (a+t*dx-x)**2+(b+t*dz-z)**2<(w+r)**2;
  });
 }
 let seed=(Math.imul(Math.round(east),76343)^Math.imul(Math.round(north),92681))>>>0;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const res=land?.length>4096?Math.sqrt((land.length-4096)/2):0;
 // With no aerial layer, infer woodland from the local tree inventory.
 const stands=new Uint8Array(16*16);
 for(const [x,z,,,kind] of trees){
  if(kind!==0&&kind!==1)continue;
  const i=Math.floor((east-x)/30.48),j=Math.floor((north-z)/30.48);
  if(i>=0&&i<16&&j>=0&&j<16)stands[j*16+i]++;
 }
 const mask=(u,v)=>res?land[4096+2*(Math.floor(u*res)+Math.floor(v*res)*res)]/255:
  Math.min(.69,stands[Math.floor(v*16)*16+Math.floor(u*16)]*.064);
 for(let j=0;j<64;j++)for(let i=0;i<64;i++){
  const k=j*64+i,kind=land?.[k]??0;
  if(kind!==0&&kind!==3&&kind!==4&&kind!==5)continue;
  const u=(i+.08+.84*rand())/64,v=(j+.08+.84*rand())/64;
  const x=east-487.68*u,z=north-487.68*v;
  const y=height(x,z);
  if(y<2)continue;
  const dx=(height(x+3,z)-height(x-3,z))/6,dz=(height(x,z+3)-height(x,z-3))/6;
  const canopySample=grid.satellite?.forest[k]??-1;
  const slope=Math.hypot(dx,dz),green=canopySample>=0?canopySample:mask(u,v);
  const wood=kind===3,rock=kind===5,shrub=kind===4;
  const vegetation=wood||shrub||green>.52||((grid.canopyHeight?.[k]??-1)>=.6&&!rock);
  const exposed=rock||!vegetation||slope>2.16;
  if(exposed&&slope>.79&&rand()<(rock?.81:.47)*(1-.56*green)){
   const r=3+rand()*6.8;
   if(!blocked(x,z,r*1.75+4)&&rockClearance.clear(x,z,r*2.15+4))rocks.push([x,y,z,Math.atan2(dx,dz),r,Math.min(17,r*(.62+.38*slope+rand()*.63))]);
  }
  // Smaller outcrops on open ledges. Keep their sampling independent of the
  // tree seed so enabling retail models never rearranges a hillside.
  if(exposed&&details&&mediterranean&&slope>.34&&slope<1.6){
   const roll=Math.abs(Math.sin(x*12.98+z*78.23)*43758.54)%1;
   const coastal=y<110&&!wood;
   if(roll<(rock?.21:wood?.043:.085)*(1-.68*green)){
    const radius=(coastal?2.2:1.15)*(1+.63*Math.sin(x+z));
    if(!blocked(x,z,radius+4)&&rockClearance.clear(x,z,radius+4))details.push({x,y,z,radius,kind:coastal?'coast':wood?'forest':'stone'});
   }
  }
  // Small evergreen scrub occurs in groups even where the surrounding
  // grass has dried. Use a separate deterministic seed from trees and rocks.
  if(grid.cover&&!wood&&!shrub&&!rock&&slope<1.38&&y<limit+130&&(mediterranean||kind===4||green>.3)){
    const patch=.5+.24*Math.sin(x*.31+z*.16)+.26*Math.cos(z*.27-x*.09);
    const chance=(1-T.MathUtils.smoothstep(y,limit-120,limit+130))*(rock?.12:kind===4?.31:.21)*(.32+1.36*patch)*(mediterranean?1:.55);
    const roll=Math.abs(Math.sin(x*63.91+z*13.47)*34567.3)%1;
    if(roll<chance&&!blocked(x,z,2.4)){
      const radius=.49+.64*patch;
      trees.push([x,z,y,radius,2,true,rock]);
      const a=x+1.28*Math.cos(z),b=z+1.28*Math.sin(z);
      if(roll<chance*.55&&a<=east&&a>east-487.68&&b<=north&&b>north-487.68&&!blocked(a,b,1.8)){
        const level=height(a,b);
        if(Math.abs(level-y)<.82)trees.push([a,b,level,radius*.65,2,true,rock]);
      }
    }
  }
  if(grid.canopyHeight||shrub||rock||slope<.09&&!wood&&kind!==4||slope>2.6||y>limit+130)continue;
  const sheltered=1-T.MathUtils.smoothstep(slope,.63,1.52);
  const canopy=((wood?.56:.03)+green*(wood?.65:.96))*(mediterranean?1:.52)*(1-T.MathUtils.smoothstep(y,limit-220,limit+130));
  const pine=rand()<canopy*sheltered*(rock?.54:1)*(kind===4?.42:1);
  if(!pine&&(rand()>(((rock?.13:.04)+green*.72)*(1-T.MathUtils.smoothstep(y,limit-80,limit+130)))||slope>2.2))continue;
  const h=pine?8+rand()*5.5:1.25+rand()*3.05;
  if(blocked(x,z,pine?h*.5+1.6:h+.8))continue;
  // The supplemental woodland pass must respect the same species and
  // measured canopy heights as the base planting pass.
  const tags=wood&&pine?standTagsAt(grid.vegetationZones,x,z):undefined;
  const form=tags?vegetationKind(tags):undefined;
  if(form===4||form===5)continue;
  const mapped=tags&&(form!==undefined||plantMeta(tags).leafType||metres(tags.height)>0||tags.old_growth||tags.forest_type);
  trees.push([x,z,y,mapped?metres(tags.height)||h:h,form??(pine?(mediterranean?6:0):2),
    true,rock||slope>1.1,mapped?plantMeta(tags):undefined]);
 }
 // In high open mountain terrain, low embedded outcrops punctuate the
 // grass/scree mosaic. One existing instanced mesh, no additional model loads.
 // Keep the density bounded and use an independent spatial hash.
 if(details&&grid.cover&&alpineTurf(grid.latitude,3250)>.20&&(!grid.values||grid.values.some(h=>h*M>1780))){
  const alpineKinds=new Set([0,Cover.grass,Cover.meadow,Cover.heath,Cover.scrub,Cover.soil,Cover.rock,Cover.gravel]);
  const candidates=[];
  for(let j=0;j<64;j++)for(let i=0;i<64;i++){
    const hash=Math.abs(Math.sin((east-i*7.62)*13.41+(north-j*7.62)*73.15)*43758.54)%1;
    const u=(i+.18+.64*hash)/64,v=(j+.21+.58*((hash*19.7)%1))/64;
    const code=grid.cover[Math.floor(v*256)*256+Math.floor(u*256)];
    if(!alpineKinds.has(code))continue;
    const x=east-487.68*u,z=north-487.68*v,y=height(x,z);
    if(!Number.isFinite(y))continue;
    const alpine=alpineTurf(grid.latitude,y);
    if(alpine<.20)continue;
    const patch=alpineTurfPatch(x,z),roll=Math.abs(Math.sin(x*63.19+z*28.41)*32713.1)%1;
    if(roll>alpine*(.012+.085*patch*patch)*(code===Cover.rock||code===Cover.gravel?1.4:1))continue;
    const dx=(height(x+1.5,z)-height(x-1.5,z))/3,dz=(height(x,z+1.5)-height(x,z-1.5))/3;
    const slope=Math.hypot(dx,dz);
    if(slope>1.8)continue;
    const r=.30+1.1*hash*hash;
    // Allow a low rock in alpine meadow only; still respect fields,
    // buildings, both sides of adjacent roads, ramps, and tunnel bores.
    if(blocked(x,z,r*1.6+.5,true)||!rockClearance.clear(x,z,r*1.6+.5))continue;
    candidates.push([roll,[x,y,z,Math.atan2(dx,dz),r,r*(.58+.52*hash)]]);
  }
  candidates.sort((a,b)=>a[0]-b[0]);
  for(const [,rock] of candidates.slice(0,80))rocks.push(rock);
 }
 return rocks;
}

// Clusters of offset, jointed limestone blocks. Sink the bases into the
// hillside, keeping these decorative meshes separate from ride collisions.
export function crags(group,rocks,textures,grid=null){
 if(!rocks.length)return;
 const pos=[],tint=[];
 const ring=[[-.86,-.57],[-.26,-.77],[.43,-.68],[.93,-.33],[.92,.49],[.15,.88],[-.73,.63]];
 const levels=[[-1,1.14,0],[-.21,1,-.12],[.08,.94,-.09],[.12,.87,-.04],[.48,.78,.08],[.59,.48,.12]];
 const vertex=(k,i)=>{
  const [y,r,d]=levels[k],[x,z]=ring[i%ring.length];
  const q=.92+.12*Math.sin(i%ring.length*15.3+k*2.8);
  return [x*r*q,y+x*.043+.025*Math.cos(i%ring.length*27+k),z*r*q+d];
 };
 function tri(a,b,c,shade){
  for(const p of [a,b,c]){pos.push(...p);tint.push(shade,shade,shade);}
 }
 for(let i=0;i<ring.length;i++){
  for(let k=0;k<levels.length-1;k++){
   const a=vertex(k,i),b=vertex(k,i+1),c=vertex(k+1,i+1),d=vertex(k+1,i);
   const shade=.83+.12*Math.sin(i*9.41+k)+k*.04;
   tri(a,d,b,shade);tri(d,c,b,shade);
  }
  tri(vertex(5,i),[0,.62,.06],vertex(5,i+1),1.08);
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 geo.setAttribute('color',new T.Float32BufferAttribute(tint,3));geo.computeVertexNormals();
 const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 mat.onBeforeCompile=s=>{
  s.uniforms.cliffLayers={value:textures.terrain};
   s.uniforms.cliffLayer={value:textures.local&&["mediterranean","dry"].includes(vegetationClimate(grid?.latitude,grid?.longitude,textures.island))?12:4};
  s.vertexShader='varying vec3 cliffPoint;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncliffPoint=(instanceMatrix*vec4(position,1.)).xyz;');
  s.fragmentShader=alpineSnowGLSL+karstGLSL+'uniform highp sampler2DArray cliffLayers; uniform float cliffLayer; varying vec3 cliffPoint;\n'+s.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec3 face=normalize(cross(dFdx(cliffPoint),dFdy(cliffPoint)));
    float grain,height;
     vec3 outcrop=karst(cliffPoint,face,cliffLayers,.5,cliffLayer,100.,dFdx(cliffPoint),dFdy(cliffPoint),grain,height);
    diffuseColor.rgb*=outcrop;
  `);
 };
 mat.customProgramCacheKey=()=> 'rock-face-v4-bedding-'+Boolean(textures.island);
 const mesh=new T.InstancedMesh(geo,mat,rocks.length),obj=new T.Object3D();
 rocks.forEach(([x,y,z,a,r,h],i)=>{
  obj.position.set(x,y-h*.25,z);obj.rotation.set(.14*Math.cos(x),a+.55*Math.sin(z),.31*Math.sin(x),'YXZ');
  obj.scale.set(r*1.34,h,r*.77);obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);
 });
 mesh.name='Limestone outcrops';mesh.receiveShadow=true;mesh.userData.tileAtlas=false;
 mesh.userData.ownMaterial=true;
 group.add(mesh);
}
