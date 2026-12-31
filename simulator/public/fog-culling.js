import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {rangeSphereOutside} from './render-range-fade.js?v=circle1';
// Cull only beyond the streamed render limit, never a regional fog bank. Shadow cameras are exempt:
// an offscreen object can still cast a shadow into the visible road.
export class FogCulling{
  constructor(renderer,camera,scene){
    this.renderer=renderer;this.camera=camera;this.scene=scene;this.sphere=new THREE.Sphere();this.eye=new THREE.Vector3();this.center=new THREE.Vector3();this.skipped=0;this.frameCache=null;this.eyeReady=false;
    this.original=renderer.renderBufferDirect;
    const owner=this;renderer.renderBufferDirect=function(view,world,geometry,material,object,group){
      if(view===camera&&owner.outside(object,geometry,material)){owner.skipped++;return;}
      return owner.original.call(this,view,world,geometry,material,object,group);
    };
  }
  beginFrame(){this.eyeReady=false;this.frameCache=new WeakMap();}
  outside(object,geometry,material){
    const fog=this.scene.fog;if(!object?.isMesh||object.isSkinnedMesh||object.userData.shadowOnly)return false;
    const cached=this.frameCache?.get(object);
    if(cached!==undefined)return cached;
    // The distant horizon uses its own much larger fog distance. Props and
    // bridge batches have a separate, exact rider-centred rendering circle.
    let range=null;
    if(object.frustumCulled!==false)for(let parent=object;parent;parent=parent.parent){if(parent.userData.renderRangeFade){range=parent.userData.renderRangeFade;break;}}
    const fogEligible=!!fog&&(material.fog!==false||material.uniforms?.uFogRange)&&!(fog.near>=0&&(fog.streamFar??this.camera.far)>=this.camera.far);
    if(!range&&!fogEligible)return false;
    if(object.isInstancedMesh){if(!object.boundingSphere)object.computeBoundingSphere();this.sphere.copy(object.boundingSphere);}
    else{if(!geometry.boundingSphere)geometry.computeBoundingSphere();this.sphere.copy(geometry.boundingSphere);}
    this.sphere.applyMatrix4(object.matrixWorld);
    if(range&&rangeSphereOutside(this.sphere,range)){this.frameCache?.set(object,true);return true;}
    if(!fogEligible)return false;
    if(!this.frameCache||!this.eyeReady){if(this.camera.parent)this.camera.getWorldPosition(this.eye);else this.eye.copy(this.camera.position);this.eyeReady=true;}
    const distance=fog.near<0?Math.hypot(this.sphere.center.x-this.eye.x,this.sphere.center.z-this.eye.z):
      -this.center.copy(this.sphere.center).applyMatrix4(this.camera.matrixWorldInverse).z;
    const outside=distance-this.sphere.radius>(fog.streamFar??this.camera.far)+2;
    this.frameCache?.set(object,outside);return outside;
  }
  dispose(){this.renderer.renderBufferDirect=this.original;}
}
