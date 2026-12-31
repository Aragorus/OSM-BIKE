import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {isStreetlamp} from './object-formats.js?v=0.1.0-alpha.3-outland';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';

const LIGHT_LIMIT=6;
const LIGHT_RANGE=worldUnits(12);
const ACTIVE_RADIUS=worldUnits(80);
// Native model-space flame or glass center, followed by the lit half-extents.
const lanterns={
  189825:[.09,2.84,-.96,.25,.31,.25],
  190612:[0,3.43,0,.33,.36,.33],
  190613:[0,3.38,0,.33,.36,.33],
  190614:[0,3.43,0,.33,.36,.33],
  191807:[.41,2.15,.06,.37,.30,.43],
  191808:[0,.31,.03,.36,.30,.43],
  197409:[.04,1.88,0,.55,.33,.55],
  197411:[.04,1.88,0,.55,.33,.55],
  198303:[.09,2.84,-.96,.25,.31,.25],
  198316:[0,4.35,0,.55,.34,.55],
  198318:[0,4.35,0,.55,.34,.55],
  198770:[0,4.72,.49,.40,.31,.37],
  198771:[0,5.35,0,.67,.59,.67],
  198776:[.2,4.63,1.28,.62,.54,.71],
  198777:[.2,4.25,-.11,.62,.54,.71],
  199197:[0,3.63,0,1.10,.40,1.10],
  199198:[0,1.27,0,.77,.43,.77],
  200426:[.07,.18,1.04,.52,.34,.47],
  201541:[-.26,4.04,.69,.62,.49,.62],
  201542:[-.25,4.35,.69,.63,.75,.62]
};

function lanternRegion(file,bounds){
  const known=lanterns[file];
  if(known)return known;
  const [minX,minY,minZ,maxX,maxY,maxZ]=bounds;
  return [(minX+maxX)/2,minZ+.84*(maxZ-minZ),-(minY+maxY)/2,.38,.45,.38];
}

function lampTint(name){
  if(/nightelf|darkshore/.test(name))return 0xa4c6ff;
  if(/tirisfall/.test(name))return 0xbadba3;
  return 0xffb76b;
}

export class StreetlampLights{
  constructor(scene){
    this.scene=scene;this.distanceScale=1;
    this.group=new THREE.Group();
    this.group.name='Streetlamp lights';
    this.emission={value:0};
    this.hasLanterns=false;this.bloomMasks=[];
  }
  setDistance(scale){if(!Number.isFinite(scale)||scale<.5||scale>2)return false;this.distanceScale=scale;return true;}
  setEnabled(enabled){
    this.enabled=enabled;
    this.emission.value=enabled?1:0;
    if(enabled){
      if(!this.group.children.length)for(let i=0;i<LIGHT_LIMIT;i++)this.group.add(new THREE.PointLight(0xffffff,0,LIGHT_RANGE,2));
      if(!this.group.parent)this.scene.add(this.group);
    }else this.reset();
  }
  reset(){
    this.hasLanterns=false;this.bloomMasks=[];
    this.clearLights();
  }
  clearLights(){
    if(!this.enabled)this.group.removeFromParent();
    for(const light of this.group.children)light.intensity=0;
  }
  dispose(){this.enabled=false;this.reset();}
  applyLanternMaterial(material,info,file,blend){
    if(blend>=2||!isStreetlamp(info.name))return;
    const [x,y,z,rx,ry,rz]=lanternRegion(file,info.bounds);
    const tint=new THREE.Color(lampTint(info.name));
    material.onBeforeCompile=shader=>{
      shader.uniforms.lanternEmission=this.emission;
      shader.uniforms.lanternCenter={value:new THREE.Vector3(x,y,z)};
      shader.uniforms.lanternHalfSize={value:new THREE.Vector3(rx,ry,rz)};
      shader.uniforms.lanternTint={value:tint};
      shader.vertexShader='varying vec3 vLanternPosition;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\nvLanternPosition=position;');
      shader.fragmentShader=`
        varying vec3 vLanternPosition;
        uniform float lanternEmission;
        uniform vec3 lanternCenter;
        uniform vec3 lanternHalfSize;
        uniform vec3 lanternTint;
      `+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        vec3 lanternOffset=abs(vLanternPosition-lanternCenter)/lanternHalfSize;
        float lanternMask=1.0-smoothstep(0.70,1.0,max(lanternOffset.x,max(lanternOffset.y,lanternOffset.z)));
        float lanternLuma=dot(diffuseColor.rgb,vec3(0.2126,0.7152,0.0722));
        float glassLight=0.82*smoothstep(0.008,0.23,lanternLuma);
        totalEmissiveRadiance+=lanternTint*lanternEmission*lanternMask*glassLight;
      `);
    };
    material.customProgramCacheKey=()=> 'native-streetlamp-glass-v1';
  }
  withoutLighting(draw){
    const visible=this.group.visible;
    const emission=this.emission.value;
    this.group.visible=false;
    this.emission.value=0;
    try{draw();}finally{
      this.group.visible=visible;
      this.emission.value=emission;
    }
  }
  update(models,position,placementMatrix){
    if(!this.enabled)return;
    const activeRadius=ACTIVE_RADIUS*this.distanceScale;
    const nearby=[],glows=[];this.bloomMasks=[];
    this.hasLanterns=false;
    for(const {info,loaded,disposed,placements} of models){
      if(!loaded||disposed||!isStreetlamp(info.name))continue;
      if(placements.length)this.hasLanterns=true;
      for(const placement of placements){
        const [x,y,z,rx,ry,rz]=lanternRegion(placement.file,info.bounds),matrix=placementMatrix(placement);
        const point=new THREE.Vector3(x,y,z).applyMatrix4(matrix);
        const distance=point.distanceTo(position);
        if(distance<(this.scene.fog?.far||1000)+10)glows.push({point,distance,radius:Math.max(.75,Math.hypot(rx,ry,rz))*matrix.getMaxScaleOnAxis()});
        if(distance<activeRadius)nearby.push({point,distance,color:lampTint(info.name)});
      }
    }
    nearby.sort((a,b)=>a.distance-b.distance);
    const active=nearby.slice(0,LIGHT_LIMIT),activePoints=new Set(active.map(l=>l.point));
    glows.sort((a,b)=>a.distance-b.distance);
    this.bloomMasks=[...active.map(({point})=>({point,radius:LIGHT_RANGE})),...glows.filter(l=>!activePoints.has(l.point))].slice(0,32);
    if(!nearby.length){this.clearLights();return;}
    if(!this.group.parent){
      if(!this.group.children.length)for(let i=0;i<LIGHT_LIMIT;i++){
        const light=new THREE.PointLight(0xffffff,0,LIGHT_RANGE,2);
        this.group.add(light);
      }
      this.scene.add(this.group);
    }
    this.group.children.forEach((light,i)=>{
      const lamp=nearby[i];
      light.intensity=lamp?30*(1-THREE.MathUtils.smoothstep(lamp.distance,activeRadius-LIGHT_RANGE,activeRadius)):0;
      if(lamp){
        light.position.copy(lamp.point);
        light.color.setHex(lamp.color);
      }
    });
  }
}
