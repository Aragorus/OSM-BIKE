import {gpuEnabled,gpuPMREM} from './gpu-runtime.js';
import {GroupLoadFade,LOAD_FADE_SECONDS} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {GLTFLoader} from './vendor/GLTFLoader.js?v=0.1.0-alpha.3-outland';
import {loadRidingLods,applyRidingLods,registerRidingLods} from './riding-lod.js?v=0.1.0-alpha.3-outland';
import {bikePaintMaterial} from './bike-paint.js?v=0.1.0-alpha.3-outland';
import {validBikePaint} from './bike-paint-options.js?v=0.1.0-alpha.3-outland';
import {BikeLights,bikeLightPoolFor} from './bike-lights.js?v=real-time-shadows1';
import {steeringAngle,pedalPitch,horizontalRideSpeed,bikeTurnRate,bikeLeanAngle,advanceBikeLean,MAX_LEAN_RATE} from './riding.js?v=ride-balance1';
import {METRES_PER_WORLD_UNIT} from './units.js';
import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {Cyclist,cloneSkinned} from './cyclist.js?v=ride-balance1';
import {attachHelmet,positionHelmet,foreverRiderFit} from './rider-fit.js?v=0.1.0-alpha.3-outland';
import {createRiderOutfit} from './rider-outfit.js?v=0.1.0-alpha.3-outland';

export class Bicycle{
  constructor(scene,renderer){this.scene=scene;this.renderer=renderer;this.root=new THREE.Group();this.root.name='Riding_Pinarello';this.root.rotation.order='YXZ';this.root.visible=false;scene.add(this.root);this.controller=new AbortController();this.bytes=0;this.ownsResources=true;this.lean=0;this.steer=0;this.paintChoice='original';this.frameMaterials=new Map();this.paintMaterials=new Set();this.lodMeshes=new Map();this.bikeLodByName=new Map();this.riderLodByName=new Map();this.poseInterval=0;this.poseTimer=0;}
  async load(fit=foreverRiderFit,{studioReflections=false,instantAppearance=false}={}){
    this.instantAppearance=instantAppearance;
    // Preserve the authored scale for the bike, cyclist, lights and computer together.
    this.root.scale.setScalar(1);
    const lodLoad=loadRidingLods(this.controller.signal).catch(error=>{if(error.name!=='AbortError')console.warn('Riding LOD unavailable; using the original model',error);return null;});
    const response=await fetchAsset('./models/pinarello-dogma-gr.glb',this.controller.signal);if(!response.ok)throw Error(`Bicycle model HTTP ${response.status}`);
    const gltf=await new GLTFLoader().parseAsync(await response.arrayBuffer(),new URL('./models/',location.href).href);
    if(this.controller.signal.aborted){this.disposeScene(gltf.scene);return;}
    this.lodData=await lodLoad;
    try{this.bikeLodByName=applyRidingLods(gltf,this.lodData,'bike');}catch(error){console.warn(error);}
    registerRidingLods(gltf.scene,this.bikeLodByName,this.lodMeshes);
    this.modelRoot=gltf.scene;this.root.add(gltf.scene);this.bindModel(gltf.scene);this.lights=new BikeLights(this.steering,this.root,bikeLightPoolFor(this.scene));
    const riderURL=new URL('./models/thin-human-rider.glb',import.meta.url),riderResponse=await fetchAsset(riderURL.href,this.controller.signal);if(!riderResponse.ok)throw Error(`Rider model HTTP ${riderResponse.status}`);
    const rider=await new GLTFLoader().parseAsync(await riderResponse.arrayBuffer(),riderURL.href);
    if(this.controller.signal.aborted){this.disposeScene(rider.scene);return;}
    try{this.riderLodByName=applyRidingLods(rider,this.lodData,'rider');}catch(error){console.warn(error);}
    registerRidingLods(rider.scene,this.riderLodByName,this.lodMeshes);
    this.root.add(rider.scene);this.cyclist=new Cyclist(rider.scene,this,fit);
    if(fit){
      positionHelmet(attachHelmet(this.cyclist.bones.get(42)),fit);
      for(const [mesh,{proposed}] of createRiderOutfit(rider.scene,{native:!!this.renderer?.isWebGPURenderer}))mesh.material=proposed;
    }
    this.modelRoot.traverse(object=>{
      if(!object.isMesh)return;
      for(const material of Array.isArray(object.material)?object.material:[object.material]){
        if(!material?.isMeshStandardMaterial)continue;
        material.roughness=Math.max(material.roughness,.65);
        material.envMapIntensity=.2;
      }
    });
    // Bike Fit has a studio reflection map. On a ride the equipment takes
    // its illumination from the same scene lights as the rider.
    if(studioReflections)this.environment=this.makeEnvironment();
    const buffers=new Set(),images=new Set();
    this.root.traverse(object=>{
      if(!object.isMesh)return;
      object.frustumCulled=!object.isSkinnedMesh;
      for(const attribute of Object.values(object.geometry.attributes))buffers.add(attribute.array.buffer);
      if(object.geometry.index)buffers.add(object.geometry.index.array.buffer);
      for(const material of Array.isArray(object.material)?object.material:[object.material]){
        if(!object.isSkinnedMesh){
          if(this.environment&&material.isMeshStandardMaterial){
            material.envMap=this.environment.texture;
            if(material.envMapIntensity===1)material.envMapIntensity=.65;
          }
          material.userData.receiveMovingShadow=true;
        }
        for(const value of Object.values(material))if(value?.isTexture&&value.image?.width&&value!==this.environment?.texture)images.add(value.image);
      }
    });
    this.modelRoot.traverse(mesh=>{
      if(mesh.isMesh&&mesh.material?.name==='frame')this.frameMaterials.set(mesh,mesh.material);
    });
    this.applyPaint();
    this.bytes=[...buffers].reduce((sum,b)=>sum+b.byteLength,0)+[...images].reduce((sum,i)=>sum+i.width*i.height*4,0);
  }
  setPaint(choice){
    if(!validBikePaint(choice))choice='original';
    if(choice===this.paintChoice)return;
    this.paintChoice=choice;
    this.applyPaint();
  }
  applyPaint(){
    const finishes=new Map();
    for(const [mesh,source] of this.frameMaterials){
      if(!finishes.has(source))finishes.set(source,bikePaintMaterial(source,this.paintChoice));
      mesh.material=finishes.get(source);
    }
    for(const material of this.paintMaterials)material.dispose();
    this.paintMaterials=new Set([...finishes].filter(([source,paint])=>source!==paint).map(([,paint])=>paint));this.loadFade?.attach();
  }
  bindModel(model){this.frontWheel=model.getObjectByName('front_wheel');this.rearWheel=model.getObjectByName('rear_wheel');this.steering=model.getObjectByName('steering');this.crankset=model.getObjectByName('crankset');this.leftPedal=model.getObjectByName('left_pedal');this.rightPedal=model.getObjectByName('right_pedal');this.steeringAxis=new THREE.Vector3(...(this.steering.userData.rotationAxis||[0,.9455,.3256])).normalize();}
  createReplica(){
    const replica=new Bicycle(this.scene,this.renderer);
    replica.ownsResources=false;
    replica.root.scale.copy(this.root.scale);
    replica.modelRoot=this.modelRoot.clone(true);
    if(this.computer)replica.modelRoot.getObjectByName(this.computer.root.name)?.removeFromParent();
    if(this.lights)replica.modelRoot.getObjectByName(this.lights.head.name)?.removeFromParent();
    for(const [mesh,source] of this.frameMaterials){
      const copy=replica.modelRoot.getObjectByName(mesh.name);
      if(copy){
        copy.material=source;
        replica.frameMaterials.set(copy,source);
      }
    }
    replica.root.add(replica.modelRoot);
    replica.bindModel(replica.modelRoot);
    replica.bikeLodByName=this.bikeLodByName;registerRidingLods(replica.modelRoot,this.bikeLodByName,replica.lodMeshes);
    if(this.lights)replica.lights=new BikeLights(replica.steering,replica.root,bikeLightPoolFor(this.scene));
    replica.copyCyclist(this);
    return replica;
  }
  copyCyclist(template){if(this.cyclist||!template.cyclist)return;const model=cloneSkinned(template.cyclist.root);template.cyclist.face.restoreClone(template.cyclist.root,model);model.position.set(0,0,0);model.traverse(o=>{if(o.isBone){const rest=template.cyclist.rest.get(o.userData.sourceBoneIndex);o.position.copy(rest.position);o.quaternion.copy(rest.quaternion);}});this.root.add(model);this.cyclist=new Cyclist(model,this,template.cyclist.fit);this.riderLodByName=template.riderLodByName;registerRidingLods(model,this.riderLodByName,this.lodMeshes);this.loadFade?.attach();}
  setDistance(metres){
    const distant=this.distant?metres>400:metres>420;
    if(distant!==this.distant){this.distant=distant;this.poseTimer=.2;}
    this.poseInterval=distant ? .2 : 0;
    for(const [mesh,pair]of this.lodMeshes)mesh.geometry=distant?pair.far:pair.near;
  }
  makeEnvironment(){
    const width=64,height=32,pixels=new Uint8Array(width*height*4),sky=new THREE.Color('#bfd5cf'),ground=new THREE.Color('#bfa17e'),highlight=new THREE.Color('#fff5dc'),color=new THREE.Color();
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){const t=y/(height-1),shine=Math.exp(-((x/width-.3)**2/.015+(t-.3)**2/.025));color.copy(sky).lerp(ground,THREE.MathUtils.smoothstep(t,.45,.65)).lerp(highlight,shine*.7);const i=(y*width+x)*4;pixels[i]=color.r*255;pixels[i+1]=color.g*255;pixels[i+2]=color.b*255;pixels[i+3]=255;}
    const texture=new THREE.DataTexture(pixels,width,height);texture.mapping=THREE.EquirectangularReflectionMapping;texture.needsUpdate=true;
    const generator=gpuEnabled?gpuPMREM(this.renderer):new THREE.PMREMGenerator(this.renderer),target=generator.fromEquirectangular(texture);generator.dispose();texture.dispose();return target;
  }
  update(position,heading,incline,steering,speed,dt,visible,eyeHeight,pedalling=true,showRider=true,cadence=null,castHiddenRider=false,turnRate=null,leanEnabled=true,coordinatedLean=null){
    this.root.visible=visible&&Boolean(this.frontWheel);
    if(!this.root.visible){this.lean=this.leanFollow=this.leanVelocity=0;return;}
    this.loadFade??=new GroupLoadFade(this.root);if(this.faceRevision!==this.cyclist?.face.revision){this.loadFade.attach();this.faceRevision=this.cyclist?.face.revision;}this.loadFade.update(this.instantAppearance?LOAD_FADE_SECONDS:dt);
    const horizontalSpeed=horizontalRideSpeed(speed,incline);
    const forkAngle=steeringAngle(steering,horizontalSpeed);
    this.steer=turnRate===null?THREE.MathUtils.damp(this.steer,forkAngle,12,dt):forkAngle;
    // Local movement supplies its actual yaw rate; replicas reconstruct
    // curvature from the same existing speed and steering network fields.
    // No target lean in manual mode. On switching modes, return upright with
    // the same acceleration limit instead of abruptly snapping the bike.
    const targetLean=leanEnabled?bikeLeanAngle(horizontalSpeed,turnRate??bikeTurnRate(steering,horizontalSpeed)):0;
    if(leanEnabled&&Number.isFinite(coordinatedLean)){
      // Local roll is already integrated by the handling controller. Do not
      // apply the old second lag after movement. Limit only view/mode changes.
      const maxStep=MAX_LEAN_RATE*Math.max(0,dt);
      this.lean+=THREE.MathUtils.clamp(coordinatedLean-this.lean,-maxStep,maxStep);
      this.leanVelocity=0;
    }else advanceBikeLean(this,targetLean,dt);
    this.root.position.set(position.x,position.y-eyeHeight,position.z);this.root.rotation.set((incline||0)*Math.PI/180,heading,this.lean,'YXZ');
    if(this.steering)this.steering.quaternion.setFromAxisAngle(this.steeringAxis,this.steer);
    const angle=-speed*dt/(.3445*this.root.scale.x*METRES_PER_WORLD_UNIT);this.frontWheel.rotation.x+=angle;if(this.rearWheel)this.rearWheel.rotation.x+=angle;
    if(this.crankset){if(Number.isFinite(cadence))this.crankset.rotation.x-=Math.max(0,cadence)*Math.PI*2/60*dt;else if(pedalling)this.crankset.rotation.x+=angle/2.7;if(this.leftPedal)this.leftPedal.rotation.x=-this.crankset.rotation.x+pedalPitch(-1,this.crankset.rotation.x);if(this.rightPedal)this.rightPedal.rotation.x=-this.crankset.rotation.x+pedalPitch(1,this.crankset.rotation.x);}
    if(this.cyclist){
      this.cyclist.root.visible=showRider;
      this.cyclist.root.userData.castWhenHidden=castHiddenRider;
      if(showRider||castHiddenRider){
        this.poseTimer+=dt;
        if(!this.poseInterval||this.poseTimer>=this.poseInterval){this.cyclist.update();this.poseTimer=0;}
      }
    }
  }
  disposeScene(root){const materials=new Set(),geometries=new Set(),textures=new Set(),images=new Set();root.traverse(object=>{if(!object.isMesh)return;geometries.add(object.geometry);for(const material of Array.isArray(object.material)?object.material:[object.material]){materials.add(material);for(const value of Object.values(material))if(value?.isTexture){textures.add(value);if(value.image?.close)images.add(value.image);}}});for(const g of geometries)g.dispose();for(const t of textures)t.dispose();for(const m of materials)m.dispose();for(const i of images)i.close();}
  dispose(){this.loadFade?.dispose();this.controller.abort();this.lights?.dispose();this.cyclist?.dispose();for(const [mesh,source] of this.frameMaterials)mesh.material=source;for(const material of this.paintMaterials)material.dispose();if(this.ownsResources){const current=new Set();this.root.traverse(mesh=>{if(mesh.isMesh)current.add(mesh.geometry);});for(const pair of this.lodMeshes.values())for(const geometry of [pair.near,pair.far])if(!current.has(geometry)){geometry.dispose();current.add(geometry);}this.disposeScene(this.root);}this.scene.remove(this.root);this.environment?.dispose();}
}
