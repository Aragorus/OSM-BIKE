import {observedSpeciesBonus,localBiomeZone} from './ecology-data.js?v=regional-landscape1';
// Adapted from ProcThreeTree src/grass.js (MIT, SamG-Coder and contributors).
// See assets/proctree/LICENSE. Four reusable curved-blade roots per instance,
// no new texture samplers or per-frame CPU vertex updates.
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {grassCatalog,grassPresets} from './proctree-grass-catalog.js';
import {procRegion,habitatScore,procLocalTags} from './proctree-habitats.js';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {splitGrass} from './grass-assets.js';
export const treegenGrassRange=Object.freeze({start:9,end:17,window:24,capacity:2500});
const wet=new Set([C.wetland,C.swamp,C.peat,C.reedbed,C.saltmarsh]);
const cache=new WeakMap();
const hash=(x,z)=>{let n=Math.imul(Math.floor(x),73856093)^Math.imul(Math.floor(z),19349663);n=Math.imul(n^(n>>>16),0x7feb352d);return ((n^(n>>>15))>>>0)/4294967296;};
export function grassSpecAt(grid,cover,zone,elevation,x,z){
 if(grid.grassSpecies){const exact=grassCatalog.find(s=>s.name===grid.grassSpecies||s.botanicalName===grid.grassSpecies);if(exact)return exact;}
 const region=procRegion(grid.latitude,grid.longitude),high=elevation>1600;zone=localBiomeZone(grid.ecoregion,zone);
 let m=cache.get(grid);if(!m)cache.set(grid,m=new Map());
 const key=[cover,zone,high,region].join('/');let list=m.get(key);
 if(!list){const local=procLocalTags(grid.latitude,grid.longitude);const scored=grassCatalog.map(s=>[s,habitatScore(s,region,cover,zone,elevation,2200,local)+observedSpeciesBonus(s,grid.flora)]).filter(([,n])=>Number.isFinite(n));
  const max=Math.max(...scored.map(([,n])=>n));list=scored.filter(([,n])=>n>=max-2).map(([s])=>s);m.set(key,list);}
 if(!list.length)return null;
 // A coherent local stand, not an independent random species per blade.
 const offset=Math.floor(hash(Math.floor(x/700),Math.floor(z/700))*list.length);
 return list[(offset+Math.floor(hash(Math.floor(x/26),Math.floor(z/26))*Math.min(3,list.length)))%list.length];
}
export function grassProfile(spec,kind,zone,elevation){
 const preset=kind===C.grassPitch?'lawn':kind===C.saltmarsh||kind===C.dune?'tussock':wet.has(kind)?'sedge':kind===C.wood?'woodland':elevation>1600||zone==='boreal'?'alpine':zone==='dry'||zone==='mediterranean'?'pasture':zone==='tropical'?'prairie':'meadow';
 const base=grassPresets[preset],t=new Set([...(spec?.traits??[]),...(spec?.tags??[])]);
 const measured=spec?.height??base.height;
 // Catalog height is the mature flowering plant; most leaf blades are shorter.
 const h=kind===C.grassPitch?.12:Math.max(.12,Math.min(.86,measured*(wet.has(kind)||zone==='tropical'?.73:.55)));
 return {...base,preset,height:h,seed:(spec?.name??preset).split('').reduce((n,c)=>Math.imul(n,31)+c.charCodeAt(0)|0,734),
   width:base.width*(t.has('fine')?.68:t.has('broad')||t.has('broad-leaf')?1.55:1),
   bend:t.has('upright')?.24:t.has('arching')?.9:base.bend,
   heads:t.has('plumes')||t.has('panicle')||t.has('seedheads')||t.has('spikes'),dryness:t.has('golden')?.6:base.dryness,
   silver:t.has('silver')||t.has('blue')||t.has('glaucous'),red:t.has('red')||t.has('purple')};
}
export function treegenGrassGeometry(p){
 let seed=p.seed>>>0;const r=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const pos=[],nor=[],color=[],uv=[],ids=[];
 const offsets=[[0,0],[.39,.18],[-.35,.27],[-.08,-.42],[.28,-.29],[-.42,-.19],[.04,.43]];
 const rows=2,blades=8;
 for(const [site,[x,z]] of offsets.entries()){const angle=r()*Math.PI*2,phase=r();
  for(let j=0;j<blades;j++){
   const a=angle+j*2.399963+r()*.39,dx=Math.cos(a),dz=Math.sin(a),outer=j/blades;
   const length=(p.height/.48)*(.68+r()*.64)*(1-outer**2*.52),width=p.width*(.55+r()*.48)*1.15;
   const bend=p.bend*(.28+.81*r()+.29*outer),twist=(r()-.5)*1.74,slant=r()*.16;
   const x0=x+dx*r()*.075,z0=z+dz*r()*.075,shade=.85+.3*r(),dry=Math.max(0,Math.min(1,p.dryness+(r()-.5)*.45));
   const start=pos.length/3;
   for(let row=0;row<=rows;row++){
    const f=row/rows,along=length*f*(slant+bend*f*.74)*.52,y=length*f*(1-bend*bend*f*f*.33);
    const half=width*(1-f**1.62)*(.68+.38*Math.sin(Math.PI*f)),side=a+twist*f,sx=-Math.sin(side),sz=Math.cos(side);
    const slope=.24+slant+1.48*bend*f,rise=1-.9*bend*bend*f*f;
    for(let col=0;col<(row===rows?1:2);col++){
     const h=row===rows?0:col*2-1;pos.push(x0+dx*along+sx*half*h,y,z0+dz*along+sz*half*h);
     const nx=-Math.cos(side)*rise-sx*h*.21,nz=-Math.sin(side)*rise-sz*h*.21,n=1/Math.hypot(nx,slope,nz);nor.push(nx*n,slope*n,nz*n);
     // Existing instance colour is sampled from the actual terrain. Use a
     // neutral linear-light multiplier and warm dry tips instead of tinting twice.
     const c=(.52+.58*Math.sqrt(f))*shade;color.push(c*(1+dry*f*.22+(p.red?.10:0)-(p.silver?.08:0)),c,c*(1-dry*f*.21+(p.silver?.20:0)));uv.push(phase,f);
    }
    if(row){const b=start+2*(row-1);ids.push(b,b+1,row===rows?pos.length/3-1:b+2);if(row<rows)ids.push(b+1,b+3,b+2);}
   }
  }
  // Taller catalog grasses with spikelets/plumes get tapered seed heads.
  if(p.heads&&site%3===0){const a=angle+1.7,dx=Math.cos(a),dz=Math.sin(a),h=p.height/.48*1.08,w=p.width*2.7;
   const start=pos.length/3;for(const [f,v] of [[0,0],[.75,-.13],[.75,.13],[.87,-1],[.87,1],[1,0]]){pos.push(x+dx*w*v+.09*f*f,h*f,z+dz*w*v);nor.push(0,1,0);color.push(.94,.88,.53);uv.push(phase,f);}ids.push(start,start+1,start+2,start+1,start+3,start+4,start+1,start+4,start+2,start+3,start+5,start+4);
  }
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setAttribute('color',new T.Float32BufferAttribute(color,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(ids);g.computeBoundingSphere();g.boundingSphere.radius+=.12;return g;
}
const {start,end}=treegenGrassRange;
function attachRange(material,near,wind=false,depth=false){
 const compile=material.onBeforeCompile,time={value:0};
 material.onBeforeCompile=function(shader,renderer){compile.call(this,shader,renderer);
  shader.uniforms.uBladeTime=time;
  shader.vertexShader='uniform float uBladeTime; varying float vBladeBlend;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   vec3 bladeRoot=(modelMatrix*instanceMatrix[3]).xyz;
   float bladeDistance=length(bladeRoot.xz-cameraPosition.xz)*.9144;
   vBladeBlend=smoothstep(${start}.,${end}.,bladeDistance);
   ${wind?'float phase=dot(bladeRoot.xz,vec2(1.5,.64)); float wave=sin(1.05*uBladeTime+phase); transformed.xz+=vec2(.022*wave,.012*wave)*uv.y*uv.y;':''}`);
  if(!depth)shader.fragmentShader='varying float vBladeBlend;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
    float bladeNoise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    if(${near?'bladeNoise<vBladeBlend':'bladeNoise>=vBladeBlend'})discard;
  `);
  if(near&&!depth)shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>','outgoingLight+=diffuseColor.rgb*.14;\n#include <opaque_fragment>');
 };
 material.customProgramCacheKey=()=>`treegen-grass-gentle-${near}-${wind}-${depth}`;
 material.userData.windTime=time;
 return material;
}
export function treegenCardTransition(material){return attachRange(material,false);}
export function treegenGrassMesh(spec,kind,zone,y,half=0){
 const p=grassProfile(spec,kind,zone,y),geo=treegenGrassGeometry(p);
 const mat=attachRange(new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,shadowSide:T.DoubleSide}),true,true);
 if(half)splitGrass(mat,{value:half});
 const mesh=new T.InstancedMesh(geo,mat,treegenGrassRange.capacity);mesh.name='TreeGen grass · '+(spec?.name??'regional');mesh.count=0;mesh.receiveShadow=true;
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.userData.grass=true;mesh.userData.treegenGrass=true;mesh.userData.ownMaterial=true;mesh.userData.shadowCategory='grass';
 // Grass shadows are optional; near blades cast, not the overlapping cards.
 mesh.userData.procDepth=()=>new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide});
 mesh.onBeforeRender=()=>{mat.userData.windTime.value=performance.now()*.001;};
 return mesh;
}
