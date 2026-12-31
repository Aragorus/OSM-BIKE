import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {GLTFLoader} from './vendor/GLTFLoader.js?v=0.1.0-alpha.3-outland';
import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {Horse} from './horse.js?v=ride-balance1';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';

function disposeRabbit(root){
  const resources=new Set();root?.traverse(part=>{if(part.isSkinnedMesh)resources.add(part.skeleton);if(!part.isMesh)return;resources.add(part.geometry);for(const material of [part.material].flat()){resources.add(material);for(const value of Object.values(material))if(value?.isTexture)resources.add(value);}});
  for(const resource of resources)resource.dispose();root?.removeFromParent();
}
export class MovingQuestActor{
  constructor(scene,quest){this.scene=scene;this.quest=quest;this.ready=false;this.controller=new AbortController();}
  ensure(now=performance.now()){
    if(this.ready||this.loading||this.controller.signal.aborted||now<(this.retryAt||0))return;
    this.loading=this.load().then(()=>{this.ready=true;this.error=null;}).catch(error=>{if(error.name!=='AbortError'){this.error=error;this.retryAt=performance.now()+10000;console.warn('Quest companion',error);this.cleanup();}}).finally(()=>this.loading=null);
  }
  async load(){
    const signal=this.controller.signal;
    if(this.quest.kind==='escort'){
      this.horse=new Horse(this.scene,null,this.quest.moving.mount||'horse');await this.horse.load();this.root=this.horse.root;signal.throwIfAborted();return;
    }
    const url=new URL('./models/npcs/rabbit.glb',import.meta.url),response=await fetchAsset(url.href,signal);
    if(!response.ok)throw Error('Rabbit model HTTP '+response.status);
    const bytes=await response.arrayBuffer(),gltf=await new GLTFLoader().parseAsync(bytes,new URL('./models/npcs/',import.meta.url).href);
    if(signal.aborted){disposeRabbit(gltf.scene);signal.throwIfAborted();}
    this.root=gltf.scene;this.root.name=this.quest.moving.name;this.root.visible=false;this.root.scale.setScalar(worldUnits(1));
    this.root.traverse(part=>{if(part.isMesh){part.frustumCulled=false;part.castShadow=true;}});
    this.mixer=new THREE.AnimationMixer(this.root);this.idle=this.mixer.clipAction(gltf.animations.find(a=>a.name==='Stand'));this.walk=this.mixer.clipAction(gltf.animations.find(a=>a.name==='Walk'));this.idle.play();this.scene.add(this.root);
  }
  update(sample,speed,dt,origin,visible=true){
    if(!this.ready)return;const [x,y,z]=sample.point,position={x:x-origin.x,y,z:z-origin.z};
    if(this.horse){this.horse.update(position,sample.heading,0,0,speed,dt,visible,0,true,true);return;}
    this.root.visible=visible;if(!visible)return;this.root.position.set(position.x,position.y,position.z);this.root.rotation.y=sample.heading;
    const action=speed>.1?this.walk:this.idle;
    if(action!==this.action){this.action?.stop();action.reset().play();this.action=action;}
    action.timeScale=speed>.1?Math.max(.35,speed/2.286):1;this.mixer.update(dt);
  }
  cleanup(){this.ready=false;if(this.horse){this.horse.dispose();this.horse=null;}else{this.mixer?.stopAllAction();disposeRabbit(this.root);}this.root=null;}
  dispose(){this.controller.abort();this.cleanup();}
}
