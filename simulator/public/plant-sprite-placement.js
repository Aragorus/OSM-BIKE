import {embeddedRockBase} from './embedded-rock.js?v=ground-parallax-safe1';
import {boundedPlantHeight,plantWidth} from './plant-size.js?v=ground-parallax-safe1';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {TILE_SIZE} from './adt.js?v=river3';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {SpatialIndex} from './osm-index.js';
import {vegetationZone} from './osm-world.js?v=facade-paving1';
import {grassTint,groundGrassSampler} from './ground-grass.js?v=ground-parallax-safe1';
import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import {plantProfile,choosePlant,plantHash,spriteSiteKey,sproutDistances,plantTileLimit} from './plant-sprite-plan.js?v=ground-parallax-safe1';

const span=TILE_SIZE*M,step=5.5,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const forbidden=new Set([C.farm,C.vineyard,C.water,C.ocean,C.pool,C.paving,C.asphalt,C.ice,C.snow,C.salt,C.grassPitch,C.mud]);
function isGarden(t){return t?.landuse==='flowerbed'||t?.leisure==='garden'||t?.garden!==undefined&&t.garden!=='no';}
import {woodyMetadata} from './proctree-species-metadata.js';
import {extraVariant} from './proctree-extra-plan.js?v=ground-parallax-safe1';
import {plantSpriteColours} from './plant-sprite-colours.js';
const shrubFamilies=new Set(['leafy','willow','thorn','birch','dryshrub','oasisbush','sprig','flowerbush']);
const linear=c=>{const t=c/255;return t<=.04045?t/12.92:((t+.055)/1.055)**2.4;};
// The atlas includes green, yellow, and orange shrub species. Bring the most
// exaggerated baked hues toward a climate-appropriate olive tone, preserving
// each sprite's luminance, silhouette and detail.
export function shrubBalance(rgb,dry=false,amount=.65){
  if(!rgb)return [1,1,1];
  const a=rgb.map(linear),lum=.30*a[0]+.60*a[1]+.10*a[2];
  const b=(dry?[.99,1,.46]:[.78,1,.48]),scale=lum/(.30*b[0]+.60*b[1]+.10*b[2]);
  return b.map((v,i)=>1+amount*(clamp(v*scale/Math.max(.008,a[i]),.48,2.1)-1));
}
function filmGrass(g,plants,grid,sample){
  const source=grid.satellite?.rgb,col=new T.Color(),measured=new T.Color(),ground=new T.Color();
  for(let i=0;i<plants.length;i++){
    const p=plants[i],base=.93+.15*plantHash(p.x*3,p.z*3,13);
    col.setRGB(base,base,base);measured.copy(col);grassTint(measured,source,p.u,p.v);
    // Stronger satellite chroma for shrubs and other foliage, leaving floral
    // accents largely intact. A neutral/missing sample leaves the artwork alone.
    const shrub=shrubFamilies.has(p.family),strength=['rock','shore','debris','lichen','fungus'].includes(p.family)?.12:p.flower?.16:shrub?.80:1.24;
    if(shrub&&!p.flower){
      const balances=shrubBalance(plantSpriteColours[p.asset.page]?.[p.asset.layer],p.family==='dryshrub'||p.family==='sprig',p.family==='flowerbush'?.35:.65);
      col.r*=balances[0];col.g*=balances[1];col.b*=balances[2];
    }
    for(const c of ['r','g','b'])col[c]*=clamp(Math.pow(measured[c]/base,strength),.48,1.65);
    if(shrub&&sample){
      const kind=grid.cover?.[Math.min(255,Math.floor(p.v*256))*256+Math.min(255,Math.floor(p.u*256))];
      sample(p.u,p.v,kind,ground,p.y);
      const light=Math.max(.035,.3*ground.r+.6*ground.g+.1*ground.b);
      for(const c of ['r','g','b'])col[c]*=1+.18*(clamp(ground[c]/light,.65,1.4)-1);
    }
    g.setColorAt(i,col);
  }
  if(g.instanceColor)g.instanceColor.needsUpdate=true;
}
export function* buildFlora(root,grid,height,points,library,island=false,textures=null,woody3D=false){
  const e=grid.east*M,n=grid.north*M,profile={...plantProfile(grid,island),procPlants:typeof document!=='undefined'},groups=new Map(),replacements=new Map(),records=new Set();
  if(!grid.cover)return null;
  // Use inexpensive local bin queries in dense urban and wooded chunks.
  const gardens=(grid.vegetationZones??[]).filter(z=>isGarden(z.t));
  const eligible=[C.grass,C.wood,C.scrub,C.sand,C.wetland,C.swamp,C.saltmarsh,C.peat,C.orchard,C.heath,C.meadow,C.dune,C.reedbed,C.rock,C.gravel];
  if(profile.dry)eligible.push(0);
  if(gardens.length)eligible.push(C.urban,0);
  // Entirely paved, submerged or cultivated tiles need no scatter scan.
  if(!eligible.some(c=>grid.cover.includes(c))&&!points.some(p=>p[4]===8||p[4]===2&&p[3]<=1.95)){
    return {count:0,records:[],replacements,batches:[],activate(){},move(){},replaced(){return false;}};
  }
  const buildings=new SpatialIndex(24),existing=new SpatialIndex(10);
  for(const b of grid.buildingBounds??[])buildings.add(b,b);
  let indexed=0;for(const p of points){const [x,z,,,kind]=p,r=kind===2||kind===8||kind===5?1.1:.7;existing.add(p,[x-r,z-r,x+r,z+r]);if(++indexed%128===0)yield;}
  const at=(u,v)=>grid.cover[clamp(Math.floor(v*256),0,255)*256+clamp(Math.floor(u*256),0,255)];
  function nearbyWater(u,v){
    const i=Math.floor(u*256),j=Math.floor(v*256);let nearWater=false,coastal=false;
    for(const [a,b] of [[-2,0],[2,0],[0,-2],[0,2],[-1,-1],[1,1],[-5,0],[5,0],[0,-5],[0,5]]){
      const x=i+a,z=j+b;if(x<0||x>=256||z<0||z>=256)continue;
      const c=grid.cover[z*256+x];if(c===C.water)nearWater=true;if(c===C.ocean)coastal=true;
    }
    return {nearWater,coastal};
  }
  function context(x,z,y,u,v){
    const green=grid.satellite?.green?.[clamp(Math.floor(v*64),0,63)*64+clamp(Math.floor(u*64),0,63)]??-1;
    const beachMoisture=(grid.damp?.[clamp(Math.floor(v*256),0,255)*256+clamp(Math.floor(u*256),0,255)]??0)/255;
    return {elevation:y,green,beachMoisture,...nearbyWater(u,v),garden:gardens.length>0&&isGarden(vegetationZone(gardens,x,z))};
  }
  let count=0,solidCount=0;const localRecipes=new Set(),woodySites=[];
  function place(chosen,x,z,y,u,v,original=null){
    if(!chosen||count>=plantTileLimit)return;
    const {asset,family}=chosen,h=boundedPlantHeight(asset,family,original?clamp(original[3],chosen.height*.6,chosen.height*1.35):chosen.height);
    if(asset.solid&&solidCount>=75)return;
    if(asset.spec&&!localRecipes.has(asset.page)&&localRecipes.size>=16)return;
    if(asset.spec)localRecipes.add(asset.page);
    const w=plantWidth(asset,family,h),range=asset.solid?130:sproutDistances[h>2.2?'tall':h>.8?'shrub':'small'][1];
    const key=asset.page+'/'+(asset.solid?'0/0':Math.floor(u*2)+'/'+Math.floor(v*2));
    const list=groups.get(key)??[];list.push({...chosen,x,z,y,u,v,h,w,range});groups.set(key,list);count++;if(asset.solid)solidCount++;
    if(original)replacements.set(spriteSiteKey(original),asset.page);
  }
  // Replace inferred reeds in the TreeGen ride. Woody shrubs use the near
  // mesh/impostor engine; legacy callers retain the small-shrub cards.
  let i=0;
  for(const p of points){
    if(++i%64===0)yield;
    const [x,z,y,h,kind,inferred,,meta]=p;
    if(count>=900||!(kind===8||!woody3D&&kind===2&&h<=1.95)||inferred===false||meta?.mapped||meta?.species||plantHash(x*5,z*5,9)>.73)continue;
    const u=(e-x)/span,v=(n-z)/span;if(u<0||u>=1||v<0||v>=1||grid.blockGrass?.(u,v)||grid.clearTunnel&&!grid.clearTunnel(x,z,1))continue;
    let cover=at(u,v);if(forbidden.has(cover)||cover===C.urban)continue;
    if(cover===0)cover=kind===8?C.wetland:C.scrub;
    const info={...context(x,z,y,u,v),shrub:kind===2,reed:kind===8};
    place(choosePlant(cover,profile,x,z,info),x,z,y,u,v,p);
  }
  if(profile.procPlants){
    let attachments=0;
    for(const [x,z,y,h,kind,, ,meta] of points){
      if(attachments>=35||h<5||![0,1,6,9,10,11,12,14,17,18,19].includes(kind)||plantHash(x*3,z*3,98)>(profile.zone==='tropical'?.16:.025))continue;
      const u=(e-x)/span,v=(n-z)/span;if(u<0||v<0||u>=1||v>=1||at(u,v)!==C.wood||grid.blockGrass?.(u,v)||grid.clearTunnel&&!grid.clearTunnel(x,z,1))continue;
      const family=profile.zone==='tropical'&&plantHash(x,z,99)<.6?'epiphyte':'climber',info=context(x,z,y,u,v);
      const asset=extraVariant(family,profile,x,z,{...info,cover:C.wood});
      if(!asset||asset.solid)continue;
      const angle=plantHash(x,z,103)*Math.PI*2,offset=Math.max(.15,Math.min(.6,h*.025)),size=clamp(Number(asset.spec.height)||.5,.18,1.3);
      place({asset,family,height:size,flower:family==='epiphyte'},x+Math.cos(angle)*offset,z+Math.sin(angle)*offset,y+h*(.12+.16*plantHash(x,z,102)),u,v);
      attachments++;
    }
  }
  // Sparse additional accents along meadows, dunes, scrub and mapped gardens.
  // Deterministic jitter preserves patch positions across streaming reloads.
  for(let j=0;j<span&&count<plantTileLimit;j+=step){
    yield;
    for(let i=0;i<span&&count<plantTileLimit;i+=step){
      const x=e-i-step*plantHash(e-i,n-j,1),z=n-j-step*plantHash(e-i,n-j,2),u=(e-x)/span,v=(n-z)/span;
      if(u>=1||v>=1)continue;
      const cover=at(u,v);if(forbidden.has(cover)||cover===C.urban&&!gardens.length||cover===0&&!profile.dry&&!gardens.length)continue;
      const y=height(x,z);if(!Number.isFinite(y))continue;
      const info=context(x,z,y,u,v),chosen=choosePlant(cover,profile,x,z,info);if(!chosen)continue;
      const radius=chosen.asset.solid?1.8:clamp(plantWidth(chosen.asset,chosen.family,chosen.height)*.5,.20,1.3);
      if(grid.blockGrass?.(u,v)||grid.clearTunnel&&!grid.clearTunnel(x,z,radius)||existing.around([x,z],radius).length||grid.clearRoad&&!grid.clearRoad(x,z,radius+.4)||buildings.around([x,z],radius+.3).length)continue;
      if(Math.abs(height(x-.45,z)-height(x+.45,z))+Math.abs(height(x,z-.45)-height(x,z+.45))>1.05)continue;
      // Hand genuine shrub accents to the same woody renderer. Herbaceous
      // plants from the extra catalog remain cards, not miniature trees.
      const name=chosen.asset.spec?.name??chosen.asset.name,kind=woodyMetadata[name]?.kind;
      if(woody3D&&shrubFamilies.has(chosen.family)&&((kind==='shrub'||kind==='scrub')||!chosen.asset.spec&&chosen.family!=='leafy')){
        woodySites.push([x,z,y,chosen.height,2,true,false,kind==='shrub'||kind==='scrub'?{species:name}:undefined]);count++;continue;
      }
      place(chosen,x,z,y,u,v);
    }
  }
  const sample=groundGrassSampler(textures,grid,profile.dry),batches=[];
  for(const [key,sites] of groups){
    yield;
    const record=library.get(key.split('/')[0]);records.add(record);
    const solid=record.mode==='prop';
    const geometry=solid?record.geometry:new T.BufferGeometry();
    if(!solid){
      geometry.setAttribute('position',new T.Float32BufferAttribute([-.5,0,0,.5,0,0,-.5,1,0,.5,1,0,0,0,-.5,0,0,.5,0,1,-.5,0,1,.5],3));
      geometry.setAttribute('uv',new T.Float32BufferAttribute([0,1,1,1,0,0,1,0,0,1,1,1,0,0,1,0],2));
      geometry.setIndex([0,1,2,2,1,3,4,5,6,6,5,7]);geometry.computeVertexNormals();
    }
    const rect=new Float32Array(sites.length*4),layer=new Float32Array(sites.length),fade=new Float32Array(sites.length),start=new Float32Array(sites.length).fill(1e8);
    const mesh=new T.InstancedMesh(geometry,record.material,sites.length),obj=new T.Object3D();
    mesh.name='Flora '+record.name;mesh.userData.flora=true;mesh.userData.woodland=solid;mesh.receiveShadow=true;mesh.visible=false;
    mesh.bakeRecord=record;library.retain?.(record,mesh);
    let maxRange=0;
    function matrices(){
      // The async baker replaces placeholder geometry with actual bounds.
      // Recompute the embedded midpoint after baking so no stones float.
      const rock=solid&&record.spec?.kind==='rock';
      if(rock&&!geometry.boundingBox)geometry.computeBoundingBox();
      const bounds=rock?geometry.boundingBox:null;
      for(let j=0;j<sites.length;j++){
        const p=sites[j],y=bounds?embeddedRockBase(p.y,bounds.min.y,bounds.max.y,p.h):p.y-.025;
        obj.position.set(p.x,y,p.z);obj.rotation.y=plantHash(p.x*4,p.z*4,6)*Math.PI*2;
        if(solid){const scale=Math.min(p.h,3/Math.max(.15,record.aspect??1));obj.scale.set(scale,p.h,scale);}
        else {const w=record.dynamic&&record.ready?plantWidth(p.asset,p.family,p.h,record.aspect):p.w;obj.scale.set(w,p.h,w);}
        obj.updateMatrix();mesh.setMatrixAt(j,obj.matrix);rect.set(p.asset.uv,j*4);layer[j]=p.asset.layer;fade[j]=p.range;maxRange=Math.max(maxRange,p.range);
      }
      mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();mesh.computeBoundingBox();
    }
    matrices();
    if(!solid)for(const [name,arr,width] of [['floraRect',rect,4],['floraLayer',layer,1],['floraRange',fade,1],['floraStart',start,1]])geometry.setAttribute(name,new T.InstancedBufferAttribute(arr,width));
    filmGrass(mesh,sites,grid,sample);root.add(mesh);batches.push({mesh,record,sites,maxRange,matrices,solid,ready:record.ready});
  }
  const byName=new Map([...records].map(r=>[r.name,r]));
  let previousPhoto=grid.satellite?.rgb,lastX=Infinity,lastZ=Infinity,lastEnabled;
  return {count,records:[...records],replacements,batches,woodySites,activate(){for(const b of batches){if(!b.ready&&b.record.ready){b.matrices();b.ready=true;}const a=b.mesh.geometry.attributes.floraStart;if(a){a.array.fill(assetFadeClock.value);a.needsUpdate=true;}}},move(x,z,enabled=true){
    let arrived=false;
    for(const b of batches)if(!b.ready&&b.record.ready){
      b.matrices();b.ready=true;arrived=true;
      const a=b.mesh.geometry.attributes.floraStart;if(a){a.array.fill(assetFadeClock.value);a.needsUpdate=true;}
    }
    const photo=grid.satellite?.rgb,retint=photo!==previousPhoto;
    if(!arrived&&!retint&&lastEnabled===enabled&&(x-lastX)**2+(z-lastZ)**2<64)return;
    lastX=x;lastZ=z;lastEnabled=enabled;previousPhoto=photo;
    for(const {mesh,record,sites,maxRange} of batches){
      const box=mesh.boundingBox,dx=Math.max(0,box.min.x-x,x-box.max.x),dz=Math.max(0,box.min.z-z,z-box.max.z);
      mesh.visible=enabled&&record.ready&&dx*dx+dz*dz<(maxRange+10)**2;
      if(retint)filmGrass(mesh,sites,grid,sample);
    }
    return arrived;
  },replaced(p){const page=replacements.get(spriteSiteKey(p));return !!byName.get(page)?.ready;}};
}
