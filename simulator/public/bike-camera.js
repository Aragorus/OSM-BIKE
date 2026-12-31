import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {smoothCameraIncline} from './camera-incline.js?v=0.1.0-alpha.3-outland';
export class BikeCameraRig{
  constructor(){this.rotation=new THREE.Quaternion();this.viewRotation=new THREE.Quaternion();this.chaseRotation=new THREE.Quaternion();this.offset=new THREE.Vector3();this.look=new THREE.Quaternion();this.euler=new THREE.Euler(0,0,0,'YXZ');this.reset();}
  reset(){this.pitch=0;this.roll=0;this.rotation.identity();this.viewRotation.identity();this.chaseRotation.identity();}
  update(degrees,heading,lean,dt){
    this.pitch=smoothCameraIncline(this.pitch,degrees,dt);
    this.roll=THREE.MathUtils.damp(this.roll,Number.isFinite(lean)?lean:0,8,dt);
    this.rotation.setFromEuler(this.euler.set(this.pitch,heading,this.roll,'YXZ'));
    // Keep the eye on the leaning bike, but avoid banking the entire view
    // by 40 degrees. Chase framing should show the lean against the horizon.
    const cap=(angle,degrees)=>THREE.MathUtils.clamp(angle,-degrees*Math.PI/180,degrees*Math.PI/180);
    this.viewRotation.setFromEuler(this.euler.set(this.pitch,heading,cap(this.roll,12),'YXZ'));
    this.chaseRotation.setFromEuler(this.euler.set(this.pitch,heading,cap(this.roll*.35,5),'YXZ'));
  }
  point(target,ground,x,y,z){return target.set(x,y,z).applyQuaternion(this.rotation).add(ground);}
  chase(camera,target,ground,{targetHeight,height,distance,lookYaw}){
    this.point(target,ground,0,targetHeight,0);
    this.offset.set(Math.sin(lookYaw)*distance,height-targetHeight,Math.cos(lookYaw)*distance).applyQuaternion(this.chaseRotation);
    camera.position.copy(target).add(this.offset);
    camera.up.set(0,1,0).applyQuaternion(this.chaseRotation);camera.lookAt(target);
  }
  firstPerson(camera,ground,{eyeHeight,back=.22,pitch,lookYaw}){
    this.point(camera.position,ground,0,eyeHeight,back);
    camera.quaternion.copy(this.viewRotation).multiply(this.look.setFromEuler(this.euler.set(pitch,lookYaw,0,'YXZ')));
  }
}
