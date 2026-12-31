import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {decodeBLP} from './blp.js?v=0.1.0-alpha.3-outland';
import {creatureGeometry,creatureSkeleton,creatureClips} from './native-creature.js?v=ride-balance1';

// A narrow renderer for the pinned Classic LevelUp M2: original mesh, bone
// animation, animated material opacity, and its five plane particle emitters.
// M2 track/particle layout: wowdev / WhiteoutLib M2 format specification.
const xyz=(v,s=1)=>new THREE.Vector3(-v[1]*s,v[2]*s,-v[0]*s);
const vec=(m,p)=>[m.getFloat32(p,true),m.getFloat32(p+4,true),m.getFloat32(p+8,true)];
function curve(times,values,dimensions,interpolate=true){
  return time=>{
    if(!times.length)return null;
    let i=0;while(i+1<times.length&&times[i+1]<=time)i++;
    const j=Math.min(times.length-1,i+1),t=interpolate&&times[j]>times[i]?Math.max(0,Math.min(1,(time-times[i])/(times[j]-times[i]))):0;
    return Array.from({length:dimensions},(_,c)=>values[i*dimensions+c]*(1-t)+values[j*dimensions+c]*t);
  };
}
export function effectTrack(m,p,{type='float',dimensions=1,particle=false,fallback=[0]}={}){
  const size=type==='float'?4:type==='byte'?1:2;
  let count,to,vo;
  if(particle){count=Math.min(m.getUint32(p,true),m.getUint32(p+8,true));to=m.getUint32(p+4,true);vo=m.getUint32(p+12,true);}
  else{
    if(!m.getUint32(p+4,true)||!m.getUint32(p+12,true))return()=>fallback;
    const ts=m.getUint32(p+8,true),vs=m.getUint32(p+16,true);
    count=Math.min(m.getUint32(ts,true),m.getUint32(vs,true));to=m.getUint32(ts+4,true);vo=m.getUint32(vs+4,true);
  }
  if(count>100000||to+count*(particle?2:4)>m.byteLength||vo+count*dimensions*size>m.byteLength)throw Error('Invalid level-up animation track');
  const times=Array.from({length:count},(_,i)=>particle?m.getUint16(to+i*2,true)/32767:m.getUint32(to+i*4,true)/1000);
  const values=Array.from({length:count*dimensions},(_,i)=>type==='float'?m.getFloat32(vo+i*4,true):type==='byte'?m.getUint8(vo+i):m.getInt16(vo+i*2,true)/32767);
  const sample=curve(times,values,dimensions,particle||m.getUint16(p,true)!==0);
  return time=>sample(time)??fallback;
}

export function levelUpEmitters(m){
  const count=m.getUint32(296,true),offset=m.getUint32(300,true),stride=m.getUint32(4,true)>271||m.getUint32(16,true)&512?492:476;
  if(count>32||offset+count*stride>m.byteLength)throw Error('Invalid level-up emitters');
  return Array.from({length:count},(_,i)=>{
    const p=offset+i*stride;
    if(m.getUint8(p+41)!==1||m.getUint16(p+48,true)!==1||m.getUint16(p+50,true)!==1)throw Error('Unsupported level-up emitter');
    const scalar=offset=>effectTrack(m,p+offset);
    return {position:xyz(vec(m,p+8),.9144),bone:m.getUint16(p+20,true),texture:m.getUint16(p+22,true),flags:m.getUint32(p+4,true),
      speed:scalar(52),variation:scalar(72),vertical:scalar(92),horizontal:scalar(112),gravity:scalar(132),life:scalar(152),rate:scalar(176),width:scalar(200),length:scalar(220),zSource:scalar(240),
      enabled:effectTrack(m,p+456,{type:'byte',fallback:[1]}),
      color:effectTrack(m,p+260,{particle:true,dimensions:3,fallback:[255,255,255]}),
      alpha:effectTrack(m,p+276,{particle:true,type:'short',fallback:[1]}),
      scale:effectTrack(m,p+292,{particle:true,dimensions:2,fallback:[.1,.1]}),
      drag:m.getFloat32(p+372,true),spin:m.getFloat32(p+384,true),baseSpin:m.getFloat32(p+376,true)};
  });
}

export class NativeLevelUp{
  constructor(scene){this.scene=scene;this.elapsed=Infinity;this.controller=new AbortController();this.particles=[];this.disposed=false;}
  async load(){
    if(this.loading)return this.loading;
    this.loading=(async()=>{
      const signal=this.controller.signal;
      const json=await fetchAsset(new URL('./data/level-up.json',import.meta.url).href,signal);
      if(!json.ok)throw Error('Level-up manifest HTTP '+json.status);
      const definition=await json.json();
      const read=async id=>{const r=await fetchAsset('/api/creature/'+id,signal);if(!r.ok)throw Error('Level-up asset '+id+': HTTP '+r.status);return r.arrayBuffer();};
      const [model,skin,...images]=await Promise.all([read(definition.fileDataID),read(definition.skin),...definition.textures.map(read)]);
      signal.throwIfAborted();
      this.textures=images.map(bytes=>{const image=decodeBLP(bytes),texture=new THREE.DataTexture(image.data,image.width,image.height,THREE.RGBAFormat);texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearFilter;texture.needsUpdate=true;return texture;});
      const {geometry,m,parts}=creatureGeometry(model,skin,{}),rig=creatureSkeleton(m);this.rig=rig;rig.bones.forEach((bone,i)=>bone.userData.pivot=xyz(vec(m,m.getUint32(48,true)+i*88+76),.9144));this.geometry=geometry;this.duration=1.867;
      const skinView=new DataView(skin),units=[],seen=new Set();
      for(let i=0;i<skinView.getUint32(36,true);i++){const p=skinView.getUint32(40,true)+i*24,section=skinView.getUint16(p+4,true);if(seen.has(section))continue;seen.add(section);units.push({color:skinView.getInt16(p+8,true),weight:skinView.getUint16(p+20,true)});}
      this.materials=parts.map((part,i)=>{
        const desc=definition.materials[part.material],material=new THREE.MeshBasicMaterial({map:this.textures[part.texture],transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:desc.blend===4?THREE.AdditiveBlending:THREE.NormalBlending,toneMapped:false});
        geometry.addGroup(part.first,part.count,i);
        const color=units[i].color,combo=units[i].weight;
        const weight=combo<m.getUint32(144,true)?m.getInt16(m.getUint32(148,true)+combo*2,true):-1;
        material.userData.alpha=weight>=0&&weight<m.getUint32(88,true)?effectTrack(m,m.getUint32(92,true)+weight*20,{type:'short',fallback:[1]}):()=>[1];
        material.userData.color=color>=0&&color<m.getUint32(72,true)?effectTrack(m,m.getUint32(76,true)+color*40,{dimensions:3,fallback:[1,1,1]}):()=>[1,1,1];
        material.userData.colorAlpha=color>=0&&color<m.getUint32(72,true)?effectTrack(m,m.getUint32(76,true)+color*40+20,{type:'short',fallback:[1]}):()=>[1];
        return material;
      });
      this.mesh=new THREE.SkinnedMesh(geometry,this.materials);this.mesh.frustumCulled=false;rig.root.add(this.mesh);rig.root.updateMatrixWorld(true);this.mesh.bind(rig.skeleton);
      this.mixer=new THREE.AnimationMixer(rig.root);const clip=creatureClips(m,rig.bones,{0:'clip'}).clip;
      if(!clip)throw Error('Original level-up animation is missing');this.duration=clip.duration;
      this.action=this.mixer.clipAction(clip);this.action.setLoop(THREE.LoopOnce,1);this.action.clampWhenFinished=true;
      this.emitters=levelUpEmitters(m).map(def=>({...def,carry:0,material:new THREE.SpriteMaterial({map:this.textures[def.texture],transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false})}));
      // M2 reader converts yards to metres; the game scene itself uses yards.
      rig.root.scale.setScalar(1/.9144);rig.root.visible=false;this.scene.add(rig.root);
      this.definition=definition;
    })();
    try{return await this.loading;}catch(error){this.disposeResources();this.loading=null;throw error;}
  }
  async play(){
    try{await this.load();if(this.disposed)return;this.clearParticles();this.elapsed=0;this.rig.root.visible=true;this.mesh.visible=true;this.action.reset().play();this.mixer.setTime(0);for(const e of this.emitters)e.carry=0;}
    catch(error){if(error.name!=='AbortError')console.warn('Original Classic level-up effect',error);}
  }
  spawn(e,time){
    if(this.particles.length>=256)return;
    const bone=this.rig.bones[e.bone];if(!bone)return;
    const spread=(Math.random()-.5),angle=spread*e.vertical(time)[0],azimuth=(Math.random()-.5)*e.horizontal(time)[0];
    const speed=e.speed(time)[0]*(1+(Math.random()-.5)*e.variation(time)[0]);
    const position=e.position.clone().add(xyz([(Math.random()-.5)*e.length(time)[0],(Math.random()-.5)*e.width(time)[0],e.zSource(time)[0]],.9144));
    const pivot=bone.userData.pivot;
    if(pivot)position.sub(pivot);
    bone.localToWorld(position);
    const direction=xyz([Math.sin(angle)*Math.cos(azimuth),Math.sin(angle)*Math.sin(azimuth),Math.cos(angle)]).transformDirection(bone.matrixWorld);
    const material=e.material.clone(),sprite=new THREE.Sprite(material);sprite.position.copy(position);this.scene.add(sprite);
    this.particles.push({sprite,e,age:0,life:Math.max(.05,e.life(time)[0]),velocity:direction.multiplyScalar(speed),gravity:e.gravity(time)[0]});
  }
  update(dt,rider){
    if(!this.rig||this.elapsed===Infinity)return;
    dt=Math.max(0,Math.min(dt,.1));this.elapsed+=dt;
    this.rig.root.position.set(rider.x,rider.y,rider.z);
    this.mixer.update(dt);this.rig.root.updateMatrixWorld(true);
    this.mesh.visible=this.elapsed<=this.duration;
    for(const material of this.materials){const c=material.userData.color(this.elapsed);material.color.setRGB(...c,THREE.SRGBColorSpace);material.opacity=Math.max(0,Math.min(1,material.userData.alpha(this.elapsed)[0]*material.userData.colorAlpha(this.elapsed)[0]));}
    if(this.elapsed<this.duration)for(const e of this.emitters){if(!e.enabled(this.elapsed)[0])continue;e.carry+=Math.max(0,e.rate(this.elapsed)[0])*dt;while(e.carry>=1){e.carry--;this.spawn(e,this.elapsed);}}
    for(let i=this.particles.length-1;i>=0;i--){const p=this.particles[i];p.age+=dt;const age=Math.min(1,p.age/p.life);if(age>=1){p.sprite.removeFromParent();p.sprite.material.dispose();this.particles.splice(i,1);continue;}p.velocity.y-=p.gravity*dt;p.velocity.multiplyScalar(Math.exp(-p.e.drag*dt));p.sprite.position.addScaledVector(p.velocity,dt);const c=p.e.color(age);p.sprite.material.color.setRGB(c[0]/255,c[1]/255,c[2]/255,THREE.SRGBColorSpace);p.sprite.material.opacity=Math.max(0,Math.min(1,p.e.alpha(age)[0]));p.sprite.material.rotation=p.e.baseSpin+p.e.spin*p.age;const size=p.e.scale(age);p.sprite.scale.set(Math.max(.001,size[0]*2),Math.max(.001,size[1]*2),1);}
    if(this.elapsed>this.duration&&!this.particles.length){this.rig.root.visible=false;this.elapsed=Infinity;}
  }
  clearParticles(){for(const p of this.particles){p.sprite.removeFromParent();p.sprite.material.dispose();}this.particles=[];}
  disposeResources(){this.clearParticles();this.rig?.root.removeFromParent();this.rig?.skeleton.dispose();this.geometry?.dispose();for(const m of this.materials??[])m.dispose();for(const e of this.emitters??[])e.material.dispose();for(const t of this.textures??[])t.dispose();this.rig=null;}
  dispose(){this.disposed=true;this.controller.abort();this.disposeResources();}
}
