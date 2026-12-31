import {SpatialIndex} from './osm-index.js';
import {boundsOf} from './osm-detail.js?v=building-gen1';
import {buildingIdentity} from './building-generator.js?v=shore-path1';
import {inside} from './osm-detail.js?v=building-gen1';
import {TILE_SIZE} from './adt.js?v=river3';
import {METRES_PER_WORLD_UNIT as M} from './units.js';

// Architectural zones blend into adjoining regions. These are geographic
// style rules, not political boundary polygons or a building survey.
const palettes={
  mallorca:[['#d8c5a5','#c6ad8d','#e9dfcc','#eee8da','#bba58c','#e0c49a','#cfaa75'],['#ad6142','#96503a','#bd7752','#c38660','#a66b4c','#8f5542']],
  alpine:[['#f0e9d8','#e4d7c6','#c5b5a2','#f4e5b5','#d6c6a9','#a58b73','#ccb7a3'],['#59463b','#726059','#8b493b','#4a4948','#99705a','#69483b']],
  greece:[['#f1ede5','#e7e1d3','#e6d5aa','#faf4e9','#d5c7b5'],['#a65b40','#b97351','#737a80','#778a99','#e3ded4']],
  denmark:[['#a7563b','#bfa264','#d5b66e','#ece9df','#994c39','#c59169','#d2cfc0'],['#9b4d37','#a45a40','#3d4143','#595752','#666a68']],
  northGermany:[['#a35842','#b36a4e','#d1b78e','#e9e3d6','#cfc8ba','#c5ad84'],['#984e39','#b45c43','#4b4d4e','#67645d','#795347']],
  iberia:[['#f1e9d9','#e4d3b9','#d5b38a','#eee4ce','#d3c3a9','#c9a174'],['#ac583c','#bd704b','#98553c','#7e5141','#b78968']],
  mediterranean:[['#e7d8c1','#d8c3a6','#f0e7d6','#caa589','#d7af80','#c9c1ad'],['#ad5d41','#ba754f','#956047','#95523d','#7d7065']],
  centralEurope:[['#e9dfce','#d8c8af','#c7bca9','#e5d7b6','#c6a28d','#b0ada3'],['#9d573e','#b16344','#5b5652','#6e6c65','#794b3e']],
  nordic:[['#a85e49','#d3b57d','#e9e6da','#b8a89b','#999b85','#d9c7af'],['#9c503b','#4b4945','#696964','#805d4f']],
  northAmerica:[['#e4ded1','#c4c6bf','#b7ab96','#d4c7af','#ac7562','#d0d4cc'],['#55534f','#79766f','#867564','#53585a','#a46148']],
  dry:[['#e1c4a0','#d3b58f','#e9d4b8','#c9a884','#d6aa82','#eee1d0'],['#ba8d70','#a66e54','#a59a89','#b6aa95','#8b6050']],
  tropical:[['#e5d9c5','#d5c7b4','#c0c6b8','#dbc1a5','#e2e2d7','#cbaf85'],['#a96049','#c28c73','#777f7c','#a5aaa7','#936c56']],
  eastAsia:[['#dbd9cd','#c9c8c0','#dfd1bd','#b6b2a9','#d5d4ce'],['#535c62','#686a66','#a45c49','#80776d','#a3a29b']],
  temperate:[['#d6c7b1','#e8e1d3','#c8bcaa','#c3b19f','#bfa68d','#d5d0c3'],['#76564a','#975c46','#69645e','#4e5353','#a2795c']]
};
export function architectureRegion(lat,lon,island=false){
  if(!Number.isFinite(lat)||!Number.isFinite(lon))return island?'mallorca':'alpine';
  if(lat>=39&&lat<=40.1&&lon>=2.1&&lon<=3.6)return 'mallorca';
  if(lat>=43.6&&lat<=48.6&&lon>=5.2&&lon<=16.7)return 'alpine';
  if(lat>=34.6&&lat<=42&&lon>=19&&lon<=30)return 'greece';
  if(lat>=54.5&&lat<=57.9&&lon>=8&&lon<=15.3)return 'denmark';
  if(lat>=51&&lat<55.1&&lon>=5&&lon<=15.4)return 'northGermany';
  if(lat>=35.8&&lat<=43.9&&lon>=-10&&lon<=3.3)return 'iberia';
  if(lat>=36&&lat<=45.8&&lon>=3&&lon<=36)return 'mediterranean';
  if(lat>=47&&lat<=54.5&&lon>=-5&&lon<=32)return 'centralEurope';
  if(lat>=54&&lat<=72&&lon>=-25&&lon<=35)return 'nordic';
  if(lat>=25&&lat<=65&&lon>=-168&&lon<=-52)return 'northAmerica';
  if(lat>=22&&lat<=52&&lon>=95&&lon<=150)return 'eastAsia';
  if(Math.abs(lat)<=34&&((lon>=-18&&lon<=65&&lat>=14)||(lon>=-125&&lon<=-98&&lat>=18)||(lon>=110&&lon<=155&&lat< -16)))return 'dry';
  return Math.abs(lat)<25?'tropical':'temperate';
}
const materials={brick:'#a36b54',stone:'#b5b0a1',concrete:'#b6b5b0',cement:'#bcbbae',wood:'#83644d',timber:'#8f6c4a',plaster:'#e3d6c1',stucco:'#e3d6c1',glass:'#6b8c96',metal:'#87929a',steel:'#8e969c',sandstone:'#c1a17f',limestone:'#d8cfbd',adobe:'#c29b70',tiles:'#a4553a',roof_tiles:'#a4553a',slate:'#49545e',copper:'#688b7c',thatch:'#a58b50',asphalt:'#68696b',tar_paper:'#4c4c4c'};
const named={white:'#efeee8',black:'#393b3b',red:'#a94435',brown:'#825745',grey:'#929292',gray:'#929292',green:'#637b63',blue:'#7b9fbb',yellow:'#e1c66c',orange:'#c48f58',beige:'#d2c2a8',cream:'#ece1bc',silver:'#a9b0b3',maroon:'#6c3933'};
export function mappedColour(value,material){
  const s=String(value??'').trim().toLowerCase();
  if(/^#?[0-9a-f]{6}$/.test(s))return '#'+s.replace('#','');
  if(/^#[0-9a-f]{3}$/.test(s))return '#'+[...s.slice(1)].map(c=>c+c).join('');
  return named[s]??materials[material];
}
const hash=(n,salt)=>{let seed=2166136261;for(const c of String(n))seed=Math.imul(seed^c.charCodeAt(0),16777619);let x=(Math.imul(seed,0x9e3779b1)^salt)>>>0;x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return (x^(x>>>16))>>>0;};
const hex=arr=>'#'+arr.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
const rgb=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16));
function edgeDistance(p,a,b){
  const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz);
}
// Only large roof interiors are trustworthy at the current coarse satellite
// resolution. Exclude vegetation, deep shadow, and mixed edge pixels.
export function roofPhoto(h,grid){
  const data=grid?.satellite?.rgb,p=h.p;
  if(!data||!p?.length)return null;
  const span=TILE_SIZE*M,step=span/64,e=grid.east*M,n=grid.north*M;
  const x=p.map(q=>q[0]),z=p.map(q=>q[1]),samples=[],accepted=[];
  const spacing=Math.max(step,grid.satellite.resolution??step),margin=Math.max(step*1.15,spacing*1.25);
  for(let j=Math.max(0,Math.floor((n-Math.max(...z))/step));j<=Math.min(63,Math.floor((n-Math.min(...z))/step));j++)
    for(let i=Math.max(0,Math.floor((e-Math.max(...x))/step));i<=Math.min(63,Math.floor((e-Math.min(...x))/step));i++){
      const q=[e-(i+.5)*step,n-(j+.5)*step],k=4*((j+1)*66+i+1);
      const c=[data[k],data[k+1],data[k+2]],ave=c.reduce((a,b)=>a+b)/3;
      if(!data[k+3]||data[k+3]>35||ave<48||ave>221||!inside(q,p)||h.holes?.some(r=>inside(q,r)))continue;
      if([p,...h.holes??[]].some(r=>r.some((a,k)=>edgeDistance(q,a,r[(k+1)%r.length])<margin)))continue;
      if(accepted.some(a=>Math.hypot(q[0]-a[0],q[1]-a[1])<spacing))continue;
      accepted.push(q);
      samples.push(c);
    }
  if(samples.length<4)return null;
  const median=[0,1,2].map(c=>samples.map(s=>s[c]).sort((a,b)=>a-b)[samples.length>>1]);
  if(samples.filter(s=>s.every((v,c)=>Math.abs(v-median[c])<38)).length/samples.length<.75)return null;
  return median;
}
export function buildingColours(h,grid={},island=false){
  const region=architectureRegion(grid.latitude,grid.longitude,island),[walls,roofs]=palettes[region],id=buildingIdentity(h);
  const k=h.kind??'house',industrial=['warehouse','industrial','commercial','garage','garages','retail','shed'].includes(k);
  const wp=industrial?['#bcbab2','#c9c7bd','#9c9b95','#d4d1c7']:walls;
  const rp=industrial?['#777875','#989a96','#585e60','#aaa9a1']:roofs;
  const paletteWall=h.design?.wallColour??wp[hash(id,47)%wp.length];
  // Mapped colours are authoritative. Material-only tags choose the family,
  // not a single colour for every house. Stable per-building warm/cool and
  // lightness variation avoids changes when a tile is rebuilt.
  const explicit=mappedColour(h.wallColor),material=mappedColour(undefined,h.wallMaterial);
  const italy=h.design?.family==='italian';
  const blend=/plaster|stucco|concrete|cement/.test(h.wallMaterial??'')?(italy?.90:.65):(italy?.48:.30);
  const base=material?rgb(material).map((v,c)=>v*(1-blend)+rgb(paletteWall)[c]*blend):rgb(paletteWall);
  const brightness=(italy?.88:.90)+(hash(id,823)%1001)/1000*(italy?.24:.20),warmth=(hash(id,421)%1001/1000-.5)*(italy?22:16);
  const wall=explicit??h.facadeColour??hex(base.map((v,c)=>v*brightness+warmth*(1-c)));
  let roof=mappedColour(h.roofColor);
  const roofMaterial=mappedColour(undefined,h.roofMaterial);
  if(!roof&&roofMaterial)roof=h.facadeRoofColour??roofMaterial;
  if(!roof){
    const original=h.design?.roofColour??(k==='church'?'#465756':rp[hash(id,613)%rp.length]),fallback=h.facadeRoofColour??hex(rgb(original).map((v,c)=>v*(.91+(hash(id,717)%1001)/1000*.18)+(hash(id,636)%1001/1000-.5)*8*(1-c))),photo=roofPhoto(h,grid);
    // Blend photo-derived colour conservatively against the local palette:
    // coarse imagery can contain shading and neighbouring surfaces.
    roof=photo?hex(rgb(fallback).map((v,c)=>v*.35+photo[c]*.65)):fallback;
  }
  return {wall,roof,region};
}

// Local contrast is a bounded colour choice, not a random replacement of
// the regional style. Work in a stable order and keep parts of one building
// together. Mapped colours are fixed neighbours, never recoloured.
function localBuildingColours(houses,grid={},island=false,roof=false){
 const index=new SpatialIndex(30),chosen=new Map(),output=new Map(),colourGrid={...grid,satellite:null};
 const rows=houses.filter(h=>h.p?.length>=3).map(h=>({h,key:buildingIdentity(h),bounds:h.bounds??boundsOf(h.p)}));
 const mapped=h=>mappedColour(roof?h.roofColor:h.wallColor),override=h=>roof?h.facadeRoofColour:h.facadeColour;
 const fixed=r=>Boolean(mapped(r.h)||override(r.h));
 if(rows.every(fixed)){for(const {h} of rows)output.set(h,mapped(h)??override(h));return output;}
 rows.sort((a,b)=>Number(fixed(b))-Number(fixed(a))||a.key.localeCompare(b.key)||a.bounds[0]-b.bounds[0]||a.bounds[1]-b.bounds[1]);
 const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
 for(const {h,key,bounds} of rows){
   const base=buildingColours(h,colourGrid,island)[roof?'roof':'wall'];
   let colour=chosen.get(key)??base;
   if(!chosen.has(key)&&!mapped(h)&&!override(h)){
     const [l,b,r,t]=bounds,near=index.query(l-16,b-16,r+16,t+16).filter(q=>q.key!==key).map(q=>q.rgb);
     if(near.length){
       const target=rgb(base),contrast=c=>Math.min(...near.map(n=>distance(rgb(c),n)));
       const minimum=roof?18:26;
       if(contrast(colour)<minimum){
         const sign=hash(key,973)%2?1:-1;
         const variants=[base,...[sign,-sign].flatMap(d=>(roof?[.07,.12,.17]:[.105,.18,.245]).flatMap(amount=>[-1,1].map(warm=>hex(target.map((v,i)=>v+d*255*amount+warm*(1-i)*11)))))];
         colour=variants.find(c=>contrast(c)>=minimum)??variants.reduce((a,b)=>contrast(b)>contrast(a)?b:a,base);
       }
     }
   }
   if(!chosen.has(key))chosen.set(key,colour);
   index.add({key,rgb:rgb(colour)},bounds);output.set(h,colour);
 }
 return output;
}

export const localFacadeColours=(houses,grid,island)=>localBuildingColours(houses,grid,island,false);
export const localRoofColours=(houses,grid,island)=>localBuildingColours(houses,grid,island,true);
