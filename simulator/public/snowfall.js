import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {weatherTransitionAmount} from './stream-fog.js?v=0.1.0-alpha.3-outland';

export function regionalSnowfall(mapId,areaId,areas,fallback=''){
  if(mapId===571){
    const snowy=new Set([65,67,210,2817,4197,4395,4742]);
    let id=areaId;for(let depth=0;id&&depth<8;depth++){if(snowy.has(id))return .7;id=areas?.[id]?.parent;}
    return !areaId&&['Dragonblight','The Storm Peaks','Icecrown','Wintergrasp','Crystalsong Forest'].includes(fallback)? .7 : 0;
  }
  const region=mapId===0?1:mapId===1?618:null;
  if(region===null)return 0;
  let id=areaId;
  for(let depth=0;id&&depth<8;depth++){
    if(id===region)return mapId===0?.55:.85;
    id=areas?.[id]?.parent;
  }
  if(!areaId&&fallback===(mapId===0?'Dun Morogh':'Winterspring'))return mapId===0?.55:.85;
  return 0;
}

export class Snowfall{
  constructor(scene){
    const count=750,seeds=new Float32Array(count*3);
    // A repeatable distribution keeps the flake positions stable between frames.
    let state=0x5e21;
    for(let i=0;i<seeds.length;i++){
      state=(Math.imul(state,1664525)+1013904223)>>>0;
      seeds[i]=state/4294967296;
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(seeds,3));
    this.uniforms={
      uSnowTime:{value:0},uSnowIntensity:{value:0},uSnowLight:{value:1},uViewportHeight:{value:720},
      uSnowBounds:{value:new THREE.Vector3(worldUnits(65),worldUnits(35),worldUnits(65))}
    };
    const material=new THREE.ShaderMaterial({
      uniforms:this.uniforms,transparent:true,depthWrite:false,
      vertexShader:`
        uniform float uSnowTime,uSnowIntensity,uViewportHeight;
        uniform vec3 uSnowBounds;
        varying float vSnowAlpha;
        void main(){
          float phase=position.x*27.0+position.z*19.0;
          vec3 drift=vec3(uSnowTime*(1.25+position.z*1.1),-uSnowTime*(1.2+position.y*1.85),uSnowTime*0.55);
          drift.x+=sin(uSnowTime*1.1+phase)*0.7;
          drift.z+=cos(uSnowTime*0.8+phase)*0.6;
          vec3 relative=mod(position*uSnowBounds+drift-cameraPosition+uSnowBounds*0.5,uSnowBounds)-uSnowBounds*0.5;
          vec4 view=viewMatrix*vec4(cameraPosition+relative,1.0);
          gl_Position=projectionMatrix*view;
          float depth=max(0.01,-view.z),range=length(relative);
          float fade=smoothstep(0.6,2.4,range)*(1.0-smoothstep(uSnowBounds.x*0.31,uSnowBounds.x*0.49,range));
          fade*=1.0-smoothstep(uSnowBounds.y*0.33,uSnowBounds.y*0.49,abs(relative.y));
          vSnowAlpha=fade*uSnowIntensity*(0.45+position.y*0.42);
          gl_PointSize=clamp(uViewportHeight*projectionMatrix[1][1]*(0.027+position.z*0.022)/depth,1.2,7.0);
        }`,
      fragmentShader:`
        uniform float uSnowLight;
        varying float vSnowAlpha;
        void main(){
          float radius=length(gl_PointCoord-vec2(0.5))*2.0;
          float alpha=vSnowAlpha*(1.0-smoothstep(0.12,1.0,radius));
          if(alpha<0.008)discard;
          gl_FragColor=vec4(vec3(0.70,0.82,0.95)*uSnowLight,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    this.mesh=new THREE.Points(geometry,material);
    this.mesh.name='Regional snowfall';
    this.mesh.frustumCulled=false;
    this.mesh.visible=false;
    this.mesh.renderOrder=13;
    scene.add(this.mesh);
  }
  update(dt,intensity,sunHeight,viewportHeight,enabled=true){
    const u=this.uniforms;
    if(!enabled){u.uSnowIntensity.value=0;this.mesh.visible=false;return;}
    if(intensity<=0&&u.uSnowIntensity.value===0)return;
    u.uSnowTime.value+=dt;
    const gust=.88+.12*Math.sin(u.uSnowTime.value*.17);
    u.uSnowIntensity.value+=(intensity*gust-u.uSnowIntensity.value)*weatherTransitionAmount(dt);
    if(u.uSnowIntensity.value<.005&&intensity===0)u.uSnowIntensity.value=0;
    u.uSnowLight.value=.25+.75*THREE.MathUtils.smoothstep(sunHeight,-.14,.2);
    u.uViewportHeight.value=viewportHeight;
    this.mesh.visible=u.uSnowIntensity.value>.004;
  }
  dispose(){
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
