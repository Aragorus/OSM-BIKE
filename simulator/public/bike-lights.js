import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {SUNRISE_MINUTE,SUNSET_MINUTE} from './world-clock.js?v=real-time-shadows1';

const headlightIntensity=42;
const taillightIntensity=12.6;
const beamAngle=THREE.MathUtils.degToRad(35);

export const BIKE_LIGHT_TRANSITION_DELAY=1;
export function bikeLightsAtNight(minute){
  const time=((minute%1440)+1440)%1440;
  return time>=SUNSET_MINUTE+BIKE_LIGHT_TRANSITION_DELAY||time<SUNRISE_MINUTE+BIKE_LIGHT_TRANSITION_DELAY;
}
export class BikeLightControl{
  enabled(minute,master=true,night=bikeLightsAtNight(minute)){
    if(this.night!==undefined&&night!==this.night)this.override=null;
    this.night=night;return master&&(this.override??night);
  }
  toggle(minute,night=bikeLightsAtNight(minute)){this.override=!this.enabled(minute,true,night);return this.override;}
  reset(){this.override=null;this.night=undefined;}
}

function skipInactiveSpotlights(){
  const source=THREE.ShaderChunk.lights_pars_begin,marker='// Skip inactive reserved light slots.';
  if(source.includes(marker))return;
  const signature='void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {';
  THREE.ShaderChunk.lights_pars_begin=source.replace(signature,signature+'\n'+marker+'\nif(!any(greaterThan(spotLight.color,vec3(0.0)))){light.direction=vec3(0.0);light.color=vec3(0.0);light.visible=false;return;}');
}
const scenePools=new WeakMap();
export const bikeLightPoolFor=scene=>scenePools.get(scene);
// Reserve the local rider and up to three nearby riders' light pairs. Changes
// in intensity, distance or rider visibility never change the shader light count.
export class BikeLightPool{
  constructor(scene,{limit=4,enabled=true,reserveLocal=false}={}){
    skipInactiveSpotlights();this.scene=scene;this.sources=new Set();this.group=new THREE.Group();this.group.name='Bicycle light pool';this.slots=[];
    for(let i=0;i<limit*2;i++){const light=new THREE.SpotLight(0xffffff,0,worldUnits(30),beamAngle,.55,1);this.group.add(light,light.target);this.slots.push(light);}
    this.enabled=enabled;this.reserveLocal=reserveLocal;scene.add(this.group);scenePools.set(scene,this);
  }
  add(source){this.sources.add(source);source.beam.isLight=source.spill.isLight=false;}
  remove(source){this.sources.delete(source);}
  setEnabled(enabled){this.enabled=enabled;if(!enabled)for(const light of this.slots)light.intensity=0;}
  update(local){
    let at=0;
    if(this.reserveLocal){
      this.slots[0].intensity=this.slots[1].intensity=0;
      if(this.enabled&&this.sources.has(local))this.copySource(local,0);
      at=2;
    }
    if(this.enabled)for(const source of this.sources){
      if(at+1>=this.slots.length)break;
      if((!this.reserveLocal||source!==local)&&this.copySource(source,at))at+=2;
    }
    for(;at<this.slots.length;at++)this.slots[at].intensity=0;
  }
  copySource(source,at){
    if(!source.beam.visible)return false;
    for(let object=source.head;object;object=object.parent)if(!object.visible)return false;
    for(const origin of [source.beam,source.spill]){
      const light=this.slots[at++];origin.getWorldPosition(light.position);origin.target.getWorldPosition(light.target.position);
      light.color.copy(origin.color);light.intensity=origin.intensity;light.distance=origin.distance;light.angle=origin.angle;light.penumbra=origin.penumbra;light.decay=origin.decay;
    }
    return true;
  }
  dispose(){for(const light of this.slots)light.shadow.dispose();this.sources.clear();this.group.removeFromParent();if(scenePools.get(this.scene)===this)scenePools.delete(this.scene);}
}

export class BikeLights{
  constructor(steering,frame,pool){
    this.head=new THREE.Group();
    this.head.name='Handlebar headlight';
    this.head.position.set(0,-.066,-.095);
    const beam=new THREE.SpotLight(0xffefda,headlightIntensity,worldUnits(30),beamAngle,.55,1);
    beam.position.set(0,0,0);
    beam.target.position.set(0,-Math.tan(7*Math.PI/180),-1);
    this.head.add(beam,beam.target);
    const lens=new THREE.Mesh(new THREE.BoxGeometry(.046,.022,.026),
      new THREE.MeshBasicMaterial({color:0xffe9c9}));
    const bracket=new THREE.Mesh(new THREE.BoxGeometry(.021,.051,.023),
      new THREE.MeshStandardMaterial({color:0x171617,roughness:1}));
    bracket.position.y=.031;
    this.head.add(bracket,lens);
    steering.add(this.head);

    this.tail=new THREE.Group();
    this.tail.name='Saddle taillight';
    // Tuck the housing under the saddle, with the lens wrapping both sides.
    this.tail.position.set(0,.950,.385);
    const housing=new THREE.Mesh(new THREE.BoxGeometry(.066,.028,.038),
      new THREE.MeshStandardMaterial({color:0x171617,roughness:1}));
    const tailLens=new THREE.Mesh(new THREE.BoxGeometry(.071,.018,.016),
      new THREE.MeshBasicMaterial({color:new THREE.Color(0xff231a).multiplyScalar(1.75),toneMapped:false}));
    tailLens.name='Red taillight lens';
    tailLens.position.z=.016;
    const spill=new THREE.SpotLight(0xff1d12,taillightIntensity,worldUnits(5),beamAngle,.65,1);
    spill.position.z=.026;
    spill.target.position.set(0,-Math.tan(22*Math.PI/180),spill.position.z+1);
    this.tail.add(housing,tailLens,spill,spill.target);
    this.beam=beam;
    this.spill=spill;
    frame.add(this.tail);
    this.pool=pool;pool?.add(this);this.setEnabled(false);
  }

  setEnabled(enabled,illuminate=enabled){
    this.head.visible=enabled;
    this.tail.visible=enabled;
    this.beam.visible=this.spill.visible=illuminate;
  }

  dispose(){
    this.pool?.remove(this);
    this.head.removeFromParent();
    this.tail.removeFromParent();
    for(const mesh of [...this.head.children,...this.tail.children]){
      mesh.geometry?.dispose();
      mesh.material?.dispose();
    }
  }
}
