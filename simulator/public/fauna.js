import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {GLTFLoader} from './vendor/GLTFLoader.js?v=0.1.0-alpha.3-outland';
import {cloneSkinned} from './cyclist.js?v=ride-balance1';
import {TILE_SIZE} from './adt.js?v=river3';
import {gridHeight} from './dolomites-grid.js?v=graded1';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {liquidAt,liquidKind} from './liquids.js?v=river3';
import {chooseFauna,habitatAllows} from './fauna-habitats.js?v=fauna4';
import {faunaClips,animalMotion,advanceAnimalMotion,advanceOriginalAnimalMotion,fallbackAnimalPose,angleToward,riderHitsAnimal} from './fauna-motion.js?v=fauna4';
const TAU=Math.PI*2,LAND_RADIUS=300/M,MAX_CACHE=12;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const hash=(a,b)=>((Math.imul(a,73856093)^Math.imul(b,19349663))>>>0)||1;
function random(seed){let n=seed;return()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}
function coverAt(grid,x,z){
  const u=(grid.east-x)/TILE_SIZE,v=(grid.north-z)/TILE_SIZE;
  if(u<0||u>=1||v<0||v>=1)return 0;
  const coarse=grid.cover?.length!==256**2,side=coarse?64:256,land=coarse?grid.land:grid.cover;
  return land?.[Math.floor(v*side)*side+Math.floor(u*side)]??0;
}
function inside(x,z,rings){
  let within=false;
  for(const ring of rings??[])for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[i],[c,d]=ring[j];
    if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)within=!within;
  }
  return within;
}
function closeBounds(b,x,z,margin){return b&&x>=b[0]-margin&&x<=b[2]+margin&&z>=b[1]-margin&&z<=b[3]+margin;}
function clearRoad(tile,x,z,r=3){
  const g=tile.data.grid;
  if(g.clearRoad)return g.clearRoad(x*M,z*M,r);
  // Prepared route tiles use the same local segment coordinates.
  const a=g.east-x,b=g.north-z;
  return !(tile.segments??[]).some(([u,v,w,q,width])=>{
    const dx=w-u,dz=q-v,t=clamp(((a-u)*dx+(b-v)*dz)/(dx*dx+dz*dz||1),0,1);
    return Math.hypot(a-u-t*dx,b-v-t*dz)<(width??3)/2+r/M;
  });
}
function sampleTree(tile,x,z){
  let best=null,dist=9;
  for(const t of tile.data.scenery?.trees??[]){
    const d=Math.hypot(x*M-t[0],z*M-t[1]);
    if(d<dist&&t[2]>=5){best=t;dist=d;}
  }
  return best;
}
export function faunaSite(tile,x,z,geolocate,seekTree=true){
  const g=tile.data.grid,cover=coverAt(g,x,z);
  if(!cover||[C.pool,C.ice,C.snow,C.paving,C.asphalt,C.farm,C.vineyard,C.quarry,C.salt,C.grassPitch].includes(cover))return null;
  const y=gridHeight(g,x,z);
  if(!Number.isFinite(y))return null;
  const oceanSurface=cover===C.ocean;
  if(!oceanSurface&&!clearRoad(tile,x,z))return null;
  const metresX=x*M,metresZ=z*M;
  const bounds=g.buildingBounds??(tile.data.scenery?.houses??[]).map(h=>h.bounds);
  if(!oceanSurface&&bounds.some(b=>closeBounds(b,metresX,metresZ,2.5)))return null;
  const nearBuildings=bounds.some(b=>closeBounds(b,metresX,metresZ,32));
  const reach=2/M;
  const neighbor=[gridHeight(g,x-reach,z),gridHeight(g,x+reach,z),gridHeight(g,x,z-reach),gridHeight(g,x,z+reach)];
  if(neighbor.some(v=>!Number.isFinite(v)))return null;
  const slope=Math.max(Math.abs(neighbor[0]-neighbor[1]),Math.abs(neighbor[2]-neighbor[3]))/(2*reach);
  const liquid=liquidAt(tile.data.liquids,x,z);
  if(!oceanSurface&&liquid&&liquid.height>y+.06/M)return null;
  let fresh=false,ocean=false;
  for(const r of [7,18,34])for(let i=0;i<8;i++){
    const a=TAU*i/8,code=coverAt(g,x+Math.cos(a)*r/M,z+Math.sin(a)*r/M);
    fresh||=code===C.water;ocean||=code===C.ocean;
  }
  // Wetland mapping is adequate evidence of a freshwater margin.
  fresh ||= [C.wetland,C.reedbed,C.swamp,C.peat].includes(cover)&&!ocean;
  const pastures=g.faunaPastures??[];
  const p=pastures.find(p=>closeBounds(p.bounds,metresX,metresZ,0)&&inside(metresX,metresZ,p.rings));
  const tree=seekTree&&cover===C.wood?sampleTree(tile,x,z):null;
  const [lat,lon]=geolocate(x,z);
  if(!Number.isFinite(lat)||!Number.isFinite(lon))return null;
  return {x,z,y,cover,lat,lon,height:oceanSurface?0:y*M,slope:oceanSurface?0:slope,nearBuildings,fresh,ocean,tree,pasture:!!p,livestock:p?.livestock,
    oceanSurface:oceanSurface?{height:liquid&&liquidKind(liquid.type)==='ocean'?liquid.height:0}:null};
}
export function faunaCandidates(tile,geolocate,definitions,available=null){
  const g=tile.data.grid,best=[],[lat,lon]=geolocate(g.east-TILE_SIZE/2,g.north-TILE_SIZE/2);
  if(!Number.isFinite(lat)||!Number.isFinite(lon))return best;
  const rand=random(hash(Math.round(lat*10000),Math.round(lon*10000)));
  // Ten-by-ten stratified placement, maximum four groups in a 488 m tile.
  // Sort by random priority rather than preferring one edge of the tile.
  const cells=Array.from({length:100},(_,i)=>({i,priority:rand()})).sort((a,b)=>a.priority-b.priority);
  let groups=0;
  for(const {i} of cells){
    const x=g.east-(i%10+.18+rand()*.64)*TILE_SIZE/10,z=g.north-(Math.floor(i/10)+.18+rand()*.64)*TILE_SIZE/10;
    const site=faunaSite(tile,x,z,geolocate);
    if(!site)continue;
    // Leave room between herds. Ocean creatures additionally require a mapped sea.
    if(best.some(a=>Math.hypot(a.x-x,a.z-z)<38/M))continue;
    const d=chooseFauna(site,rand,definitions);
    if(!d)continue;
    const count=d.group[0]+Math.floor(rand()*(d.group[1]-d.group[0]+1));
    let actual=0;
    for(let n=0;n<count;n++){
      const a=rand()*TAU,r=n?2+rand()*7:0;
      const member=n?faunaSite(tile,x+Math.cos(a)*r/M,z+Math.sin(a)*r/M,geolocate):site;
      if(!member||!habitatAllows(d,member))continue;
      const tree=d.mode==='tree'?sampleTree(tile,member.x,member.z):null;
      if(d.mode==='tree'&&!tree)continue;
      const variants=available?d.models.filter(m=>available.has(m)):d.models;
      if(!variants.length)continue;
      const model=variants[Math.floor(rand()*variants.length)];
      const spawn=tree?{x:tree[0]/M,z:tree[1]/M,y:gridHeight(g,tree[0]/M,tree[1]/M)+tree[2]*.55/M}:member;
      best.push({...spawn,site:member,id:[Math.round(g.east),Math.round(g.north),i,n].join('/'),species:d,model,scale:.88+rand()*.24,yaw:rand()*TAU,phase:rand()*TAU,seed:Math.floor(rand()*2**32),tile});
      actual++;
    }
    if(actual&&++groups>=4)break;
  }
  return best;
}
function disposeTemplate(root){
  const geometries=new Set(),materials=new Set(),textures=new Set(),skeletons=new Set();
  root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.skeleton)skeletons.add(o.skeleton);
    for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){
      materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);
    }});
  for(const list of [skeletons,geometries,materials,textures])for(const x of list)x.dispose?.();
}
// Reused GLTF geometry/textures, independently cloned skeletons only for
// active animals. No per-tile downloads, and no render-distance extension.
export class MapFauna{
 constructor(scene,origin,changed=()=>{}){
  Object.assign(this,{scene,origin,changed});this.root=new T.Group();this.root.name='OSM fauna';scene.add(this.root);
  this.cache=new Map();this.live=new Map();this.candidates=new WeakMap();this.failed=new Set();this.pending=0;this.next=0;this.epoch=0;this.loader=new GLTFLoader();this.disposed=false;this.inventory=null;this.inventoryPromise=null;this.dead=new Map();this.lastRider=null;this.active=false;
 }
 clear(){
  this.epoch++;this.dead.clear();this.lastRider=null;this.active=false;for(const a of this.live.values())this.remove(a);this.live.clear();this.candidates=new WeakMap();this.next=0;this.root.visible=false;
  for(const [name,e] of this.cache){if(e.template)disposeTemplate(e.template.scene);this.cache.delete(name);}
 }
 dispose(){this.clear();this.disposed=true;this.root.removeFromParent();}
 remove(a){a.mixer?.stopAllAction();a.mixer?.uncacheRoot(a.model);a.root.removeFromParent();a.model.traverse(o=>{if(o.isSkinnedMesh)o.skeleton?.dispose();});if(a.entry)a.entry.users--;}
 prune(){
  for(const [name,e] of this.cache)if(this.cache.size>=MAX_CACHE&&e.template&&!e.users){disposeTemplate(e.template.scene);this.cache.delete(name);}
 }
 request(row){
  const name=row.model,found=this.cache.get(name);
  if(!this.inventory?.has(name))return null;
  if(found)return found.template??null;
  if(this.failed.has(name)||this.pending>=2)return null;
  this.prune();if(this.cache.size>=MAX_CACHE)return null;
  const e={users:0,template:null},epoch=this.epoch;this.cache.set(name,e);this.pending++;
  const url=new URL('./assets/fauna/'+encodeURIComponent(name)+'.glb?v=fauna4',import.meta.url);
  this.loader.loadAsync(url.href).then(gltf=>{
    if(this.disposed||epoch!==this.epoch||this.cache.get(name)!==e){disposeTemplate(gltf.scene);return;}
    gltf.scene.updateMatrixWorld(true);
    const bounds=new T.Box3().setFromObject(gltf.scene,true),size=bounds.getSize(new T.Vector3());
    if(!Number.isFinite(size.x+size.y+size.z)||size.length()<.001){disposeTemplate(gltf.scene);throw Error('Invalid fauna bounds');}
    gltf.bounds=bounds;gltf.size=size;gltf.clips=faunaClips(gltf.animations);
    // Idle pose may tuck a bird's wings and change its foot position.
    // Measure it once; keep the wingspan from the original mesh for scale.
    if(gltf.clips.idle){
      const measure=new T.AnimationMixer(gltf.scene);
      measure.clipAction(gltf.clips.idle).play();measure.update(0);
      gltf.scene.updateMatrixWorld(true);
      const grounded=new T.Box3().setFromObject(gltf.scene,true);
      if(Number.isFinite(grounded.min.y))gltf.idleBounds=grounded;
      measure.stopAllAction();measure.uncacheRoot(gltf.scene);gltf.scene.updateMatrixWorld(true);
    }
    // A handful of supplied GLBs have no texture or material. A muted
    // species-specific solid colour is a temporary stand-in, not baked art.
    gltf.scene.traverse(o=>{
      if(!o.isMesh)return;
      for(const m of Array.isArray(o.material)?o.material:[o.material]){
        if(!m)continue;
        if(!m.map&&row.species.color!==undefined){m.color?.setHex(row.species.color);m.roughness=1;m.metalness=0;}
        if(m.map)m.map.anisotropy=2;
      }
    });
    e.template=gltf;this.next=0;
  }).catch(()=>{if(epoch===this.epoch){this.cache.delete(name);this.failed.add(name);}}).finally(()=>{this.pending--;});
  return null;
 }
 create(row,gltf){
  const d=row.species,entry=this.cache.get(row.model),model=cloneSkinned(gltf.scene),root=new T.Group(),pivot=new T.Group();
  const b=gltf.bounds,span=d.dimension==='length'?gltf.size.x:d.dimension==='span'?Math.max(gltf.size.x,gltf.size.z):gltf.size.y;
  const scale=d.size*row.scale/Math.max(.001,span)/M;
  pivot.scale.setScalar(scale);const center=b.getCenter(new T.Vector3());
  model.position.sub(new T.Vector3(center.x,['soar','water','flutter'].includes(d.mode)?center.y:(gltf.idleBounds??b).min.y,center.z));
  pivot.add(model);root.add(pivot);root.rotation.y=row.yaw;root.name=d.id;
  model.traverse(o=>{if(o.isMesh){o.castShadow=d.size>.55&&d.mode==='ground';o.receiveShadow=true;}});
  const clips=gltf.clips??faunaClips(gltf.animations),mixer=Object.values(clips).some(Boolean)?new T.AnimationMixer(model):null;
  const a={row,model,root,pivot,scale,entry,mixer,clips,action:null,role:null,clock:0,age:0,deathAge:null,
    motion:animalMotion(row,['ground','flutter','water'].includes(d.mode))};
  entry.users++;this.root.add(root);
  this.play(a,['soar','flutter'].includes(d.mode)?'fly':d.mode==='water'?'swim':'idle',true);
  this.place(a,0,null);this.changed();return a;
 }
 play(a,role,randomPhase=false){
  if(a.role===role)return;
  a.role=role;const clip=a.clips[role];
  if(!clip||!a.mixer){a.action?.fadeOut(.15);a.action=null;return;}
  const next=a.mixer.clipAction(clip).reset();
  if(role==='death'){next.setLoop(T.LoopOnce,1);next.clampWhenFinished=true;}
  else{next.setLoop(T.LoopRepeat,Infinity);next.clampWhenFinished=false;}
  if(randomPhase)next.time=(a.row.phase/TAU)*clip.duration;
  next.play();if(a.action&&a.action!==next){a.action.fadeOut(.16);next.fadeIn(.16);}
  a.action=next;
 }
 kill(a,now){
  if(a.deathAge!==null||a.row.species.mode!=='ground')return false;
  a.deathAge=0;a.motion.state='dead';a.motion.target=null;this.dead.set(a.row.id,now+180000);
  a.pivot.position.y=0;a.pivot.rotation.set(0,0,0);a.pivot.scale.y=a.scale;
  this.play(a,'death');this.changed();return true;
 }
 place(a,dt,geolocate){
  const r=a.row,d=r.species;
  a.age+=dt;
  let x=r.x,z=r.z,y=r.y;
  if(d.mode==='soar'){
    // Animated flyers flap using their actual Fly clip; unanimated
    // wing-spread models continue to glide a gently banked circle.
    const span=d.size,radius=(span>1?20:9)/M,angle=r.phase+a.age*(span>1?.26:.48);
    x+=Math.cos(angle)*radius;z+=Math.sin(angle)*radius;
    y=Math.max(y,r.site.oceanSurface?.height??-Infinity)+((span>1?28:12)+3*Math.sin(angle*.5))/M;
    a.root.rotation.y=-Math.atan2(Math.cos(angle),-Math.sin(angle));a.root.rotation.x=.1*Math.sin(angle);
  }else if(d.mode==='flutter'||d.mode==='water'){
    // Low flight over meadow/grass and bounded swims across mapped ocean.
    if(geolocate){
      advanceAnimalMotion(a.motion,dt,(px,pz)=>{
        const site=faunaSite(r.tile,px,pz,geolocate,false);
        return site&&habitatAllows(d,site)?site:null;
      },d.mode==='flutter'?.55:.85,d.mode==='flutter'?4:12);
      a.root.rotation.y=angleToward(a.root.rotation.y,-a.motion.angle,dt);
    }
    x=a.motion.x;z=a.motion.z;
    y=d.mode==='flutter'?a.motion.y+(.85+.28*Math.sin(a.age*2+r.phase))/M:(r.site.oceanSurface?.height??0)-(.12+.18*Math.sin(a.age*1.6+r.phase))/M;
  }
  else if(d.mode==='ground'){
    if(a.deathAge!==null){
      a.deathAge+=dt;
      // Static models have no death track; use a plain tip-over rather
      // than applying an unrelated skeletal animation to their rig.
      if(!a.clips.death)a.root.rotation.x=Math.min(1,a.deathAge/.65)*Math.PI*.48;
    }else if(geolocate&&a.motion.canWalk){
      const speed=d.walkSpeed??clamp(d.size*.58,.22,1.15);
      const advance=a.clips.walk?advanceAnimalMotion:advanceOriginalAnimalMotion;
      advance(a.motion,dt,(px,pz)=>{
        const site=faunaSite(r.tile,px,pz,geolocate,false);
        return site&&habitatAllows(d,site)?site:null;
      },a.clips.walk?speed:Math.min(.55,speed*.65),clamp(d.size*5+3,4,12));
      this.play(a,a.motion.state==='walk'?'walk':'idle');
      a.root.rotation.y=angleToward(a.root.rotation.y,-a.motion.angle,dt);
    }
    if(a.deathAge===null&&!a.clips.walk){
      const pose=fallbackAnimalPose(r.phase,a.age,d.size,a.motion.state==='walk');
      a.pivot.position.y=pose.lift;a.pivot.rotation.z=pose.pitch;a.pivot.scale.y=a.scale*pose.breath;
    }
    x=a.motion.x;y=a.motion.y;z=a.motion.z;
  }
  a.root.position.set(x-this.origin.x,y,z-this.origin.z);
 }
 update(now,dt,{active,tiles,geolocate,viewer,limit=16,night=false,rider=null}){
  if(!active||!geolocate||!viewer){if(this.active)this.clear();this.root.visible=false;return;}
  this.active=true;
  if(!this.inventoryPromise){
    this.inventoryPromise=fetch(new URL('./assets/fauna/inventory.json?v=fauna4',import.meta.url)).then(r=>r.ok?r.json():[]).then(rows=>{
      this.inventory=new Set(rows.filter(r=>r.included).map(r=>r.name));this.next=0;
    }).catch(()=>{this.inventory=new Set();});
  }
  if(!this.inventory?.size){this.root.visible=false;return;}
  this.root.visible=true;
  const x=viewer.x+this.origin.x,z=viewer.z+this.origin.z;
  if(now>=this.next){
    this.next=now+800;
    for(const [id,expiry] of this.dead)if(expiry<=now)this.dead.delete(id);
    const wanted=[];
    for(const tile of tiles.values()){
      const g=tile.data?.grid;
      if(!g||!g.values||Math.hypot(g.east-TILE_SIZE/2-x,g.north-TILE_SIZE/2-z)>LAND_RADIUS+TILE_SIZE*.75)continue;
      let c=this.candidates.get(tile);
      if(!c||c.revision!==(g.faunaRevision??0)){c={revision:g.faunaRevision??0,rows:faunaCandidates(tile,geolocate,undefined,this.inventory)};this.candidates.set(tile,c);}
      for(const r of c.rows){
        if(r.species.night&&!night||r.species.mode==='flutter'&&night)continue;
        const live=this.live.get(r.id);
        if(this.dead.has(r.id)&&!(live?.deathAge!==null&&live?.deathAge!==undefined&&live.deathAge<10))continue;
        const distance=Math.hypot((live?.motion.x??r.x)-x,(live?.motion.z??r.z)-z)*M;
        if(distance<Math.min(r.species.distance??200,340))wanted.push({r,distance});
      }
    }
    const nearest=wanted.sort((a,b)=>a.distance-b.distance).slice(0,limit),keys=new Set(nearest.map(({r})=>r.id));
    for(const [id,a] of this.live)if(!keys.has(id)||!nearest.some(({r})=>r===a.row)){this.remove(a);this.live.delete(id);}
    for(const {r} of nearest){
      if(this.live.has(r.id))continue;
      const gltf=this.request(r);
      if(gltf)this.live.set(r.id,this.create(r,gltf));
    }
  }
  const previous=this.lastRider;this.lastRider=rider?{x:rider.x,y:rider.y,z:rider.z}:null;
  for(const [id,a] of this.live){
    this.place(a,dt,geolocate);
    if(rider&&riderHitsAnimal(previous,rider,a.root.position,clamp(.27+a.row.species.size*.22,.31,1.05)))this.kill(a,now);
    if(a.mixer){a.clock+=dt;if(a.clock>=1/15){a.mixer.update(a.clock);a.clock=0;}}
    if(a.deathAge!==null&&a.deathAge>=Math.max(8,(a.clips.death?.duration??0)+3)){
      this.remove(a);this.live.delete(id);
    }
  }
 }
}
