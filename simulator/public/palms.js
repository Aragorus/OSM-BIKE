import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {TILE_SIZE} from './adt.js?v=river3';
import {METRES_PER_WORLD_UNIT as M} from './units.js';

import {referenceFade} from './reference-vegetation.js?v=mapcache1';
import {vegetationClimate,zoneGrass} from './vegetation-zone.js';
import {grassTint} from './ground-grass.js?v=ground-parallax-safe1';

const span=TILE_SIZE*M;
const open=new Set([0,C.grass,C.urban,C.scrub,C.meadow,C.wood,C.soil]);
const water=new Set([C.ocean,C.water,C.pool]);

// Latitude, shelter, local vegetation and marine influence approximate
// growing conditions. No actual weather or species inventory is assumed.
export function palmChance(lat,y,kind,green,coast,fresh){
  const latitude=Math.abs(lat);
  if(!open.has(kind)||latitude>=44||y<1.2)return 0;
  const tropical=1-T.MathUtils.smoothstep(latitude,19,30);
  const ceiling=220+720*tropical;
  if(y>=ceiling)return 0;
  const warmth=(1-T.MathUtils.smoothstep(latitude,38,44))*
    (1-T.MathUtils.smoothstep(y,ceiling*.35,ceiling));
  const planted=kind===C.urban||kind===C.grass;
  if(!tropical&&!coast&&!(latitude<35&&fresh&&planted))return 0;
  if(kind===C.wood&&(!tropical||green<.32))return 0;
  if(kind===C.soil&&!(fresh&&latitude<33))return 0;
  if(green<.15&&!fresh&&!coast)return 0;
  if(!planted&&!tropical&&(!coast||green<.22))return 0;
  const base=planted?.108:kind===C.wood?.034:.041;
  return warmth*base*(.55+.93*tropical)*(coast?1.6:fresh?1.2:.69);
}

export function palmSites(grid,height,trees=[]){
  const {latitude,longitude,cover,land}=grid;
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>=44||!cover)return [];
  const east=grid.east*M,north=grid.north*M,sites=[];
  let state=Math.imul(Math.round(latitude*1e5),73856093)^Math.imul(Math.round(longitude*1e5),19349663);
  const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
  for(let j=0;j<12;j++)for(let i=0;i<12;i++){
    const u=(i+.13+.74*rand())/12,v=(j+.13+.74*rand())/12;
    const roll=rand(),size=rand(),yaw=rand()*6.283;
    const col=Math.floor(u*256),row=Math.floor(v*256),k=(row>>2)*64+(col>>2);
    const kind=cover[row*256+col];
    if(!open.has(kind)||!open.has(land[k]))continue;
    const x=east-u*span,z=north-v*span,y=height(x,z);
    if(y>=940||y<1.2)continue;
    let coast=false,fresh=false;
    for(let b=-14;b<=14;b++)for(let a=-14;a<=14;a++){
      if(a*a+b*b>196)continue;
      const t=(row>>2)+b,s=(col>>2)+a;
      if(t<0||s<0||t>=64||s>=64)continue;
      const code=land[t*64+s];
      if(code===C.ocean)coast=true;
      if(code===C.water&&a*a+b*b<81)fresh=true;
    }
    const green=grid.satellite?.green[k]??-1;
    if(roll>=palmChance(latitude,y,kind,green,coast,fresh))continue;
    if(grid.blockGrass?.(u,v)||grid.clearRoad&&!grid.clearRoad(x,z))continue;
    if(grid.buildingBounds?.some(([l,d,r,t])=>x>=l-4&&x<=r+4&&z>=d-4&&z<=t+4))continue;
    if(trees.some(([a,b,,h])=>(x-a)**2+(z-b)**2<(h>4?5:1.5)**2))continue;
    let clear=true;
    for(const [a,b] of [[2,0],[-2,0],[0,2],[0,-2],[1,1],[-1,1],[1,-1],[-1,-1]]){
      if(water.has(cover[(row+b)*256+col+a])||Math.abs(height(x+a*span/256,z+b*span/256)-y)>1.15){clear=false;break;}
    }
    if(!clear)continue;
    const tropical=Math.abs(latitude)<26&&green>.2;
    sites.push({x,y,z,yaw,tropical,h:(tropical?9:7)+size*(tropical?7:5)});
  }
  return sites;
}

// Date, coconut and fan palms have different trunks and crown habits.
// Arched midribs carry swept, split leaflets in alternating shades.
export function palmGeometry(tropical,fan=false,near=true){
  const pos=[],rgb=[],woody=[];
  function tri(a,b,c,color,stem=0){
    woody.push(stem,stem,stem);
    pos.push(...a,...b,...c);
    for(let i=0;i<3;i++)rgb.push(...color);
  }
  const bend=fan?.013:tropical?.116:.026;
  const rows=near?22:5,sides=near?9:5,crown=fan?.82:tropical?.8:.735;
  function stem(i,k){
    const t=i/rows,r=(fan?.022:tropical?.017:.033)*
      (1.13-.27*t+.52*Math.exp(-t*18)+.30*t**9+(near?.096*(i%2):0));
    const a=2*Math.PI*k/sides;
    return [bend*t*t+r*Math.cos(a),-.055+t*(crown+.061),r*Math.sin(a)];
  }
  for(let i=0;i<rows;i++)for(let k=0;k<sides;k++){
    const a=stem(i,k),b=stem(i,k+1),c=stem(i+1,k),d=stem(i+1,k+1);
    const bark=i%2?[.27,.18,.099]:[.185,.115,.068];
    tri(a,b,c,bark,1);tri(b,d,c,bark,1);
  }
  const count=near?(fan?23:tropical?17:29):12;
  for(let i=0;i<count;i++){
    const a=i*2.39996+.19*Math.sin(i*53),x=Math.cos(a),z=Math.sin(a),q=i/(count-1);
    const length=(fan?.21:tropical?.39:.345)*(.29+.71*Math.sin(q*2.71))*(1+.11*Math.cos(i*29));
    const at=(t,w=0,drop=0)=>[bend+x*t*length-z*w,
      crown+t*((fan?.23:.36)-.29*q)-t*t*((fan?.044:.12)+.14*q)-drop,z*t*length+x*w];
    const leaf=q>.9?[.21,.15,.046]:[.096-.054*q,.26-.14*q,.063+.012*q];
    const shade=leaf.map(c=>c*.72);
    if(fan){
      tri(at(0,-.006),at(0,.006),at(.68),shade);
      const n=near?12:5;
      const tip=(k,split)=>{const u=(k/n-.5)*2;
        return at(1-.17*u*u+(split?.13:0),u*.078,.044*u*u+(k%2?.014:0)+.03*q);};
      for(let j=0;j<n;j++)tri(at(.53),tip(j,false),tip(j+1,true),j%2?shade:leaf);
    }else{
      const n=near?10:4;
      for(let j=0;j<n;j++){
        const t=j/n,f=(j+1)/n;
        for(const side of [-1,1]){
          const spread=(.014+.052*Math.sin(Math.PI*t))*side;
          const tip=at(t+.165,spread,Math.abs(spread)*(.57+.36*q));
          const tone=side>0?leaf:shade;
          tri(at(t,-.004*side),at(f,.004*side),tip,tone);
          if(near)tri(at(f,.004*side),at(f+.14,spread*.87,Math.abs(spread)*.53),tip,tone);
        }
      }
    }
  }
    const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.setAttribute('woody',new T.Float32BufferAttribute(woody,1));
  geo.computeVertexNormals();
  return geo;
}

export function placedPalms(grid,height,trees,mapped=[]){
  const valid=mapped.filter(p=>!grid.clearRoad||grid.clearRoad(p.x,p.z,p.meta?.surveyed ? .2 : 3)).map(p=>({...p,y:height(p.x,p.z),yaw:(p.yaw%6.283+6.283)%6.283,tropical:p.tropical||Math.abs(grid.latitude??40)<25}));
  const sites=palmSites(grid,height,trees).filter(p=>!valid.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<5)).concat(valid);
  return sites;
}

export function addPalms(group,grid,height,trees,streamSites=[],mapped=[],sites=placedPalms(grid,height,trees,mapped)){
  const climate=vegetationClimate(grid.latitude,grid.longitude);
  const tropical=climate==='tropical';
  if(sites.length){
    const points=sites;
    const mesh=new T.InstancedMesh(palmGeometry(tropical),
      new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),points.length);
    referenceFade(mesh.geometry,mesh.material,points.length,[300,450]);
    mesh.name=tropical?'Lowland palms':'Date palms';
    mesh.userData.ownMaterial=true;
    mesh.userData.palm=true;
    mesh.userData.shadowCategory='tree';
    mesh.receiveShadow=true;
    const matrix=new T.Matrix4();
    points.forEach(({x,y,z,h,yaw},i)=>{
      const tint=grassTint(new T.Color(.95+.15*Math.sin(yaw),.95+.13*Math.cos(yaw),1),grid.satellite?.rgb,(grid.east*M-x)/span,(grid.north*M-z)/span);
      streamSites.push({x,y,z,h,yaw,file:zoneGrass(climate).palm,tint:tint.toArray(),id:`osm-palm-${grid.east}-${grid.north}-${tropical}-${i}`,mesh,index:i,band:[300,450]});
      matrix.makeRotationY(yaw).scale(new T.Vector3(h,h,h)).setPosition(x,y,z);
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,tint);
    });
    group.add(mesh);
  }
  return sites.length;
}
