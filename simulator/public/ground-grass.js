import {gpuEnabled} from './gpu-runtime.js';
import {gpuGrassEnabled,buildGpuGrass,attachGpuGrass} from './gpu-generation.js';
import {nativeGrassMaterial} from './gpu-grass-material.js';
import {alpineTurf,alpineGrassSurvival,alpineTurfPatch} from './alpine-terrain.js?v=ground-parallax-safe1';
import {vistaUniforms} from './vista-uniforms.js?v=imageryblend1';
import {bladeAtlas,splitGrass} from './grass-assets.js';
import {grassSpecAt,grassProfile,treegenGrassRange,treegenGrassMesh,treegenCardTransition} from './proctree-grass.js?v=regional-landscape1';
import {nativeRange} from './osm-vegetation.js?v=ground-parallax-safe1';
import {reliefColour} from './terrain-palette.js?v=ground-parallax-safe1';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {TILE_SIZE} from './adt.js?v=river3';

import {referenceFade,syncReferenceSites} from './reference-vegetation.js?v=mapcache1';
import {vegetationClimate,zoneGrass} from './vegetation-zone.js';
import {instanceGrass,grassUniforms,grassWind,fade as treegenFade} from './proctree-grass-shader.js?v=regional-landscape1';
import {treegenGrassAtlas} from './proctree-ground-atlases.js';

const side=TILE_SIZE*M,allowed=new Set([0,C.grass,C.wood,C.scrub,C.heath,C.meadow,C.orchard,C.wetland,C.swamp,C.peat,C.reedbed,C.saltmarsh]);
// Use the original hardscape mask, except where the new natural-track
// material allows the blade roots to grow back on the transparent shoulders.
function grassBladeBlocked(grid,x,z,u,v,kind,margin,legacyRoad=true){
  if(grid.blockGrassBlades&&grid.clearGrassRoad)return grid.blockGrassBlades(u,v,kind)||!grid.clearGrassRoad(x,z,margin,kind);
  return grid.blockGrass?.(u,v)||(legacyRoad&&grid.clearRoad&&!grid.clearRoad(x,z,margin));
}
export function grassCover(kind,presence,drySummer=false){
  if(!allowed.has(kind))return 0;
  const green=presence>=0?presence:kind===0?.21:.65;
  // Chlorophyll drops as grass cures. Keep straw on dry slopes, while
  // requiring some plant signal on unclassified bare ground elsewhere.
  if(kind===0)return drySummer?.47+.43*green:.15+.69*green;
  const weight=kind===C.wood?.39:kind===C.scrub?.88:kind===C.orchard?.76:1;
  return weight*(drySummer?.74+.24*green:.55+.43*green);
}

// The one-pixel apron matches the terrain shader. Average valid neighbours
// in image space, then apply bounded chroma in linear light. A shaded
// satellite pixel must not bake a second shadow into the rendered blades.
export function grassTint(color,rgb,u,v){
  if(!rgb)return color;
  const x=T.MathUtils.clamp(u,0,1)*64+.5,z=T.MathUtils.clamp(v,0,1)*64+.5,i=Math.floor(x),j=Math.floor(z);
  let r=0,g=0,b=0,sum=0;
  for(let m=j;m<=j+1;m++)for(let n=i;n<=i+1;n++){
    const k=4*(m*66+n);
    if(!rgb[k+3])continue;
    const w=(1-Math.abs(x-n))*(1-Math.abs(z-m));
    r+=w*rgb[k];g+=w*rgb[k+1];b+=w*rgb[k+2];sum+=w;
  }
  if(sum<.25||b>g*1.12)return color;
  const light=(.3*r+.6*g+.1*b)/sum;
  if(light<18||light>222)return color;
  const tone=T.MathUtils.clamp(.82+light/565,.87,1.12);
  const channel=c=>tone*T.MathUtils.clamp(c/(sum*light),.69,1.34);
  color.r*=channel(r);color.g*=channel(g);color.b*=channel(b);
  return color;
}

// Sample the same decoded ground layers used by the terrain shader, in
// linear light. A small mip-style average prevents individual blades
// taking on the colour of a single dark texture grain.
const srgb=Float32Array.from({length:256},(_,i)=>T.ColorManagement.convert(new T.Color(i/255,i/255,i/255),T.SRGBColorSpace,T.LinearSRGBColorSpace).r);
const groundAverages=new WeakMap(),dryTint=new T.Color(.26,.185,.063);
const clamp01=x=>Math.max(0,Math.min(1,x));
export function groundGrassSampler(textures,grid,dry=false,usePhoto=true){
  const image=textures?.terrain?.image;
  if(!image?.data||image.depth<3)return null;
  const {data,width,height,depth}=image,step=width*height*4,block=16;
  let averages=groundAverages.get(image);
  if(!averages){
  averages=new Float32Array(depth*block*block*3);
  for(let layer=0;layer<Math.min(depth,textures.local?11:depth);layer++)for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=layer*step+4*(y*width+x),k=3*((layer*block+Math.floor(y*block/height))*block+Math.floor(x*block/width));
    for(let c=0;c<3;c++)averages[k+c]+=srgb[data[i+c]]*block*block/(width*height);
  }
  groundAverages.set(image,averages);
  }
  const read=(layer,u,v,c)=>{
    layer=Math.min(layer,depth-1);
    const x=Math.floor(((u%1+1)%1)*block),y=Math.floor(((v%1+1)%1)*block);
    return averages[3*((layer*block+y)*block+x)+c];
  };
  const base=new T.Color(),regionalGreen=new T.Color();
  return (u,v,kind,target,elevation=0,grade=0)=>{
    const x=u*192,z=v*192,patch=.5+.24*Math.sin(x*.19634954)+.23*Math.cos(z*.13089969);
    const mix=(a,b,t)=>a+(b-a)*t;
    const forest=kind===C.wood||kind===C.scrub,wet=[C.wetland,C.swamp,C.peat,C.reedbed,C.saltmarsh].includes(kind);
    const soil=kind===C.heath?.48:kind===C.meadow?.18:kind===C.orchard?.26:kind===C.rock?.72:.04;
    const alpine=alpineTurf(grid.latitude,elevation);
    const values=[0,1,2].map(c=>{
      const regional=textures.local?(["dry","mediterranean"].includes(vegetationClimate(grid.latitude,grid.longitude,dry))?8:0):0;
      const low=mix(read(regional,x,z,c),read(regional||1,z*.5,-x*.5,c),.18+.23*patch);
      const high=textures.local&&alpine>.001?mix(read(9,x,z,c),read(9,z*.5,-x*.5,c),.18+.23*patch):low;
      const pasture=mix(low,high,alpine);
      const herb=forest?mix(pasture,read(2,x,z,c),kind===C.wood?.65:.35):wet?read(2,x,z,c):pasture;
      return Math.max(.009,mix(herb,read(kind===C.rock?4:3,x,z,c),soil)*[.91,1,1.15][c]);
    });
    target.setRGB(...values).multiplyScalar(1.05);
    if(dry&&kind!==C.wood&&!wet){
      const k=Math.floor(v*64)*64+Math.floor(u*64),green=usePhoto?(grid.satellite?.green[k]??.31):.31;
      const t=clamp01(.25+.35*(1-Math.max(0,green)));
      target.lerp(dryTint,t);
    }
    if(!wet&&kind!==C.orchard&&kind!==C.rock){
      reliefColour(elevation,grade,dry,base);
      if(dry){
        reliefColour(elevation,grade,false,regionalGreen);
        base.lerp(regionalGreen,kind===C.wood?.67:kind===C.scrub?.39:kind===C.grass||kind===C.meadow?.48:.23);
      }
      target.lerp(base,.46);
    }
    if(!wet&&!forest&&kind!==C.orchard){target.r*=1+.24*alpine;target.g*=1+.10*alpine;target.b*=1-.26*alpine;}
    if(usePhoto)grassTint(target,grid.satellite?.rgb,u,v);
    return target;
  };
}
export const grassDistances=Object.freeze({radius:126,nativeRadius:106,referenceBand:[60,84],fade:[80,122],farFade:nativeRange(1),tufts:4});

// Blade count, root spread, relative height, curvature and seed heads.
// Each pair of cutouts is generated once and shared across terrain tiles.
const profiles=[
  [56,.32,.68,.15,0],[39,.21,1.08,.12,4],[54,.19,.81,.24,1],
  [48,.35,.56,.11,0],[43,.25,1.15,.22,6],[51,.31,.89,.12,2]
];
const textures=[];
export function meadowTexture(variant,distant=false){
  const key=variant+(distant?profiles.length:0);
  if(textures[key])return textures[key];
  let seed=12783+variant*3817;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const [leaves,spread,,bend,heads]=profiles[variant];
  const size=256,pixels=new Uint8Array(2*size*size*4);
  // Neutral RGB on transparent texels avoids dark borders in mipmaps.
  for(let k=0;k<pixels.length;k+=4)pixels[k]=pixels[k+1]=pixels[k+2]=168;
  for(let panel=0;panel<2;panel++){
    for(let i=0;i<leaves*(distant?3:1);i++){
      const stem=i<heads;
      const root=distant?(rand()-.5)*.84:(rand()+rand()-1)*spread,lean=(rand()-.5)*.24;
      const curve=T.MathUtils.clamp(root+(rand()-.5)*.83,-1,1)*bend*2.7;
      const tip=T.MathUtils.clamp(root+lean+curve,-.476,.476);
      const h=Math.floor(size*(stem?.8+.17*rand():.34+.48*rand()-.38*Math.abs(root)));
      const half=stem?.62:.65+rand()*1.04,shade=.64+.36*rand(),warm=.9+rand()*.23;
      for(let y=0;y<h;y++){
        const t=y/h,head=stem&&t>.86;
        const center=size*(.5+root+(tip-root)*t*t+lean*t*(1-t));
        const width=head?1.9*Math.sin((t-.86)*22):stem?half:half*(1-.89*t*t);
        const tone=(head?250:68+178*Math.sqrt(t))*shade;
        for(let x=Math.floor(center-width);x<=Math.ceil(center+width);x++){
          if(x<2||x>=size-2)continue;
          const k=4*(y*2*size+panel*size+x);
          const alpha=Math.round(255*T.MathUtils.clamp(width+.5-Math.abs(x+.5-center),0,1));
          if(alpha<=pixels[k+3])continue;
          pixels[k]=Math.min(255,tone*warm);pixels[k+1]=tone;
          pixels[k+2]=tone*(head?.98:.84);pixels[k+3]=alpha;
        }
      }
    }
  }
  const texture=new T.DataTexture(pixels,2*size,size);
  texture.generateMipmaps=true;
  texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;
  texture.needsUpdate=true;
  return textures[key]=texture;
}

export function grassGeometry(variant,legacy=false){
  const pos=[],uv=[],indices=[],normals=[];
  const height=profiles[variant][2];
  // Four distinct roots in a slope-aligned instance. Previously three
  // sheets intersected at one root. The same yaw rotates the whole patch.
  const offsets=[[0,0],[.39,.18],[-.35,.27],[-.08,-.42]];
  for(let i=0;i<offsets.length;i++){
    const [x,z]=offsets[i],a=i*2.4+variant*.137,c=Math.cos(a),s=Math.sin(a);
    const w=.34+.055*Math.sin(variant+i*4);
    for(const high of [0,1])for(const side of [-1,1]){
      const lean=high*(i-1.5)*.045;
      pos.push(x+side*w*c-s*lean,high?height*(.84+.16*Math.cos(i*4)): -.075,z+side*w*s+c*lean);
      if(legacy)uv.push((i%2+.5+side*(i>=2?-.48:.48))*.5,high);
      else uv.push((i%2+.5+side*.495)*.5,((i>>1)+.005+.99*high)*.5);
      normals.push(-s*.6,.8,c*.6);
    }
    const n=i*4;
    indices.push(n,n+2,n+1,n+1,n+2,n+3);
  }
  const geo=new T.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  return geo;
}

export function grassWindow(group,grid,height,drySummer=false,textures=null,legacy=false,half=0,treegen=false){
  const east=grid.east*M,north=grid.north*M,limit=26000,capacity=limit;
  const climate=vegetationClimate(grid.latitude,grid.longitude,drySummer),choice=zoneGrass(climate);
  const {radius,nativeRadius,referenceBand,fade}=grassDistances,groundSample=groundGrassSampler(textures,grid,drySummer),ground=new T.Color();
  let previous='',committedRecords=null;
  const meshes=[],bladeMeshes=new Map(),streamSites=[];
  function build(variant){
    const geo=grassGeometry(variant,legacy);
    const mat=new T.MeshLambertMaterial({side:T.DoubleSide,shadowSide:T.DoubleSide,map:legacy?meadowTexture(variant):bladeAtlas(variant),alphaTest:legacy?.32:.27});
    mat.onBeforeCompile=s=>{
      // Thin leaves transmit light. Keep the upward normal on both sides.
      s.fragmentShader=s.fragmentShader
        .replace('#include <map_fragment>', 'diffuseColor *= texture2D(map,vMapUv,-.95);')
        .replace('#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal *= faceDirection;');
      s.vertexShader=s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float dGrass=length((modelMatrix*instanceMatrix[3]).xz-cameraPosition.xz)*.9144;
        transformed.y*=1.-smoothstep(${fade[0].toFixed(1)},${fade[1].toFixed(1)},dGrass);
      `);
    };
    const mesh=new T.InstancedMesh(geo,mat,capacity);
    if(legacy){
      referenceFade(geo,mat,capacity,referenceBand);
      // Retain three satellites when the central tuft is replaced by a
      // streamed site. Its density and native fade schedule stay unchanged.
      const compile=mat.onBeforeCompile;
      mat.onBeforeCompile=function(shader,renderer){
        compile.call(this,shader,renderer);
        shader.vertexShader=shader.vertexShader.replace('float dGrass=', 'if(gl_VertexID>=4)referenceBlend=0.; float dGrass=');
      };
    }
    if(treegen)treegenCardTransition(mat);
    if(half)splitGrass(mat,{value:half});
    mesh.count=0;
    mesh.receiveShadow=true;
    mesh.userData.grass=true;
    mesh.userData.shadowCategory=treegen?'terrain':'grass';
    mesh.name=legacy?'Wayside grass':mat.map.name;mesh.userData.ownMaterial=true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(mesh);
    return meshes[variant]=mesh;
  }
  const matrix=new T.Matrix4(),color=new T.Color(),scale=new T.Vector3();
  const update=(x,z)=>{
    const a=Math.round((east-x)/8)*8,b=Math.round((north-z)/8)*8,key=a+'/'+b;
    if(previous===key)return;
    previous=key;streamSites.length=0;
    if(a< -144||b< -144||a>side+144||b>side+144){for(const m of [...meshes,...bladeMeshes.values()])if(m)m.visible=false;return;}
    for(const m of bladeMeshes.values())m.count=0;
    for(const m of meshes)if(m){
      const start=m.geometry.attributes.referenceStart;
      if(start){start.array.fill(1e8,0,m.count);start.needsUpdate=true;}
      m.count=0;
    }
    let count=0;
    for(const ring of [0,1])for(let j=Math.max(0,b-(ring?radius:63));j<Math.min(side,b+(ring?radius:63));j++)for(let i=Math.max(0,a-(ring?radius:63));i<Math.min(side,a+(ring?radius:63));i++){
      const distance2=(i-a)**2+(j-b)**2;
      if(distance2>radius**2||count===limit||Boolean(ring)!==(distance2>63**2))continue;
      let seed=Math.imul(i+1,73856093)^Math.imul(j+1,19349663)^Math.round(east*37+north*19);
      seed=Math.imul(seed^(seed>>>16),0x7feb352d);seed^=seed>>>15;
      // Preserve the near-field density; thin distant cutouts deterministically
      // to avoid a fourfold geometry and streaming cost.
      if(distance2>63**2&&(seed>>>0)/4294967296 > 1-.64*T.MathUtils.smoothstep(Math.sqrt(distance2),63,radius))continue;
      const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
      const u=i+rand(),v=j+rand();
      if(u>=side||v>=side)continue;
      const col=Math.floor(u*256/side),row=Math.floor(v*256/side),k=(row>>2)*64+(col>>2);
      const kind=grid.cover[row*256+col],green=grid.satellite?.green[k]??-1;
      const px=east-u,pz=north-v;
      const ledge=kind===C.rock&&drySummer&&green>.18;
      if(!ledge&&(!allowed.has(grid.land[k])||!allowed.has(kind)))continue;
      const patch=.5+.24*Math.sin(.63*px+.37*pz)+.26*Math.cos(.38*pz-.21*px);
      const cover=ledge?.26*green:grassCover(kind,green,drySummer);
      if(rand()>Math.min(.81,cover*(.47+1.09*patch)))continue;
      if(grid.decks?.some(([a,b,c,d,w])=>{
        const dx=c-a,dz=d-b,l=u/M-a,m=v/M-b;
        const t=Math.max(0,Math.min(1,(l*dx+m*dz)/(dx*dx+dz*dz||1)));
        return (l-t*dx)**2+(m-t*dz)**2<(w/2+1.6)**2;
      }))continue;
      if(grid.clearTunnel&&!grid.clearTunnel(px,pz)||grassBladeBlocked(grid,px,pz,u/side,v/side,kind,.15,false)||grid.buildingBounds?.some(([l,d,r,t])=>px>=l-.5&&px<=r+.5&&pz>=d-.5&&pz<=t+.5))continue;
      const y=height(px,pz);
      if(y<.8||(y>2450&&rand()>alpineGrassSurvival(grid.latitude,y))||Math.abs(height(px+.45,pz)-y)+Math.abs(height(px,pz+.45)-y)>(ledge?.34:.63))continue;

      const signal=green<0?(drySummer?.31:.62):green;
      const lush=Math.max(0,Math.min(1,signal+.38*(patch-.5)+.22*(rand()-.5)));
      rand(); // Keep existing deterministic placement sequence.
      const variant=choice.variant;
      const mesh=meshes[variant]??build(variant);
      if(mesh.count>=mesh.instanceMatrix.count)continue;
      const width=.79+.64*rand(),h=(.27+.42*rand())*(.65+.65*patch)*(ledge?.57:1);
      const yaw=rand()*6.28;
      matrix.makeRotationY(yaw).scale(scale.set(width,h,.68+.64*rand())).setPosition(px,y-.022,pz);
      // Match the footprint to the hillside so downhill blades stay rooted.
      const e=matrix.elements,sx=(height(px+.3,pz)-height(px-.3,pz))/.6,
        sz=(height(px,pz+.3)-height(px,pz-.3))/.6;
      e[1]=sx*e[0]+sz*e[2];e[9]=sx*e[8]+sz*e[10];
      e[4]=h*(rand()-.5)*.49;e[6]=h*(rand()-.5)*.49;
      color.setRGB(.4-.31*lush,.29-.085*lush,.089-.053*lush).multiplyScalar(.67+.48*rand());
      if(groundSample){
        groundSample(u/side,v/side,kind,ground,y,1-1/Math.sqrt(1+sx*sx+sz*sz));
        color.lerp(ground,.77);
      }else grassTint(color,grid.satellite?.rgb,u/side,v/side);
      const index=mesh.count;
      const hash=legacy?(Math.imul(i+1,73856093)^Math.imul(j+1,19349663))>>>0:0;
      // Keep native membership stable as the rider moves. The shader handles
      // distance transitions; changing the mesh at a hard 25m boundary pops.
      if(legacy&&distance2<nativeRadius**2&&hash%3===0){
        const file=choice.file;
        const tone=new T.Color(.9,.9,.9);
        if(groundSample){
          // The streamed plant already supplies its own leaf albedo. Tint
          // its relative chroma rather than multiplying by a dark ground RGB.
          const luma=Math.max(.035,.3*ground.r+.6*ground.g+.1*ground.b);
          tone.setRGB(...ground.toArray().map(c=>T.MathUtils.clamp(.56+.36*c/luma,.48,1.22)));
        }else grassTint(tone,grid.satellite?.rgb,u/side,v/side);
        streamSites.push({x:px,y:y-.022,z:pz,h:h*profiles[variant][2],yaw,file,
          id:`osm-grass-${grid.east}-${grid.north}-${i}-${j}`,mesh,index,band:referenceBand,tint:tone.toArray()});
      }
      mesh.setMatrixAt(index,matrix);mesh.setColorAt(mesh.count++,color);count++;
      if(treegen&&distance2<treegenGrassRange.window**2){
        const spec=grassSpecAt(grid,kind,climate,y,px,pz),key=[spec?.name,kind,y>1600].join('/');
        let blades=bladeMeshes.get(key);
        if(!blades){blades=treegenGrassMesh(spec,kind,climate,y,half);bladeMeshes.set(key,blades);group.add(blades);}
        if(blades.count<blades.instanceMatrix.count){blades.setMatrixAt(blades.count,matrix);blades.setColorAt(blades.count++,color);}
      }
    }
    // Instance indices are recycled whenever the window moves. Restore the
    // fade of each already committed native site by its stable ID immediately,
    // before rendering, rather than flashing the fallback until the next
    // asynchronous WorldObjects update.
    if(committedRecords)syncReferenceSites(streamSites,committedRecords);
    for(const [key,m] of bladeMeshes)if(!m.count){group.remove(m);m.dispose();m.geometry.dispose();m.material.dispose();bladeMeshes.delete(key);}
    for(const m of [...meshes,...bladeMeshes.values()]){
      if(!m)continue;
      m.visible=m.count>0;
      if(!m.visible)continue;
      for(const attr of [m.instanceMatrix,m.instanceColor]){
        attr.clearUpdateRanges();attr.addUpdateRange(0,m.count*attr.itemSize);attr.needsUpdate=true;
      }
      m.computeBoundingSphere();
    }
  };
  update.sync=records=>{
    if(!legacy)return;
    committedRecords=records;
    syncReferenceSites(streamSites,records);
  };
  update.streamSites=streamSites;
  update.climate=climate;
  return update;
}

// One static batch per live tile. Short crossed patches stay three-dimensional
// at grazing angles. Both axes follow the sampled hillside. No per-frame resampling or native model requests.
export function* buildDistantGrass(group,grid,height,drySummer=false,textures=null,legacy=false,half=0){
  const east=grid.east*M,north=grid.north*M,spacing=5;
  const variant=zoneGrass(vegetationClimate(grid.latitude,grid.longitude,drySummer)).variant;
  const sample=groundGrassSampler(textures,grid,drySummer);
  const capacity=Math.ceil(side/spacing)**2,matrices=new Float32Array(16*capacity),colors=new Float32Array(3*capacity);
  let count=0;
  const matrix=new T.Matrix4(),tint=new T.Color(),scale=new T.Vector3();
  // Rasterize exclusion boxes once instead of searching every building per sample.
  const cells=Math.ceil(side/spacing),blocked=new Uint8Array(cells*cells);
  for(const [l,b,r,t] of grid.buildingBounds??[]){
    const i0=Math.max(0,Math.floor((east-r-2)/spacing)),i1=Math.min(cells-1,Math.floor((east-l+2)/spacing));
    const j0=Math.max(0,Math.floor((north-t-2)/spacing)),j1=Math.min(cells-1,Math.floor((north-b+2)/spacing));
    if(i1>=i0)for(let j=j0;j<=j1;j++)blocked.fill(1,j*cells+i0,j*cells+i1+1);
  }
  let seed=(Math.round(east*37+north*19)^0x70ba18db)>>>0;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let j=0;j<side;j+=spacing){
   if(j)yield;
   for(let i=0;i<side;i+=spacing){
    const u=i+random()*spacing,v=j+random()*spacing;
    if(u>=side||v>=side)continue;
    const col=Math.floor(u*256/side),row=Math.floor(v*256/side);
    const k=(row>>2)*64+(col>>2),kind=grid.cover[row*256+col];
    const green=grid.satellite?.green[k]??-1;
    if(!allowed.has(grid.land[k])||random()>=grassCover(kind,green,drySummer))continue;
    const x=east-u,z=north-v;
    if(grassBladeBlocked(grid,x,z,u/side,v/side,kind,3)||grid.clearTunnel&&!grid.clearTunnel(x,z))continue;
    if(blocked[(j/spacing)*cells+i/spacing])continue;
    const y=height(x,z);
    if(y<.8||y>2450&&alpineTurfPatch(x,z)>alpineGrassSurvival(grid.latitude,y))continue;
    const angle=random()*Math.PI,width=.85+random()*.67;
    const dx=Math.cos(angle)*width/2,dz=-Math.sin(angle)*width/2;
    const lo=height(x-dx,z-dz),hi=height(x+dx,z+dz);
    if(!Number.isFinite(lo+hi)||Math.abs(hi-lo)>width*.95||Math.abs((hi+lo)/2-y)>.18)continue;
    const back=height(x+dz,z-dx),front=height(x-dz,z+dx);
    if(!Number.isFinite(front+back)||Math.abs(front-back)>width*.95||Math.abs((front+back)/2-y)>.18)continue;
    matrix.makeRotationY(angle).scale(scale.set(width,.51+random()*.37,width)).setPosition(x,y-.07,z);
    matrix.elements[1]=hi-lo;matrix.elements[9]=front-back;
    if(sample)sample(u/side,v/side,kind,tint,y,1-1/Math.hypot(1,(hi-lo)/width));
    else grassTint(tint.setRGB(.22,.21,.057),grid.satellite?.rgb,u/side,v/side);
    tint.multiplyScalar(.78+random()*.35);
    matrix.toArray(matrices,16*count);tint.toArray(colors,3*count);count++;
   }
  }
  if(!count)return;
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([
    -.5,0,0, .5,0,0, -.41,1,.04, .41,1,.04,
    0,0,-.5, 0,0,.5, -.06,.87,-.42, -.06,.87,.42
  ],3));
  geo.setAttribute('uv',new T.Float32BufferAttribute([0,0,.5,0,0,1,.5,1,1,0,.5,0,1,1,.5,1],2));
  geo.setIndex([0,1,2,2,1,3,4,5,6,6,5,7]);geo.computeVertexNormals();
  const mat=new T.MeshLambertMaterial({side:T.DoubleSide,map:legacy?meadowTexture(variant,true):bladeAtlas(variant,true),alphaTest:.25});
  const [start,end]=grassDistances.farFade;
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying float vGrassCoverage;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float grassRange=length((modelMatrix*instanceMatrix[3]).xz-cameraPosition.xz)*.9144;
      vGrassCoverage=smoothstep(78.,118.,grassRange)*(1.-smoothstep(${start}.0,${end}.0,grassRange));
    `);
    shader.fragmentShader='varying float vGrassCoverage;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`
      #include <alphatest_fragment>
      float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      if(grain>=vGrassCoverage)discard;
    `).replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal=normalize(mat3(viewMatrix)*vec3(0.,1.,0.));');
  };
  if(half)splitGrass(mat,{value:half});
  const mesh=new T.InstancedMesh(geo,mat,count);
  mesh.instanceMatrix.array.set(matrices.subarray(0,count*16));
  mesh.instanceColor=new T.InstancedBufferAttribute(colors.slice(0,count*3),3);
  mesh.userData.farGrass=true;mesh.name='Distant grass';mesh.userData.ownMaterial=true;
  mesh.userData.shadowCategory='terrain';mesh.receiveShadow=false;
  group.add(mesh);
  return (x,z)=>{
    const dx=Math.max(0,x-east,east-side-x),dz=Math.max(0,z-north,north-side-z);
    mesh.visible=dx*dx+dz*dz<end*end;
  };
}

// ProcThreeTree Studio's painted-grass renderer, adapted to OSM land-cover.
// Its instanced quad, packed attributes, sorted plants, GPU thinning & widening
// and closest-first time-budgeted tile generation replace the moving CPU window.
// 42m blocks merge nine of Studio's 14m patches to reduce draw calls in a
// streamed world. All positions, terrain colour and exclusions use our samplers.
// A scenery-wide material pool reduces Three.js material/program changes
// while retaining independent instanced buffers per spatial block.
// Aerial RGB is display colour. Alpha here is validity (not vegetation
// probability). Sample the same padded coordinates as the terrain shader.
export function grassPhotoSample(rgb,u,v){
  if(!rgb)return [0,0,0,0];
  const n=Math.sqrt(rgb.length/4),x=Math.max(0,Math.min(1,u))*(n-2)+.5,y=Math.max(0,Math.min(1,v))*(n-2)+.5;
  const col=Math.floor(x),row=Math.floor(y);let r=0,g=0,b=0,w=0;
  for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++){
    const i=4*((row+dy)*n+col+dx),a=(1-Math.abs(x-col-dx))*(1-Math.abs(y-row-dy));
    if(!rgb[i+3])continue;r+=rgb[i]*a;g+=rgb[i+1]*a;b+=rgb[i+2]*a;w+=a;
  }
  return w>.15?[Math.round(r/w),Math.round(g/w),Math.round(b/w),255]:[0,0,0,0];
}
export function streamedGrassMaterials(textures=null){
  const shared=textures?vistaUniforms(textures):{uLowPhotoBlend:{value:1},uHighPhotoBlend:{value:1}};
  const uniforms={...grassUniforms(),uLowPhotoBlend:shared.uLowPhotoBlend,uHighPhotoBlend:shared.uHighPhotoBlend},records=new Map();let lastWind=-1;
  const fields=[[0,0,0,0,.065,.035,.035,.65]];
  return {
    acquire(preset,variant){
      let r=records.get(preset);
      if(!r){r={refs:0,material:(gpuEnabled?nativeGrassMaterial(treegenGrassAtlas(preset,variant),uniforms,gpuGrassEnabled):instanceGrass(new T.MeshStandardMaterial({map:treegenGrassAtlas(preset,variant),alphaTest:.43,side:T.DoubleSide,vertexColors:true,roughness:.94}),uniforms))};records.set(preset,r);}
      r.refs++;return r.material;
    },
    release(preset){const r=records.get(preset);if(r&&--r.refs===0){r.material.dispose();records.delete(preset);}},
    wind(now=performance.now()){const frame=Math.floor(now/8);if(frame!==lastWind){lastWind=frame;grassWind(uniforms,now*.001,fields);}},
    stats(){return records.size;}
  };
}
export function streamedGrassWindow(group,grid,height,drySummer=false,textures=null,pool=streamedGrassMaterials(textures)){
  const block=42,cards=3,spacing=.8,tiles=new Map(),east=grid.east*M,north=grid.north*M;
  const climate=vegetationClimate(grid.latitude,grid.longitude,drySummer),choice=zoneGrass(climate);
  const sample=groundGrassSampler(textures,grid,drySummer,false),ground=new T.Color(),tint=new T.Color();
  const frustum=new T.Frustum(),clip=new T.Matrix4(),bounds=new T.Box3();
  const materials=new Map();
  function materialFor(preset){
    if(!materials.has(preset))materials.set(preset,pool.acquire(preset,choice.variant));
    return materials.get(preset);
  }
  let previousPhoto=grid.satellite?.rgb,previousDetail=grid.satellite?.detailRGB,previousCover=grid.cover,previousLand=grid.land,lastX=Infinity,lastZ=Infinity,hasPending=true;
  let previousExclusions=[grid.clearTunnel,grid.clearRoad,grid.decks,grid.buildingBounds,grid.blockGrass,grid.blockGrassBlades,grid.clearGrassRoad];
  const remove=tile=>{if(tile.mesh){group.remove(tile.mesh);tile.mesh.geometry.dispose();tile.mesh=null;}};
  function rowsFor(tile){
    const rows=[];
    for(let j=Math.round(tile.j*block/spacing);j<Math.min(Math.ceil(side/spacing),Math.round((tile.j+1)*block/spacing));j++)for(let i=Math.round(tile.i*block/spacing);i<Math.min(Math.ceil(side/spacing),Math.round((tile.i+1)*block/spacing));i++){
      let seed=Math.imul(i+1,73856093)^Math.imul(j+1,19349663)^Math.round(east*37+north*19);
      seed=Math.imul(seed^(seed>>>16),0x7feb352d);seed^=seed>>>15;
      const rank=(seed>>>0)/4294967296,rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
      const u=(i+rand())*spacing,v=(j+rand())*spacing;if(u>=side||v>=side)continue;
      const col=Math.floor(u*256/side),row=Math.floor(v*256/side),k=(row>>2)*64+(col>>2);
      const kind=grid.cover[row*256+col],green=grid.satellite?.green[k]??-1,px=east-u,pz=north-v;
      const ledge=kind===C.rock&&drySummer&&green>.18;
      if(!ledge&&(!allowed.has(grid.land[k])&&grid.land[k]!==C.grassPitch&&grid.land[k]!==C.dune||!allowed.has(kind)&&kind!==C.grassPitch&&kind!==C.dune))continue;
      const patch=.5+.24*Math.sin(.63*px+.37*pz)+.26*Math.cos(.38*pz-.21*px),coverage=ledge?.26*green:kind===C.grassPitch?.87:kind===C.dune?.2*Math.max(.2,green):grassCover(kind,green,drySummer);
      if(rand()>Math.min(.81,coverage*(.47+1.09*patch)))continue;
      if(grid.decks?.some(([a,b,c,d,w])=>{
        const dx=c-a,dz=d-b,l=u/M-a,m=v/M-b,t=Math.max(0,Math.min(1,(l*dx+m*dz)/(dx*dx+dz*dz||1)));
        return (l-t*dx)**2+(m-t*dz)**2<(w/2+1.6)**2;
      }))continue;
      if(grid.clearTunnel&&!grid.clearTunnel(px,pz)||grassBladeBlocked(grid,px,pz,u/side,v/side,kind,.15)||grid.buildingBounds?.some(([l,d,r,t])=>px>=l-.5&&px<=r+.5&&pz>=d-.5&&pz<=t+.5))continue;
      const y=height(px,pz);
      if(!Number.isFinite(y)||y<.8||(y>2450&&rand()>alpineGrassSurvival(grid.latitude,y))||Math.abs(height(px+.45,pz)-y)+Math.abs(height(px,pz+.45)-y)>(ledge?.34:.63))continue;
      const sx=(height(px+.3,pz)-height(px-.3,pz))/.6,sz=(height(px,pz+.3)-height(px,pz-.3))/.6;
      const signal=green<0?(drySummer?.31:.62):green,lush=Math.max(0,Math.min(1,signal+.38*(patch-.5)+.22*(rand()-.5)));
      const alpine=alpineTurf(grid.latitude,y);
      const turf=alpineTurfPatch(px,pz);
      if(alpine>.01&&rand()<alpine*.72*Math.max(0,(turf-.38)/.62))continue;
      const spec=grassSpecAt(grid,kind,climate,y,px,pz),p=grassProfile(spec,kind,climate,y);
      const h=p.height/M*(.80+.39*rand()+.21*(patch-.5))*(ledge?.57:1)*(1-.36*alpine),w=Math.max(.20/M,h*.79)*(.82+.36*rand());
      tint.setRGB(.4-.31*lush,.29-.085*lush,.089-.053*lush).multiplyScalar(.67+.48*rand());
      if(sample){sample(u/side,v/side,kind,ground,y,1-1/Math.sqrt(1+sx*sx+sz*sz));tint.copy(ground);}
      const low=grassPhotoSample(grid.satellite?.rgb,u/side,v/side),high=grassPhotoSample(grid.satellite?.detailRGB,u/side,v/side);
      rows.push({px,pz,y,h,w,sx,sz,preset:p.preset,tint:tint.toArray(),low,high,rank,seed:seed>>>0});
    }
    return rows.sort((a,b)=>a.rank-b.rank);
  }
  function build(tile){
    const rows=rowsFor(tile);
    if(!rows.length){remove(tile);tile.empty=true;tile.stale=false;return;}
    const count=rows.length*cards,cpuLength=gpuGrassEnabled?0:count*4,place=new Float32Array(cpuLength),shape=new Float32Array(cpuLength),look=new Float32Array(cpuLength),soil=new Uint8Array(cpuLength),lowPhoto=new Uint8Array(cpuLength),highPhoto=new Uint8Array(cpuLength);
    const box=new T.Box3(),v=new T.Vector3();
    const reach= Math.min(60,Math.max(28,15*.9*Math.max(1,(70/(count/(block*block)))**.4)));
    for(let r=0;r<rows.length;r++){
      const {px,pz,y,h,w,sx,sz,tint,low,high,seed}=rows[r];let state=seed;
      const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296),angle=rand()*Math.PI*2;
      box.expandByPoint(v.set(px,y,pz));if(gpuGrassEnabled)continue;
      // Same golden-angle card arrangement and interleaving as Studio.
      for(let i=0;i<cards;i++){
        const k=i*rows.length+r,a=angle+i*2.39996+rand()*.39,c=Math.cos(a),s=Math.sin(a);
        const offset=(i===0?0:.38+.3*rand())*w,dx=-s*offset,dz=c*offset;
        const tall=h*(i===0?1:.52+.53*rand()),wide=w*(.69+.38*rand()),lean=(rand()-.44)*.58*tall;
        place.set([px+dx,y+sx*dx+sz*dz,pz+dz,a],4*k);
        shape.set([wide,tall,lean,(sx*c+sz*s)*wide],4*k);
        look.set([.64+.48*rand(),.04+.09*rand(),2*((seed+i)%4)+Number(rand()>=.5),k/count],4*k);
        soil.set([...tint.map(c=>Math.round(T.MathUtils.clamp(c,0,1)*255)),Math.round(reach)],4*k);
        lowPhoto.set(low,4*k);highPhoto.set(high,4*k);
      }
    }
    const geometry=new T.InstancedBufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute([-1,0,0,1,0,0,-1,1,0,1,1,0],3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute([0,1,0,0,1,0,0,1,0,0,1,0],3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,1,1,1],2));
    geometry.setAttribute('color',new T.Float32BufferAttribute(Array(12).fill(1),3));
    geometry.setIndex([0,1,3,0,3,2]);
    if(!gpuGrassEnabled)for(const [name,array,normalized] of [['place',place,false],['shape',shape,false],['look',look,false],['soilColor',soil,true],['lowPhoto',lowPhoto,true],['highPhoto',highPhoto,true]])geometry.setAttribute(name,new T.InstancedBufferAttribute(array,4,normalized));
    geometry.boundingBox=box.expandByScalar(2.5);geometry.boundingSphere=geometry.boundingBox.getBoundingSphere(new T.Sphere());geometry.instanceCount=count;
    const types=new Map();for(const r of rows)types.set(r.preset,(types.get(r.preset)??0)+1);
    const preset=[...types].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0][0];
    const job=gpuGrassEnabled?buildGpuGrass(rows,geometry,reach,cards):null;
    const mesh=new T.Mesh(geometry,materialFor(preset));attachGpuGrass(job,mesh);mesh.userData.grassPreset=preset;
    mesh.name='TreeGen streamed grass';mesh.userData.grass=true;mesh.userData.treegenGrass=true;mesh.userData.shadowCategory='terrain';mesh.receiveShadow=true;mesh.raycast=()=>{};
    // Only the small grassTime uniform changes; no CPU blade geometry animation.
    pool.wind();
    remove(tile);mesh.matrixAutoUpdate=false;group.add(mesh);tile.mesh=mesh;tile.count=count;tile.reach=reach;tile.stale=false;tile.empty=false;
  }
  function move(x,z,camera=null,milliseconds=2){
    // Tiles outside the grass residency radius need no camera/frustum,
    // movement or wind work. Release their buffers as soon as they leave.
    const tileDistance=Math.hypot(Math.max(0,x-east,east-side-x),Math.max(0,z-north,north-side-z));
    if(tileDistance>168){for(const t of tiles.values())remove(t);tiles.clear();for(const key of materials.keys())pool.release(key);materials.clear();lastX=lastZ=Infinity;hasPending=true;return;}
    pool.wind();
    const exclusions=[grid.clearTunnel,grid.clearRoad,grid.decks,grid.buildingBounds,grid.blockGrass,grid.blockGrassBlades,grid.clearGrassRoad];
    const geometryChanged=previousExclusions.some((value,i)=>value!==exclusions[i])||previousCover!==grid.cover||previousLand!==grid.land;
    const changed=geometryChanged||previousPhoto!==grid.satellite?.rgb||previousDetail!==grid.satellite?.detailRGB;
    if(changed){for(const t of tiles.values()){if(geometryChanged)remove(t);t.stale=true;t.empty=false;}previousPhoto=grid.satellite?.rgb;previousDetail=grid.satellite?.detailRGB;previousCover=grid.cover;previousLand=grid.land;previousExclusions=exclusions;}
    if(!changed&&!hasPending&&(x-lastX)**2+(z-lastZ)**2<1)return;
    lastX=x;lastZ=z;
    if(camera){camera.updateWorldMatrix(true,false);group.updateWorldMatrix(true,false);clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(group.matrixWorld);frustum.setFromProjectionMatrix(clip);}
    const a=east-x,b=north-z,range=126,wanted=[];
    for(let j=Math.max(0,Math.floor((b-range)/block));j<=Math.min(Math.ceil(side/block)-1,Math.floor((b+range)/block));j++)for(let i=Math.max(0,Math.floor((a-range)/block));i<=Math.min(Math.ceil(side/block)-1,Math.floor((a+range)/block));i++){
      const dx=Math.max(i*block-a,0,a-(i+1)*block),dz=Math.max(j*block-b,0,b-(j+1)*block),d=Math.hypot(dx,dz);
      if(d>range)continue;
      const key=i+'/'+j;let tile=tiles.get(key);if(!tile){tile={i,j,stale:true};tiles.set(key,tile);}
      const cx=east-Math.min(side-.01,(i+.5)*block),cz=north-Math.min(side-.01,(j+.5)*block),cy=height(cx,cz);
      bounds.min.set(cx-block/2-2,cy-block,cz-block/2-2);bounds.max.set(cx+block/2+2,cy+block,cz+block/2+2);
      if(!camera||frustum.intersectsBox(tile.mesh?.geometry.boundingBox??bounds))if(tile.stale&&!tile.empty)wanted.push({tile,d});
      if(tile.mesh){
        tile.mesh.visible=true;
        const reach=tile.reach,share=d<=reach?1:(reach/d)**treegenFade;
        tile.mesh.geometry.instanceCount=Math.min(tile.count,Math.ceil(tile.count*1.05*share));
      }
    }
    for(const [key,tile] of tiles){
      const dx=Math.max(tile.i*block-a,0,a-(tile.i+1)*block),dz=Math.max(tile.j*block-b,0,b-(tile.j+1)*block),d=Math.hypot(dx,dz);
      if(tile.mesh)tile.mesh.visible=d<=range;
      if(d>range+42){remove(tile);tiles.delete(key);}
    }
    wanted.sort((a,b)=>a.d-b.d);
    const start=performance.now();
    if(milliseconds>0)for(const {tile} of wanted){build(tile);if(performance.now()-start>=milliseconds)break;}
    hasPending=[...tiles.values()].some(t=>t.stale&&!t.empty);

  }
  move.sync=()=>{};move.streamSites=[];move.climate=climate;
  move.dispose=()=>{for(const t of tiles.values())remove(t);tiles.clear();for(const key of materials.keys())pool.release(key);materials.clear();};
  move.stats=()=>({blocks:tiles.size,cards:[...tiles.values()].reduce((n,t)=>n+(t.mesh?.visible?t.mesh.geometry.instanceCount:0),0)});
  return move;
}

