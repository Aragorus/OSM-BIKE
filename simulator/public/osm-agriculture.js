import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';
import {cropBundleSites,cropLayouts,cropParcels,parcelTagsAt} from './crop-rows.js?v=building-gen1';
import {cropRecipe} from './proctree-extra-plan.js?v=ground-parallax-safe1';
import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';

const crops={
  wheat:[.94,0xffffff],corn:[2.45,0xffffff],sugarcane:[2.9,0xffffff],cabbage:[.36,0x809b54],vineyard:[1.65,0xffffff],sunflower:[1.65,0x85923a],vegetables:[.48,0x669139]
};
export function fieldCrop(t,x,z){
  const crop=String(t?.crop||t?.produce||'').toLowerCase();
  if(/stubble|harvested/.test(crop))return 'stubble';
  if(/meadow|pasture|fallow|grass|hay|olive/.test(crop)||['meadow','orchard'].includes(t?.landuse))return null;
  if(/grape|vineyard/.test(crop)||t?.landuse==='vineyard')return 'vineyard';
  if(/sugar[_ -]?cane|saccharum/.test(crop))return 'sugarcane';
  if(/cabbage|brassica oleracea/.test(crop))return 'cabbage';
  if(!crop&&['allotments','plant_nursery'].includes(t?.landuse))return null;
  if(/wheat|barley|oat|rye|cereal|rice/.test(crop))return 'wheat';
  if(/maize|corn/.test(crop))return 'corn';
  if(/sunflower/.test(crop))return 'sunflower';
  if(crop)return 'vegetables';
  if(t?.fieldId?.startsWith('inferred/'))return 'wheat';
  if(t?.fieldId){let h=2166136261;for(const c of t.fieldId)h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0)%3===0?'corn':'wheat';}
  if(t?.fieldCentre)[x,z]=t.fieldCentre;
  return Math.sin(x*.019+z*.007)+Math.cos(z*.015-x*.004)>.52?'corn':'wheat';
}

function tagsAt(grid,x,z,parcels){return parcelTagsAt(grid,x,z,parcels);}
export function cropAt(grid,x,z){return fieldCrop(tagsAt(grid,x,z),x,z);}
export function cropDescriptorAt(grid,x,z,cover){return descriptor(tagsAt(grid,x,z),cover);}
function descriptor(tags,cover){
  let kind=cover===C.vineyard?'vineyard':fieldCrop(tags,...(tags?.fieldCentre??[0,0]));
  if(!kind||!crops[kind])return null;
  const spec=cropRecipe(tags,kind);
  if(spec&&kind!=='vineyard'){const name=spec.name;kind=/wheat|barley|oats|rye|millet|rice|flax|sorghum/i.test(name)?'wheat':name==='Maize'?'corn':name==='Sugarcane'?'sugarcane':name==='Grapevine'?'vineyard':name==='Common Sunflower'?'sunflower':name==='Cabbage'?'cabbage':'vegetables';}
  return {kind,spec};
}
// Mapped farm pixels do not need beach wetness. Reuse that channel for
// the crop type, so the terrain shader needs no extra texture or network data.
export function encodeFieldMaterials(grid,pixels,size,stride){
  if(!grid.cover?.includes(C.farm))return;
  const e=grid.east*M,n=grid.north*M,span=TILE_SIZE*M,step=span/64;
  const tags=new Uint8Array(64*64),parcels=cropParcels(grid);
  for(let j=0;j<64;j++)for(let i=0;i<64;i++){
    // Check the 4x4 class block before searching parcel polygons.
    let farm=false;for(let v=0;v<4&&!farm;v++)for(let u=0;u<4;u++)if(grid.cover[(4*j+v)*256+4*i+u]===C.farm){farm=true;break;}
    if(!farm)continue;
    const x=e-(i+.5)*step,z=n-(j+.5)*step,kind=fieldCrop(tagsAt(grid,x,z,parcels),x,z);
    tags[j*64+i]=kind==='corn'||kind==='sugarcane'?1:kind==='wheat'?2:kind==='stubble'||!kind?3:4;
  }
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const k=stride*(j*size+i);
    if(pixels[k]!==C.farm)continue;
    pixels[k+1]=tags[Math.max(0,Math.min(63,(j-1)>>2))*64+Math.max(0,Math.min(63,(i-1)>>2))];
  }
}

// Finite alpha-cutout fallback, used while the local worker bakes the real
// species. Transparent left/right borders stop cards from becoming walls.
const panels=new Map();
function cropTexture(kind){
  if(panels.has(kind))return panels.get(kind);
  const n=128,pixels=new Uint8Array(n*n*4),wheat=kind==='wheat',single=cropLayouts[kind].single;
  const tint=wheat?[207,166,83]:[98,144,63];
  function stroke(x,y,dx,dy,w,lit,head=false){
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)));
    for(let i=0;i<=steps;i++){
      const u=i/steps,a=Math.round(x+u*dx),b=Math.round(y+u*dy);
      for(let j=-w;j<=w;j++)for(let k=-w;k<=w;k++){
        if(a+j<0||a+j>=n||b+k<0||b+k>=n)continue;
        const p=4*((b+k)*n+a+j),tone=(.7+.3*b/n)*lit;
        const color=head&&!wheat&&kind==='sunflower'?[224,177,49]:tint;
        for(let l=0;l<3;l++)pixels[p+l]=Math.min(255,color[l]*tone);
        pixels[p+3]=255;
      }
    }
  }
  const count=single?1:wheat?9:3;
  for(let i=0;i<count;i++){
    const x=single?64:14+(i+.5)*100/count+3*Math.sin(i*12.7),y=single?78:84+20*Math.sin(i*53),dx=6*Math.sin(i*17),tone=.86+.19*Math.cos(i*19);
    if(single&&kind!=='vineyard'){for(let j=0;j<20;j++){const a=j*2.399963;stroke(x,8,Math.cos(a)*(26+j%6*4),18+j*3,5+j%3,tone+.12*Math.sin(j));}continue;}
    stroke(x,0,dx,y,wheat?0:1,tone);
    for(let j=1;j<6;j++){
      const t=j/7;
      stroke(x+dx*t,y*t,(j%2?1:-1)*(wheat?6:15),wheat?23:14,wheat?0:2,tone);
    }
    stroke(x+dx,y,dx*.32,12,kind==='sunflower'?4:wheat?1:0,1.3,true);
  }
  const map=new T.DataTexture(pixels,n,n);map.colorSpace=T.SRGBColorSpace;
  map.wrapS=T.ClampToEdgeWrapping;map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;panels.set(kind,map);return map;
}

// One instance contains two short crossing planes. The first turns towards
// the camera as the second shrinks; distant chunks submit just two triangles.
export const cropCardRange=Object.freeze({crossStart:80,crossEnd:120,windEnd:135,fadeStart:175,fadeEnd:310});
export function cropBundleGeometry(){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([-.5,-.055,0,.5,-.055,0,-.5,1,0,.5,1,0,0,-.055,-.5,0,-.055,.5,0,1,-.5,0,1,.5],3));
  g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,1,1,1,1,0,0,0,1,1,0,1],2));
  g.setAttribute('normal',new T.Float32BufferAttribute([0,.98,.18,0,.98,.18,0,.98,.18,0,.98,.18,.18,.98,0,.18,.98,0,.18,.98,0,.18,.98,0],3));
  g.setAttribute('cropPlane',new T.Float32BufferAttribute([0,0,0,0,1,1,1,1],1));
  g.setIndex([0,1,2,2,1,3,4,5,6,6,5,7]);return g;
}
function cropMaterial(kind,color){
  const m=new T.MeshLambertMaterial({color,map:cropTexture(kind),alphaTest:.32,side:T.DoubleSide});
  const start={value:assetFadeClock.value};m.userData.cropStart=start;
  const {crossStart,crossEnd,windEnd,fadeStart,fadeEnd}=cropCardRange,wheat=kind==='wheat',flatPlant=kind==='cabbage'||kind==='vegetables';
  m.onBeforeCompile=shader=>{
    shader.uniforms.uCropClock=assetFadeClock;shader.uniforms.uCropStart=start;
    shader.vertexShader='attribute float cropPlane; uniform float uCropClock; varying float fieldFade;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vec3 cropRoot=(modelMatrix*instanceMatrix[3]).xyz;
        float cropDistance=length(cropRoot.xz-cameraPosition.xz)*.9144;
        float crossFade=${flatPlant?'1.':`smoothstep(${crossStart}.,${crossEnd}.,cropDistance)`};
        vec2 axisX=normalize(instanceMatrix[0].xz),axisZ=normalize(instanceMatrix[2].xz);
        vec2 right=normalize(vec2(viewMatrix[0].x,viewMatrix[2].x)+vec2(.000001,0.));
        vec2 localRight=vec2(dot(right,axisX),dot(right,axisZ));
        if(localRight.x<0.)localRight=-localRight;
        if(cropPlane<.5)transformed.xz=normalize(mix(vec2(1.,0.),localRight,crossFade))*position.x;
        else transformed.z*=1.-crossFade;
        ${wheat?`if(cropDistance<${windEnd}.){
          // Coherent travelling wind over a field. Both planes bend together,
          // their roots stay fixed; no CPU matrix or vertex updates.
          float wave=sin(dot(cropRoot.xz,vec2(.33,.19))-1.55*uCropClock);
          float gust=.5+.5*wave;
          vec2 dir=vec2(.88,.475);
          float width=length(instanceMatrix[0].xz);
          float bend=(.035+.13*gust)*(1.-smoothstep(80.,${windEnd}.,cropDistance))*uv.y*uv.y/max(.1,width);
          transformed.xz+=bend*vec2(dot(dir,axisX),dot(dir,axisZ));
        }`:''}
        fieldFade=1.-smoothstep(${fadeStart}.,${fadeEnd}.,cropDistance);`);
    shader.fragmentShader='varying float fieldFade;uniform float uCropClock;uniform float uCropStart;\n'+shader.fragmentShader
      .replace('#include <alphatest_fragment>','#include <alphatest_fragment>\nif(fieldFade*smoothstep(0.,2.,uCropClock-uCropStart)<=fract(dot(gl_FragCoord.xy,vec2(.754877,.56984))))discard;')
      .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal*=faceDirection;');
  };
  m.customProgramCacheKey=()=> 'crop-bundles-v1-'+Number(wheat)+'-'+Number(flatPlant);
  return m;
}
export function* buildAgriculture(root,grid,height,chunked=true,library=null){
  if(!grid.cover?.includes(C.farm)&&!grid.cover?.includes(C.vineyard))return;
  const e=grid.east*M,n=grid.north*M,size=TILE_SIZE*M,groups=new Map();
  for(const sites of cropBundleSites(grid,height,descriptor)){
    for(const site of sites){
      const {desc:{kind,spec},x,z}=site,id=kind+'|'+(library&&spec?spec.id:'legacy');
      const i=Math.max(0,Math.min(5,Math.floor((e-x)/size*6))),j=Math.max(0,Math.min(5,Math.floor((n-z)/size*6)));
      const key=chunked?id+':'+i+':'+j:id;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(site);
    }
    yield;
  }
  const batches=[];
  for(const sites of groups.values()){
    const {kind,spec}=sites[0].desc,layout=cropLayouts[kind];
    const [fallbackH,color]=crops[kind],h=library&&spec?Math.max(.09,Math.min(3.2,Number(spec.height)||fallbackH)):fallbackH;
    const record=library&&spec?library.getCrop(spec,layout.single?'plant':'bundle'):null;
    for(let offset=0;offset<sites.length;offset+=8192){
      yield;
      const count=Math.min(8192,sites.length-offset),g=cropBundleGeometry();
      const flatPlant=kind==='cabbage'||kind==='vegetables';
      if(flatPlant)g.setDrawRange(0,6);
      const m=cropMaterial(kind,color);
      if(record){let live=true;m.addEventListener('dispose',()=>live=false);record.promise.then(ok=>{
        if(ok&&live){m.map=record.texture;m.color.setHex(0xffffff);m.needsUpdate=true;}
      });}
      const mesh=new T.InstancedMesh(g,m,count),mat=new T.Matrix4(),tint=new T.Color();
      mesh.name='Field '+kind;mesh.userData.cropSpecies=spec?.name??kind;if(record){mesh.bakeRecord=record;library.retain(record,mesh);}mesh.receiveShadow=true;mesh.userData.ownMaterial=true;mesh.userData.crop=true;mesh.userData.cropFlat=flatPlant;
      for(let i=0;i<count;i++){
        const s=sites[offset+i];
        mat.set(s.dx,0,-s.dz,s.x,s.dy,h*s.heightScale,s.dyCross,s.y,s.dz,0,s.dx,s.z,0,0,0,1);
        mesh.setMatrixAt(i,mat);mesh.setColorAt(i,tint.setRGB(s.shade,s.shade,s.shade));
      }
      mesh.computeBoundingSphere();mesh.boundingSphere.radius+=1.3;mesh.computeBoundingBox();mesh.boundingBox.expandByScalar(1.3);root.add(mesh);batches.push(mesh);
    }
  }
  return (x,z)=>{for(const mesh of batches){
    const box=mesh.boundingBox,dx=Math.max(0,box.min.x-x,x-box.max.x),dz=Math.max(0,box.min.z-z,z-box.max.z);
    const d2=dx*dx+dz*dz;mesh.visible=d2<315**2;
    mesh.geometry.setDrawRange(0,mesh.userData.cropFlat||d2>(cropCardRange.crossEnd+2)**2?6:12);
  }};
}
// Retain synchronous helper for small offline fixtures; streaming uses the
// generator above with the existing scene generation time budget.
export function agriculture(root,grid,height){
  const build=buildAgriculture(root,grid,height,false);
  let step;do{step=build.next();}while(!step.done);return step.value;
}

