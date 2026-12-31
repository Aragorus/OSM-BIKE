import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {pedalPitch} from './riding.js?v=ride-balance1';
import {RiderFaceMaterial} from './rider-face-material.js?v=0.1.0-alpha.3-outland';

// The Thin Human bind pose has a narrow eyelid opening. Lift the upper
// lid and gently bring the inner and outer corners along with it.
const openEyelidOffsets = [
  [57,.005], [75,.005],
  [58,.002], [76,.002],
  [59,.002], [74,.002],
  [60,-.001], [69,-.001]
];

function handFrame(across,forward){const z=forward.clone().normalize(),y=z.clone().cross(across).normalize(),x=y.clone().cross(z).normalize();return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z));}

// Clone the skeleton as well as its nodes; remote riders share immutable meshes
// and materials, but never a live skeleton or pedal pose.
export function cloneSkinned(source){
  const clone=source.clone(true),lookup=new Map();
  const pair=(a,b)=>{lookup.set(a,b);for(let i=0;i<a.children.length;i++)pair(a.children[i],b.children[i]);};pair(source,clone);
  source.traverse(object=>{if(!object.isSkinnedMesh)return;const mesh=lookup.get(object);mesh.skeleton=new THREE.Skeleton(object.skeleton.bones.map(b=>lookup.get(b)),object.skeleton.boneInverses.map(m=>m.clone()));mesh.bindMatrix.copy(object.bindMatrix);mesh.bindMatrixInverse.copy(object.bindMatrixInverse);});return clone;
}

// All targets and IK calculations are in bicycle-local metres. The app converts
// the complete bicycle/rider assembly to WoW world units once, at its root.
export class Cyclist{
  constructor(model,bike,fit=null){
    this.fit=fit;
    this.face=new RiderFaceMaterial(model);
    this.root=model;this.bike=bike;this.bones=new Map();model.traverse(o=>{if(o.isBone)this.bones.set(o.userData.sourceBoneIndex,o);if(o.isSkinnedMesh)o.frustumCulled=false;});
    this.rest=new Map([...this.bones].map(([id,b])=>[id,{position:b.position.clone(),quaternion:b.quaternion.clone()}]));
    this.matrix=new THREE.Matrix4();this.a=new THREE.Vector3();this.b=new THREE.Vector3();this.c=new THREE.Vector3();this.d=new THREE.Vector3();this.q=new THREE.Quaternion();this.inverse=new THREE.Quaternion();this.rootQuaternion=new THREE.Quaternion();
    const pelvis=this.localPoint(this.bones.get(2));this.root.position.set(-pelvis.x,1.115-pelvis.y,.24-pelvis.z);
    this.arms=[{upper:29,lower:37,end:44,side:-1},{upper:30,lower:39,end:49,side:1}];
    // 18/20 are shin helpers whose weights extend up the calf. The actual
    // independently rotating foot joints are their children 27/28.
    this.legs=[{upper:8,lower:14,end:20,foot:28,kneeHelper:15,pedal:bike.leftPedal,side:-1},{upper:5,lower:12,end:18,foot:27,kneeHelper:11,pedal:bike.rightPedal,side:1}];
    for(const chain of [...this.arms,...this.legs]){const upper=this.bones.get(chain.upper),lower=this.bones.get(chain.lower),end=this.bones.get(chain.end);chain.first=lower.position.clone();chain.second=end.position.clone();chain.l1=chain.first.length();chain.l2=chain.second.length();chain.target=new THREE.Vector3();}
    for(const chain of this.arms){const left=chain.side<0,index=this.bones.get(left?89:97),pinky=this.bones.get(left?88:100),middle=this.bones.get(left?87:95);chain.across=index.position.clone().sub(pinky.position).normalize();const source=handFrame(chain.across,middle.position);const desired=handFrame(new THREE.Vector3(-chain.side,0,0),new THREE.Vector3(0,-.12,-1));chain.handPose=desired.multiply(source.invert());chain.hoodPose=chain.handPose.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,-.12,-1).normalize(),chain.side*1.15));chain.web=this.bones.get(left?90:99).position.clone().lerp(index.position,.48);chain.fingers=(left?[87,88,89,92]:[94,95,97,100]).map(id=>this.bones.get(id));}
    this.update();
  }
  localPoint(object,target=new THREE.Vector3()){
    // updateWorldMatrix makes this valid even before the next render pass.
    object.getWorldPosition(target);return this.bike.root.worldToLocal(target);
  }
  localQuaternion(object,target=new THREE.Quaternion()){
    object.getWorldQuaternion(target);this.bike.root.getWorldQuaternion(this.rootQuaternion);return target.premultiply(this.rootQuaternion.invert());
  }
  orient(bone,restDirection,direction){
    this.q.setFromUnitVectors(restDirection.clone().normalize(),direction.clone().normalize());
    this.localQuaternion(bone.parent,this.inverse);bone.quaternion.copy(this.inverse.invert().multiply(this.q));bone.updateWorldMatrix(false,false);
  }
  orientLevel(bone,orientation){this.localQuaternion(bone.parent,this.q);bone.quaternion.copy(this.q.invert());if(orientation)bone.quaternion.multiply(orientation);bone.updateWorldMatrix(false,false);}
  solve(chain,pole){
    const upper=this.bones.get(chain.upper),lower=this.bones.get(chain.lower),end=this.bones.get(chain.end),start=this.localPoint(upper,this.a),direction=this.b.copy(chain.target).sub(start),distance=direction.length();direction.normalize();
    const reach=Math.min(Math.max(distance,Math.abs(chain.l1-chain.l2)+.00001),chain.l1+chain.l2-.00001);
    const along=(chain.l1*chain.l1-chain.l2*chain.l2+reach*reach)/(2*reach),height=Math.sqrt(Math.max(0,chain.l1*chain.l1-along*along));
    const bend=this.c.copy(pole).sub(start);bend.addScaledVector(direction,-bend.dot(direction)).normalize();
    const joint=this.d.copy(start).addScaledVector(direction,along).addScaledVector(bend,height).clone();
    this.orient(upper,chain.first,joint.clone().sub(start));
    const knee=this.localPoint(lower);this.orient(lower,chain.second,chain.target.clone().sub(knee));
    if(!chain.foot)this.orientLevel(end);
  }
  update(){
    for(const[id,b]of this.bones){const rest=this.rest.get(id);b.position.copy(rest.position);b.quaternion.copy(rest.quaternion);}
    for(const [id,offset] of openEyelidOffsets){
      const eyelid=this.bones.get(id);
      if(eyelid)eyelid.position.y+=offset;
    }
    const aero=this.bike.aero||0;
    // Rotate the pelvis over the saddle and flatten the torso while keeping the gaze forward.
    const pelvis=this.bones.get(2);
    pelvis.rotation.x-=.12*aero;
    const torso=this.bones.get(3);
    // Pivot the whole back around the pelvis so the shoulders follow an arc.
    const backLean=-.17*aero;
    const waistHeight=torso.position.y, waistDepth=torso.position.z;
    torso.position.y=waistHeight*Math.cos(backLean)-waistDepth*Math.sin(backLean);
    torso.position.z=waistHeight*Math.sin(backLean)+waistDepth*Math.cos(backLean);
    torso.rotation.x=-1.25+backLean;
    this.bones.get(9).rotation.x=-.08;
    this.bones.get(32).rotation.x=.4;
    this.bones.get(42).rotation.x=.67+.29*aero-THREE.MathUtils.degToRad(this.fit?.headTilt??0);
    this.bike.root.updateWorldMatrix(true,false);
    for(const chain of this.legs){const pitch=pedalPitch(chain.side,this.bike.crankset.rotation.x),pose=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),pitch);this.localPoint(chain.pedal,chain.target);chain.target.x=chain.side*.13;chain.target.add(new THREE.Vector3(0,.09,.09).applyQuaternion(pose));this.solve(chain,new THREE.Vector3(chain.side*.19,.65,-.6));this.bones.get(chain.kneeHelper).quaternion.identity().slerp(this.bones.get(chain.lower).quaternion,.5);this.orientLevel(this.bones.get(chain.foot),pose);}
    for(const chain of this.arms){
      const hands=this.fit?.hands;
      const pose=chain.handPose.clone();
      if(hands){
        const radians=THREE.MathUtils.degToRad;
        const rotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(
          radians(hands.pitch),radians(hands.yaw*chain.side),radians(-hands.roll*chain.side),'YXZ'));
        pose.copy(chain.hoodPose).premultiply(rotation);
        const web=chain.web.clone().applyQuaternion(pose);
        chain.target.set(chain.side*(.195+hands.width/1000),.021+hands.height/1000,-.145-hands.forward/1000).sub(web);
      }else{
        chain.target.set(chain.side*.195,.049,-.085);
      }
      this.bike.steering.localToWorld(chain.target);
      this.bike.root.worldToLocal(chain.target);
      this.solve(chain,new THREE.Vector3(chain.side*(.4-.12*aero),1.04-.22*aero,.06+.13*aero));
      this.bones.get(chain.side<0?35:38).quaternion.identity().slerp(this.bones.get(chain.lower).quaternion,.5);
      const wrist=this.bones.get(chain.end);
      this.localQuaternion(wrist.parent,this.q);
      wrist.quaternion.copy(this.q.invert().multiply(pose.premultiply(this.bike.steering.quaternion)));
      for(const finger of chain.fingers){finger.quaternion.setFromAxisAngle(chain.across,chain.side*.4);const next=finger.children.find(o=>o.isBone);if(next)next.quaternion.setFromAxisAngle(chain.across,chain.side*.65);}
    }
    this.root.updateWorldMatrix(true,true);
  }
  dispose(){this.face.clear();const skeletons=new Set();this.root.traverse(o=>{if(o.isSkinnedMesh)skeletons.add(o.skeleton);});for(const skeleton of skeletons)skeleton.dispose();}
}
