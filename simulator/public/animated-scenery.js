import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {cloneSkinned} from './cyclist.js?v=ride-balance1';
import {GroupLoadFade} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
export class AnimatedScenery{
 constructor(scene,data,materials){
  this.scene=scene;this.playbackSpeed=data.playbackSpeed??1;this.actors=new Map();this.geometry=new THREE.BufferGeometry();
  for(const [name,a]of Object.entries(data.attributes))this.geometry.setAttribute(name,new THREE.BufferAttribute(a.array,a.size));
  this.geometry.setIndex(new THREE.BufferAttribute(data.indices,1));for(const part of data.parts)this.geometry.addGroup(part.first,part.count,part.materialSlot);this.geometry.computeBoundingSphere();
  this.template=new THREE.Group();const bones=data.bones.map(b=>{const bone=new THREE.Bone();bone.name=b.name;bone.position.fromArray(b.position);return bone;});
  data.bones.forEach((bone,i)=>(bone.parent>=0?bones[bone.parent]:this.template).add(bones[i]));
  const mesh=new THREE.SkinnedMesh(this.geometry,materials);this.template.add(mesh);this.template.updateMatrixWorld(true);mesh.bind(new THREE.Skeleton(bones));
  this.clips=(data.clips||[data.clip]).map(c=>THREE.AnimationClip.parse(c));this.clip=this.clips[0];this.converter=new THREE.Matrix4().makeRotationY(-Math.PI/2).scale(new THREE.Vector3(1/M,1/M,1/M));
 }
 sync(placements,origin,matrixFor){
  const ids=new Set(placements.map(p=>p.id));for(const [id,a]of this.actors)if(!ids.has(id)){this.remove(a);this.actors.delete(id);}
  for(const p of placements){let actor=this.actors.get(p.id);
   if(!actor){const root=cloneSkinned(this.template);root.name='Native animated flight stand';root.userData.loadFadeManaged=true;root.matrixAutoUpdate=false;root.traverse(o=>{if(o.isMesh)o.frustumCulled=false;});
    const mixer=new THREE.AnimationMixer(root);let seed=0;for(const c of String(p.id))seed=(seed*31+c.charCodeAt(0))>>>0;
    actor={root,mixer,fade:new GroupLoadFade(root),elapsed:0,variant:seed%this.clips.length};
    const play=()=>{const previous=actor.action,action=mixer.clipAction(this.clips[actor.variant]);action.reset();if(this.clips.length>1){action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;}if(previous){previous.fadeOut(.2);action.fadeIn(.2);}action.play();actor.action=action;};
    mixer.addEventListener('finished',event=>{if(event.action!==actor.action)return;actor.variant=(actor.variant+1)%this.clips.length;play();});play();mixer.setTime(seed%1000/1000*this.clips[actor.variant].duration);this.actors.set(p.id,actor);this.scene.add(root);
   }
   actor.root.matrix.copy(matrixFor(p,origin)).multiply(this.converter);actor.root.matrixWorldNeedsUpdate=true;actor.root.updateMatrixWorld(true);
  }
 }
 update(position,dt){for(const actor of this.actors.values()){
  actor.fade.update(dt);actor.elapsed+=dt;const elements=actor.root.matrix.elements,distance=Math.hypot(elements[12]-position.x,elements[14]-position.z)*M,interval=distance<60?1/20:1/5;
  if(actor.elapsed>=interval){actor.mixer.update(actor.elapsed*this.playbackSpeed);actor.elapsed=0;actor.root.updateMatrixWorld(true);}
 }}
 get meshes(){const out=[];for(const a of this.actors.values())a.root.traverse(o=>{if(o.isMesh)out.push(o);});return out;}
 get roots(){return [...this.actors.values()].map(a=>a.root);}
 remove(actor){actor.fade.dispose();actor.mixer.stopAllAction();actor.mixer.uncacheRoot(actor.root);actor.root.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.dispose();});this.scene.remove(actor.root);}
 dispose(){for(const a of this.actors.values())this.remove(a);this.actors.clear();this.template.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.dispose();});}
}
