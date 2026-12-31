import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';

// Find the landing from the authored sheet itself. Flat ripple meshes are not
// emitters. Sampling the low band avoids placing mist at the model's pivot.
export function waterfallImpact(positions){
 let low=Infinity,high=-Infinity;for(let i=1;i<positions.length;i+=3){low=Math.min(low,positions[i]);high=Math.max(high,positions[i]);}const drop=high-low;if(drop<2.5)return null;
 const bottom=new THREE.Box3(),top=new THREE.Vector3();let count=0;
 for(let i=0;i<positions.length;i+=3){const p=new THREE.Vector3().fromArray(positions,i);if(p.y<=low+Math.max(.3,drop*.025))bottom.expandByPoint(p);if(p.y>=high-drop*.1){top.add(p);count++;}}
 const center=bottom.getCenter(new THREE.Vector3()),size=bottom.getSize(new THREE.Vector3()),flow=center.clone().sub(top.multiplyScalar(1/Math.max(1,count)));flow.y=0;if(flow.lengthSq()>1e-4)flow.normalize();
 center.addScaledVector(flow,.5);center.y+=.2;
 return {center:center.toArray(),width:THREE.MathUtils.clamp(Math.hypot(size.x,size.z),2,35),height:THREE.MathUtils.clamp(drop*.1,2,9)};
}

export class NativeWaterfallSpray{
 constructor(scene){
  this.scene=scene;this.time=0;this.fogVolumes=[];this.uniforms={...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),uTime:{value:0},uStrength:{value:1},uOpacity:{value:1},uClock:assetFadeClock,uColor:{value:new THREE.Color('#cbdce2')}};
  this.material=new THREE.ShaderMaterial({uniforms:this.uniforms,fog:true,transparent:true,depthWrite:false,side:THREE.DoubleSide,
   vertexShader:`attribute vec3 mistCenter;attribute vec2 mistSize;attribute float mistSeed;attribute float mistStart;uniform float uTime;uniform float uStrength;uniform float uClock;varying vec2 vMistUv;varying float vMistAlpha;
    #include <common>
    #include <fog_pars_vertex>
    void main(){float life=fract(mistSeed+uTime*.19);vec3 p=mistCenter;
     p.xz+=vec2(sin(mistSeed*63.7+life*2.1),cos(mistSeed*43.1+life*2.7))*mistSize.x*.26;
     p.y+=life*mistSize.y;float size=mistSize.x*mix(.18,.38,life)*(0.8+0.2*sqrt(uStrength));
     vec4 mvPosition=modelViewMatrix*vec4(p,1.0);mvPosition.xy+=position.xy*size*vec2(1.3,.85);gl_Position=projectionMatrix*mvPosition;
     float fade=clamp((uClock-mistStart)/1.5,0.0,1.0);vMistAlpha=smoothstep(0.0,.12,life)*(1.0-smoothstep(.35,1.0,life))*fade*fade*(3.0-2.0*fade);vMistUv=uv;
     #include <fog_vertex>
    }`,
   fragmentShader:`uniform float uStrength;uniform float uOpacity;uniform vec3 uColor;varying vec2 vMistUv;varying float vMistAlpha;
    #include <common>
    #include <fog_pars_fragment>
    void main(){vec2 p=(vMistUv-.5)*2.0;float soft=max(0.0,1.0-dot(p,p));float alpha=soft*soft*vMistAlpha*uStrength*uOpacity*.2;if(alpha<.002)discard;gl_FragColor=vec4(uColor,alpha);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
     #include <fog_fragment>
    }`});
 }
 sync(records,origin,matrixFor){
  const rows=[...records].filter(r=>r.loaded&&!r.disposed&&r.sprayImpact&&r.placements.length),signature=origin.x+'/'+origin.z+'/'+rows.map(r=>r.id+':'+r.signature).join('|');if(signature===this.signature)return;this.signature=signature;this.clear();
  const centers=[],sizes=[],seeds=[],starts=[],bounds=new THREE.Box3();
  for(const record of rows)for(const p of record.placements){const impact=record.sprayImpact,matrix=matrixFor(p,origin),center=new THREE.Vector3().fromArray(impact.center).applyMatrix4(matrix),scale=new THREE.Vector3().setFromMatrixScale(matrix),factor=Math.max(scale.x,scale.y,scale.z),width=impact.width*factor,height=impact.height*factor;
   bounds.expandByPoint(center.clone().addScalar(width+height));bounds.expandByPoint(center.clone().addScalar(-width-height));
   let seed=0;for(const ch of String(p.id))seed=(seed*31+ch.charCodeAt(0))>>>0;
   const start=record.loadFade?.starts.get(p.type+'/'+p.id)??assetFadeClock.value;
   const radius=Math.max(3,width*.9);
   this.fogVolumes.push({
    center:center.clone().add(new THREE.Vector3(0,height*.35,0)),
    radius,height:Math.max(1.5,height*.75),
    strength:()=>.035*Math.min(1,12/radius)*this.uniforms.uOpacity.value*THREE.MathUtils.smoothstep(assetFadeClock.value-start,0,1.5)
   });
   for(let i=0;i<24;i++){centers.push(...center.toArray());sizes.push(width,height);seeds.push((i*.61803398875+(seed%997)*.013)%1);starts.push(start);}
  }
  if(!seeds.length)return;const plane=new THREE.PlaneGeometry(1,1),geometry=new THREE.InstancedBufferGeometry();geometry.setIndex(plane.index);geometry.setAttribute('position',plane.attributes.position);geometry.setAttribute('uv',plane.attributes.uv);plane.dispose();
  for(const[name,array,size]of[['mistCenter',centers,3],['mistSize',sizes,2],['mistSeed',seeds,1],['mistStart',starts,1]])geometry.setAttribute(name,new THREE.InstancedBufferAttribute(new Float32Array(array),size));geometry.instanceCount=seeds.length;geometry.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere());
  this.mesh=new THREE.Mesh(geometry,this.material);this.mesh.name='Native waterfall impact mist';this.mesh.renderOrder=12;this.scene.add(this.mesh);
 }
 update(dt,settings,environment){this.time+=dt*settings.waterfallSpeed;this.uniforms.uTime.value=this.time;this.uniforms.uStrength.value=settings.sprayStrength;this.uniforms.uOpacity.value=settings.waterfallOpacity;if(environment?.uSky)this.uniforms.uColor.value.copy(environment.uSky.value).multiplyScalar(1.15);}
 clear(){this.fogVolumes.length=0;if(this.mesh){this.scene.remove(this.mesh);this.mesh.geometry.dispose();this.mesh=null;}}
 reset(){this.clear();this.signature=null;}
 dispose(){this.reset();this.material.dispose();}
}
