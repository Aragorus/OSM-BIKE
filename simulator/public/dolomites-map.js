import {grassyTrailCover} from './terrain-wear.js?v=ground-parallax-safe1';
import {tunnelBore,TUNNEL_CEILING} from './tunnel-bore.js';
import {pendingImagery} from './terrain-colour.js?v=ortho1';
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import { fetchAsset } from './assets.js?v=0.1.0-alpha.3-outland';
import { prepareTerrainBuffers } from './terrain-mesh.js?v=perf-budget1';
import { TILE_SIZE } from './adt.js?v=river3';
import { METRES_PER_WORLD_UNIT } from './units.js?v=0.1.0-alpha.3-outland';
import { applyRoadbed, decodeGrid, DOLOMITES_ID, gridGeometry } from './dolomites-grid.js?v=channel2';
import { worldTile } from './tile-window.js?v=0.1.0-alpha.3-outland';
import { osmSurfaceResistance } from './ride-surface.js?v=ground-parallax-safe1';

import {roadColors,maskSurface,surfaceRoughness} from './osm-detail.js?v=building-gen1';
import {Cover,coverSound} from './earth-cover.js?v=naturalblend1';
import {terrainRoadTexture,NATURAL_PATH_MATERIAL,roadWearLevel,unpackRoadMaterial,LandTexture as L} from './local-ground.js?v=ground-parallax-safe1';
import {RoadMaterialMask} from './road-material-mask.js?v=ground-parallax-safe1';
import {encodeFieldMaterials} from './osm-agriculture.js?v=building-gen1';
import {packEcologyMaterials,visualCoverByte} from './terrain-cover-blend.js?v=naturalblend1';
import {loadDolomitesTextures,coverageTexture,terrainMaterial} from './dolomites-textures.js?v=naturalblend1';
import {loadHorizon} from './dolomites-horizon.js?v=range30k1';
import {registerScenery} from './dolomites-scenery.js?v=circle1';
import {routeMarkings,gradeRoads} from './dolomites-roads.js?v=ground-parallax-safe1';
import {loadCanopy} from './dolomites-canopy.js?v=mobileterrain1';
import {crossing} from './mallorca.js?v=ground-parallax-safe1';
const maps=new Map();

export async function dolomitesMap(island=false) {
  if(maps.has(island))return maps.get(island);
  const directory=new URL(island?'./data/mallorca/':'./data/dolomites/',import.meta.url);
  const response = await fetch(new URL('index.json',directory),{cache:'no-cache'});
  if (!response.ok) throw Error('Great Dolomites Road data is unavailable. Prepare the local map first.');
  const {mapId,revision,tiles,route,source,stops,bridge} = await response.json();
  if (mapId!==DOLOMITES_ID || !/^[a-f0-9]{16}$/.test(revision) ||
      !Array.isArray(tiles) || !tiles.length || route?.mapId!==mapId ||
      !Array.isArray(route.points) || route.points.length<2 ||
      !route.points.every(p=>p.length===5&&p.every(Number.isFinite))) {
    throw Error('Invalid Great Dolomites Road map catalog.');
  }
  const arch=bridge?crossing(bridge):null;
  const index = new Map(tiles.map(tile=>[`${tile.x}/${tile.y}`,{...tile,mapId,revision,directory,island,arch}]));
  const [,x,,z] = route.points[0];
  const cell = worldTile(x,z);
  if (!index.has(`${cell.x}/${cell.y}`)) throw Error('The GPX start is outside the supplied terrain.');
  const [textures,relief,canopy]=await Promise.all([
    loadDolomitesTextures(undefined,island),
    loadHorizon(revision,directory).catch(error=>{console.warn('Background relief unavailable',error);return null;}),
    loadCanopy(revision,directory).catch(error=>{console.warn('Forest layer unavailable',error);return null;}),
    registerScenery(index,revision,directory).catch(error=>console.warn('Optional OSM scenery unavailable',error))
  ]);
  textures.canopy=canopy;
  textures.snowLatitude=island?39.8:46.5;
  const catalog={index,route,source,textures,relief,spawn:route.points[0],distance:route.metres,stops,bridge,arch};
  maps.set(island,catalog);
  return catalog;
}

export async function loadDolomitesTerrain(tile,origin,signal,preview) {
  if(tile.live){
    const {grid,segments,scenery}=tile.initial??await tile.live(tile.x,tile.y);
    signal.throwIfAborted();
    delete tile.initial;
    const data=gridGeometry(grid);
    data.scenery=scenery;
    data.liquids=grid.liquids??[];
    data.meshBuffers=prepareTerrainBuffers(data,origin);
    colorTerrain(data,grid.land,tile.island);
    return {data,segments};
  }
  const base = new URL(`${tile.revision}/${tile.x}-${tile.y}`,tile.directory??new URL('./data/dolomites/',import.meta.url)).href;
  const [heights,roads,land,bed] = await Promise.all([
    fetchAsset(base+'.bin',signal),
    tile.roads ? fetchAsset(base+'.json?osm=2',signal) : null,
    tile.aerial?fetch(new URL(`${tile.revision}/scenery/${tile.x}-${tile.y}.pnoa.bin`,tile.directory),{signal}).then(r=>r.ok?r.arrayBuffer():null):
    tile.land?fetch(tile.land,{signal}).then(r=>r.ok?r.arrayBuffer():null):null,
    !preview&&tile.roadbed?fetch(base+'.grade.bin?v='+tile.roadbed,{signal}).then(r=>{
      if(!r.ok)throw Error('Missing OSM roadbed tile '+tile.x+'/'+tile.y);
      return r.arrayBuffer();
    }):null,
  ]);
  if (!heights.ok || (roads&&!roads.ok)) throw Error('Incomplete Great Dolomites Road tile.');
  const [buffer,segments]=await Promise.all([heights.arrayBuffer(),roads?.json()]);
  signal.throwIfAborted();
  const grid=decodeGrid(buffer,tile.x,tile.y);
  const covered=preview?.sculpt(grid);
  if(!preview&&!tile.island)gradeRoads(grid,segments);
  tile.arch?.sculpt(grid);
  if(bed)applyRoadbed(grid,new Float32Array(bed));
  // The mapped arch has its own deck. Leave the underpass at ground level.
  const pavement=tile.island?segments?.filter(p=>p[9]!==25073139):segments;
  const data=gridGeometry(grid);
  data.meshBuffers=prepareTerrainBuffers(data,origin);
  grid.land=land?new Uint8Array(land):null;
  colorTerrain(data,grid.land,tile.island);
  return {data,segments:pavement,cover:covered?preview.paint:null};
}

function colorTerrain({positions,meshBuffers:{normals,colors,uv}},land,island) {
  const tones=['#b5aa73','#afa35d','#bc975e','#677849','#939259','#c0b49b','#e9d199','#378a91','#bdab89','#286781','#666d3b','#786652','#405937','#899050','#736038','#a9a39a','#c7e0ed','#858c4c','#84964c','#827149','#8aa151','#a07956','#afa99c','#68666a','#eed299','#48aebc','#899449','#e2edf4','#aca19a','#ded7bc','#74994a'].map(c=>new THREE.Color(c));
  const grass = new THREE.Color('#738b4f'), pine = new THREE.Color('#445e40'),
    alpine = new THREE.Color('#8a9575'), stone = new THREE.Color('#92938d'),
    color = new THREE.Color();
  const {smoothstep}=THREE.MathUtils;
  const landCell=u=>Math.max(0,Math.min(63,Math.floor(u*64+.001)));
  for(let i=0;i<positions.length;i+=3) {
    const height=positions[i+1]*METRES_PER_WORLD_UNIT;
    const slope=1-THREE.MathUtils.clamp(normals[i+1],0,1);
    const k=i/3*2,t=land?.[landCell(uv[k+1])*64+landCell(uv[k])]??0;
    if(island||t){
      color.copy(tones[t]??tones[0]).lerp(tones[5],smoothstep(slope,.04,.32)).toArray(colors,i);
      continue;
    }
    color.copy(grass).lerp(pine,smoothstep(height,350,1250)*.62)
      .lerp(alpine,smoothstep(height,1450,2250))
      .lerp(stone,smoothstep(slope,.12,.55))
      .toArray(colors,i);
  }
}

// BA stores the roof elevation in quarter metres. Only discard terrain
// below the soffit, leaving the upper road continuous across the tunnel.
export function portalMask(materials,segments,n){
  const pixels=new Uint8Array(n*n*4),step=TILE_SIZE/(n-2);
  for(let k=0;k<n*n;k++){pixels[4*k]=materials[2*k];pixels[4*k+1]=materials[2*k+1];}
  for(const row of segments){
    if(!row.tunnel)continue;
    const [x,z,u,v,w,,,h,y]=row,dx=u-x,dz=v-z,r=tunnelBore(row,w*METRES_PER_WORLD_UNIT/2).inner/METRES_PER_WORLD_UNIT+.28;
    const lo=a=>Math.max(0,Math.floor((a-r)/step)),hi=a=>Math.min(n-1,Math.ceil((a+r)/step)+1);
    for(let j=lo(Math.min(z,v));j<=hi(Math.max(z,v));j++)
      for(let i=lo(Math.min(x,u));i<=hi(Math.max(x,u));i++){
        const a=(i-.5)*step-x,b=(j-.5)*step-z,t=Math.max(0,Math.min(1,(a*dx+b*dz)/(dx*dx+dz*dz||1)));
        const along=(a*dx+b*dz)/Math.hypot(dx,dz);
        if(row.startPortal&&along<0||row.endPortal&&along>Math.hypot(dx,dz))continue;
        if((a-t*dx)**2+(b-t*dz)**2>r*r)continue;
        const k=(j*n+i)*4,roof=Math.round((h+(y-h)*t+TUNNEL_CEILING+.05+2048)*4);
        pixels[k+2]=roof>>8;pixels[k+3]=roof&255;
      }
  }
  return pixels;
}

export function dolomitesRoadSurface(base,segments=[],grid,cover,textures) {
  const {east,north,land,cover:classes,materials,hardscape,satellite}=grid;
  if (!segments?.length&&!cover&&!textures) return null;
  const canvas=document.createElement('canvas');
  // Render the same two pixels on both sides of live tile seams, so
  // bilinear and mip-filtered road samples don't clamp to different edges.
  const border=classes&&textures?2:0,side=512+2*border;
  canvas.width=canvas.height=side;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const scale=512/TILE_SIZE;
  const materialMask=textures?.local?new RoadMaterialMask(side,border,scale):null;
  ctx.translate(border,border);
  ctx.scale(scale,scale);
  ctx.lineCap='round';
  const roughCanvas=document.createElement('canvas');roughCanvas.width=roughCanvas.height=side;const rough=roughCanvas.getContext('2d',{willReadFrequently:true});rough.translate(border,border);rough.scale(scale,scale);rough.lineCap='round';
  let zones;
  if(land?.length>4096){
    const res=Math.sqrt((land.length-4096)/2);
    zones=new THREE.DataTexture(land.subarray(4096),res,res,THREE.RGFormat);
    zones.magFilter=THREE.LinearFilter;zones.minFilter=THREE.LinearMipmapLinearFilter;
    zones.generateMipmaps=true;zones.needsUpdate=true;
  }
  if(cover&&textures){
    cover(ctx,east,north,true);
    zones=coverageTexture(ctx.getImageData(0,0,512,512).data);
    ctx.clearRect(0,0,TILE_SIZE,TILE_SIZE);
  }
  for(const {rings,code} of hardscape??[]){
    ctx.fillStyle=code===Cover.paving?'#5052ff':'#505255';
    ctx.beginPath();
    for(const ring of rings){
      ring.forEach(([x,z],i)=>ctx[i?'lineTo':'moveTo'](east-x/METRES_PER_WORLD_UNIT,north-z/METRES_PER_WORLD_UNIT));
      ctx.closePath();
    }
    ctx.fill('evenodd');
  }
  const plan=grid.streets;
  function polygons(list,color,cycle,layer,roughness=0,alsoMask=true){
    if(alsoMask){ctx.fillStyle=color;ctx.beginPath();}
    rough.fillStyle=`rgb(${Math.round(roughness*255)},${(layer+1)*7},0)`;rough.beginPath();
    for(const item of list){
      if(item.cycle!==cycle)continue;
      const poly=item.poly??item;
      materialMask?.polygon([poly.map(([x,z])=>[x/METRES_PER_WORLD_UNIT,z/METRES_PER_WORLD_UNIT])],layer);
      if(alsoMask)ctx.moveTo(poly[0][0]/METRES_PER_WORLD_UNIT,poly[0][1]/METRES_PER_WORLD_UNIT);
      rough.moveTo(poly[0][0]/METRES_PER_WORLD_UNIT,poly[0][1]/METRES_PER_WORLD_UNIT);
      for(let i=1;i<poly.length;i++){if(alsoMask)ctx.lineTo(poly[i][0]/METRES_PER_WORLD_UNIT,poly[i][1]/METRES_PER_WORLD_UNIT);rough.lineTo(poly[i][0]/METRES_PER_WORLD_UNIT,poly[i][1]/METRES_PER_WORLD_UNIT);}
      if(alsoMask)ctx.closePath();rough.closePath();
    }
    if(alsoMask)ctx.fill();rough.fill();
  }
  // Composite pedestrian paths first. Repaint only road metadata when late tags arrive.
  const asphalt=row=>terrainRoadTexture(row.surface??(row[5]?'gravel':'road'),row.attrs,row.roadClass,row.subclass)===L.asphalt;
  function drawRoadInfo(alsoMask=true){
  const ordered=[...(segments??[])].sort((a,b)=>Number(asphalt(a))-Number(asphalt(b))||(plan?a[4]-b[4]:0));
  materialMask?.clear();
  for(const {rings,code} of hardscape??[]){
    materialMask?.polygon(rings.map(ring=>ring.map(([x,z])=>[east-x/METRES_PER_WORLD_UNIT,north-z/METRES_PER_WORLD_UNIT])),code===Cover.paving?L.slabs:L.asphalt);
  }
  if(!alsoMask){rough.save();rough.setTransform(1,0,0,1,0,0);rough.clearRect(0,0,side,side);rough.restore();}
  if(plan){
    polygons(plan.walks,roadColors.concrete,false,L.slabs,.12,alsoMask);
    polygons(plan.walks,'#563139',true,L.asphalt,0,alsoMask);
  }
  for(const row of ordered||[]){
    if(row.bridge||row.tunnel)continue;
    const [x,z,u,v,width,unpaved]=row;
    const kind=row.surface??(unpaved?'gravel':'road');
    if(alsoMask){ctx.strokeStyle=row.subclass==='cycleway'&&kind==='road'?'#563139':roadColors[kind]??roadColors.road;
    ctx.lineWidth=width;
    ctx.beginPath();
    ctx.moveTo(x,z);
    ctx.lineTo(u,v);
    ctx.stroke();}
    const id=terrainRoadTexture(kind,row.attrs,row.roadClass,row.subclass),wear=roadWearLevel(row.attrs,id,row.roadClass,row.subclass),r=Math.round(255*(row.roughness??surfaceRoughness(kind)));materialMask?.segment(x,z,u,v,width,id,wear);rough.strokeStyle=`rgb(${r},${(id+1)*7},${wear*40})`;rough.lineWidth=width;rough.beginPath();rough.moveTo(x,z);rough.lineTo(u,v);rough.stroke();
  }
  if(plan)polygons(plan.intersections??plan.corners,roadColors.road,undefined,L.asphalt,0,alsoMask);
  }
  drawRoadInfo();
  const roughPixels=rough.getImageData(0,0,side,side).data;
  const {data:mask}=ctx.getImageData(0,0,side,side);
  if(classes||land)grid.blockGrass=(u,v)=>{
    const k=4*((Math.floor(v*512)+border)*side+Math.floor(u*512)+border)+3;
    return mask[k]>10||mask[k-4]>80||mask[k+4]>80||mask[k-side*4]>80||mask[k+side*4]>80;
  };
  if(cover){
    ctx.globalCompositeOperation='destination-over';
    cover(ctx,east,north);
  }
  const codes=classes??land?.subarray(0,4096),resolution=classes?256:64;
  const roadAt=(x,z)=>{
    const col=Math.floor((east-x)*scale),row=Math.floor((north-z)*scale);
    if(col<0||col>=512||row<0||row>=512)return null;
    const at=((row+border)*side+col+border)*4;
    if(mask[at+3]>=96){
      const id=unpackRoadMaterial(materialMask?.ids[at/4]??0).id;
      if(id===L.asphalt)return 'road';
      if(id!==NATURAL_PATH_MATERIAL){
        if(id===L.sand)return 'sand';if(id===L.grass)return 'grass';if([L.dirt,L.mud,L.chips,33].includes(id))return 'dirt';
        if(id>=L.fineGravel&&id<=L.stonyGravel)return 'gravel';
        if(id===L.slabs||id===L.concreteRoad)return 'concrete';
        if(id>=L.granite&&id<=L.brick||id===L.grassPaver)return 'cobble';if(id===L.planks)return 'wood';
        return maskSurface(mask[at],mask[at+1],mask[at+2]);
      }
    }
    return coverSound(codes?.[Math.floor(row*resolution/512)*resolution+Math.floor(col*resolution/512)]);
  };
  const rollingAt=(x,z)=>{
    const kind=roadAt(x,z);
    if(kind===null)return null;
    const col=Math.floor((east-x)*scale),row=Math.floor((north-z)*scale),at=((row+border)*side+col+border)*4;
    const paved=materialMask?.ids[at/4]%40===L.asphalt+1;
    const matching=!paved||Math.round(roughPixels[at+1]/7)-1===L.asphalt;
    const f=matching&&roughPixels[at+3]>96?roughPixels[at]/255:surfaceRoughness(kind);
    const code=codes?.[Math.floor(row*resolution/512)*resolution+Math.floor(col*resolution/512)];
    const id=materialMask?unpackRoadMaterial(materialMask.ids[at/4]).id:roughPixels[at+3]>96?Math.round(roughPixels[at+1]/7)-1:-1;
    if(id===NATURAL_PATH_MATERIAL)return osmSurfaceResistance(-1,code===Cover.mud?'mud':kind,surfaceRoughness(kind));
    return osmSurfaceResistance(id,mask[at+3]<96&&code===Cover.mud?'mud':kind,['road','concrete','cobble','wood','gravel','dirt','sand','grass'].includes(kind)?f:1);
  };
  rollingAt.soundAt=(x,z)=>{
    const kind=roadAt(x,z);
    return kind===null ? null : {[kind==='concrete'?'road':kind]:1};
  };
  if(textures){
    const roads=coverageTexture(mask,side);
    let roadMaterials=null,roadWearUpdate=null;
    if(textures.local&&(segments?.length||hardscape?.length||plan?.walks?.length)){
      const ids=new Uint8Array(side*side);
      const fill=()=>materialMask.resolve(mask,ids);fill();
      if(classes&&grid.clearGrassRoad)grid.blockGrassBlades=(u,v,kind)=>{
        if(!grassyTrailCover(kind))return grid.blockGrass?.(u,v)??false;
        const k=(Math.floor(v*512)+border)*side+Math.floor(u*512)+border;
        const blocked=(i,threshold)=>mask[i*4+3]>threshold&&unpackRoadMaterial(ids[i]).id!==NATURAL_PATH_MATERIAL;
        return blocked(k,10)||blocked(k-1,80)||blocked(k+1,80)||blocked(k-side,80)||blocked(k+side,80);
      };
      roadMaterials=new THREE.DataTexture(ids,side,side,THREE.RedFormat);
      roadMaterials.magFilter=roadMaterials.minFilter=THREE.NearestFilter;roadMaterials.needsUpdate=true;
      grid.updateRoadWear=roadWearUpdate=()=>{drawRoadInfo(false);roughPixels.set(rough.getImageData(0,0,side,side).data);fill();roadMaterials.needsUpdate=true;};
    }
    roads.premultiplyAlpha=true;
    const lanes=routeMarkings(segments,grid.streets);
    let mapped=null,fieldMaterialUpdate=null;
    if(codes){
      const size=materials?resolution+2:resolution;
      const portals=materials&&segments?.some(s=>s.tunnel);
      const channels=portals?4:materials?2:1;
      const packed=packEcologyMaterials(grid,portals?portalMask(materials,segments,size):materials??codes,size,channels);
      mapped=new THREE.DataTexture(packed.pixels,size,packed.height,
        portals?THREE.RGBAFormat:materials?THREE.RGFormat:THREE.RedFormat);
      mapped.magFilter=mapped.minFilter=THREE.NearestFilter;
      mapped.needsUpdate=true;
      if(materials)grid.updateSnowMaterials=()=>{
        const pixels=mapped.image.data,stride=portals?4:2;
        for(let i=0;i<size*size;i++)pixels[i*stride]=packed.height>size?visualCoverByte(grid,i,materials[i*2]):materials[i*2];
        mapped.needsUpdate=true;
      };
      if(textures.local&&materials){
        const update=()=>{encodeFieldMaterials(grid,mapped.image.data,size,portals?4:2);mapped.needsUpdate=true;};
        grid.updateFieldMaterials=fieldMaterialUpdate=update;update();
      }
    }
    const pending=!satellite&&!zones?pendingImagery(grid):null;
    if(satellite||pending){
      zones?.dispose();
      zones=new THREE.DataTexture(satellite?.rgb??new Uint8Array(66*66*4),66,66);
      zones.magFilter=zones.minFilter=THREE.LinearFilter;
      zones.needsUpdate=true;
    }
    const shader=terrainMaterial(base,textures,roads,zones??null,east,north,lanes,mapped,pending,roadMaterials,grid);
    return {...shader,image:canvas,border,rollingAt,bytes:(mapped?.image.data.byteLength??0)+side**2*8+(roadMaterials?.image.data.byteLength??0)+(zones?.image.data.byteLength??0)+(lanes?.image.data.byteLength??0),dispose(){
      if(grid.updateRoadWear===roadWearUpdate)delete grid.updateRoadWear;if(grid.updateFieldMaterials===fieldMaterialUpdate)delete grid.updateFieldMaterials;delete grid.updateSnowMaterials;delete grid.blockGrass;delete grid.blockGrassBlades;mapped?.dispose();roadMaterials?.dispose();lanes?.dispose();zones?.dispose();roads.dispose();shader.material.dispose();canvas.width=canvas.height=roughCanvas.width=roughCanvas.height=0;
    }};
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.flipY=false;
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  const material=base.clone(),enabled={value:true};
  material.onBeforeCompile=shader=>{
    base.onBeforeCompile(shader);
    shader.uniforms.uDolomitesRoads={value:texture};
    shader.uniforms.uDolomitesRoadsEnabled=enabled;
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nattribute vec2 terrainUV;\nvarying vec2 vDolomitesUV;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvDolomitesUV=terrainUV;');
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nuniform sampler2D uDolomitesRoads;\nuniform bool uDolomitesRoadsEnabled;\nvarying vec2 vDolomitesUV;')
      .replace('#include <color_fragment>','#include <color_fragment>\nif(uDolomitesRoadsEnabled){vec4 paved=texture2D(uDolomitesRoads,vDolomitesUV);diffuseColor.rgb=mix(diffuseColor.rgb,paved.rgb,paved.a);}');
  };
  material.customProgramCacheKey=()=> 'dolomites-osm-roads';
  return {material,image:canvas,rollingAt,bytes:512**2*8,setEnabled:value=>{enabled.value=value;},dispose:()=>{
    texture.dispose();
    material.dispose();canvas.width=canvas.height=roughCanvas.width=roughCanvas.height=0;
  }};
}
