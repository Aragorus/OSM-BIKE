import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {liquidCellExists,liquidMotion} from './liquids.js?v=river3';
import {twilightShader} from './sky-twilight.js?v=0.1.0-alpha.3-outland';
import {heightFogShader} from './height-fog.js?v=0.1.0-alpha.3-outland';

const CELL=1600/3/128,MIN_DROP=2.5,MAX_GAP=8;
const directions=[[1,0],[-1,0],[0,1],[0,-1]];
// Edges in world x/z order: east, west, north, south.
function edge(c,d){
  const x=c.x*CELL,z=c.z*CELL;
  return [
    [[x+CELL,c.h[1],z],[x+CELL,c.h[3],z+CELL]],
    [[x,c.h[0],z],[x,c.h[2],z+CELL]],
    [[x,c.h[2],z+CELL],[x+CELL,c.h[3],z+CELL]],
    [[x,c.h[0],z],[x+CELL,c.h[1],z]],
  ][d];
}
const level=e=>(e[0][1]+e[1][1])*.5;

// Only connect native wet surfaces. Missing terrain, dry hills, ordinary slopes,
// ocean waves and unknown downstream tiles cannot create speculative falls.
export function findWaterfalls(layers,groundHeight=()=>null,visibilityForLayer=()=>null){
  // The live OSM mesh already follows the refined waterbed. The native
  // 4-yard-cell waterfall detector must never reinterpret its finer lattice.
  layers=layers.filter(layer=>!layer.live);
  const cells=new Map(),falls=[];
  const motions=new Map(layers.map(layer=>[layer,liquidMotion(layer)])),rivers=layers.filter(layer=>motions.get(layer).kind==='river');
  if(!rivers.length)return falls;
  const bounds=l=>[l.east-(l.x+l.width)*CELL,l.east-l.x*CELL,l.north-(l.y+l.height)*CELL,l.north-l.y*CELL];
  const riverBounds=rivers.map(bounds),padding=MAX_GAP*CELL;
  for(const layer of layers){
    const motion=motions.get(layer);if(!['river','lake','ocean'].includes(motion.kind))continue;
    const box=bounds(layer);if(!riverBounds.some(b=>box[0]<=b[1]+padding&&box[1]>=b[0]-padding&&box[2]<=b[3]+padding&&box[3]>=b[2]-padding))continue;
    for(let y=0;y<layer.height;y++)for(let x=0;x<layer.width;x++)if(liquidCellExists(layer,x,y)){
      const a=y*(layer.width+1)+x,b=a+1,c=a+layer.width+1,d=c+1;
      const wx=Math.round((layer.east-(layer.x+x+1)*CELL)/CELL),wz=Math.round((layer.north-(layer.y+y+1)*CELL)/CELL);
      const cell={x:wx,z:wz,h:[layer.heights[d],layer.heights[c],layer.heights[b],layer.heights[a]],kind:motion.kind,flow:[motion.flows[a*2],motion.flows[a*2+1]],visibility:visibilityForLayer(layer)};
      const key=`${wx}/${wz}`,previous=cells.get(key);
      if(!previous||Math.max(...cell.h)>Math.max(...previous.h))cells.set(key,cell);
    }
  }
  for(const c of cells.values()){
    if(c.kind!=='river')continue;
    // Steep authored river quads already join the two levels. Dress that slope
    // with a moving sheet instead of duplicating it with a vertical wall.
    let steep=-1,drop=MIN_DROP;
    for(let d=0;d<4;d++){const delta=level(edge(c,d^1))-level(edge(c,d));if(delta>drop){drop=delta;steep=d;}}
    if(steep>=0){falls.push({top:edge(c,steep^1),bottom:edge(c,steep),direction:directions[steep],drop,visibility:[c.visibility]});continue;}
    for(let d=0;d<4;d++){
      const [dx,dz]=directions[d];if(c.flow[0]*dx+c.flow[1]*dz<.35)continue;
      const top=edge(c,d);
      for(let step=1;step<=MAX_GAP;step++){
        const lower=cells.get(`${c.x+dx*step}/${c.z+dz*step}`);if(!lower)continue;
        const bottom=edge(lower,d^1),drop=level(top)-level(bottom),run=(step-1)*CELL;
        if(drop<MIN_DROP||drop>100||drop/Math.max(CELL,run)<.6)break;
        if(top.some((p,i)=>p[1]-bottom[i][1]<MIN_DROP))break;
        let clear=true;
        // A gap must have a falling terrain profile below the connecting sheet.
        // Directly touching wet edges need no invented floor or landing height.
        if(step>1)for(let i=1;i<=step*2;i++){
          const t=i/(step*2+1),x=(top[0][0]+top[1][0])*.5+dx*run*t,z=(top[0][2]+top[1][2])*.5+dz*run*t;
          const floor=groundHeight(x,z),height=level(top)-drop*t;
          if(floor===null||!Number.isFinite(floor)||floor>height+.4){clear=false;break;}
        }
        if(clear)falls.push({top,bottom,direction:[dx,dz],drop,visibility:[c.visibility,lower.visibility]});
        break;
      }
    }
  }
  // Adjacent cells form one curtain, without artificial seams every four metres.
  const merged=[],close=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<.01);
  const straight=(a,b,c)=>{const u=b.map((v,i)=>v-a[i]),v=c.map((n,i)=>n-b[i]),cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];return Math.hypot(...cross)<.002*Math.hypot(...u)*Math.hypot(...v);};
  falls.sort((a,b)=>a.direction[0]-b.direction[0]||a.direction[1]-b.direction[1]||a.top[0][0]-b.top[0][0]||a.top[0][2]-b.top[0][2]);
  for(const fall of falls){
    const previous=merged.findLast(p=>close(p.top[1],fall.top[0])&&close(p.bottom[1],fall.bottom[0])&&straight(p.top[0],p.top[1],fall.top[1])&&straight(p.bottom[0],p.bottom[1],fall.bottom[1])&&p.direction.every((v,i)=>v===fall.direction[i]));
    if(previous){previous.top[1]=fall.top[1];previous.bottom[1]=fall.bottom[1];previous.visibility.push(...fall.visibility);}else merged.push(fall);
  }
  return merged;
}

const fogOutput=`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 fogRay=vWorld-uCamera;
  float edgeFog=smoothstep(abs(uFogRange.x),uFogRange.y,uFogRange.x<0.0?length(fogRay.xz):vFogDepth);
  float fog=applyHeightFog(fogRay,edgeFog);
  vec3 fogColor=linearToOutputTexel(vec4(uFog*twilightLight(normalize(fogRay)),1.0)).rgb;
  gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,fog);
  if(edgeFog<1.0)gl_FragColor.rgb+=linearToOutputTexel(vec4(1.0,0.82,0.58,1.0)).rgb*headlightMist(fogRay)*(1.0-edgeFog);
  gl_FragColor.a*=1.0-fog;
`;
const fragmentHeader=`varying vec3 vWorld;varying float vFogDepth;varying float vVisibility;uniform float uTime;uniform float uWaterfallSpeed;uniform float uWaterfallOpacity;uniform float uSprayStrength;uniform vec3 uNear;uniform vec3 uSky;uniform vec3 uSun;uniform vec3 uSunDirection;uniform vec3 uCamera;uniform vec3 uFog;uniform vec2 uFogRange;
${twilightShader}
${heightFogShader}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}`;

export class Waterfalls{
  constructor(scene,origin,uniforms){
    this.scene=scene;this.origin=origin;this.fogVolumes=[];
    this.sheetMaterial=new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:THREE.DoubleSide,
      vertexShader:`attribute float waterVisibility;varying float vVisibility;varying vec3 vWorld;varying float vFogDepth;varying vec2 vUv;uniform vec2 uOrigin;
        void main(){vVisibility=waterVisibility;vUv=uv;vWorld=position+vec3(uOrigin.x,0.0,uOrigin.y);vec4 mv=modelViewMatrix*vec4(position,1.0);vFogDepth=-mv.z;gl_Position=projectionMatrix*mv;}`,
      fragmentShader:`${fragmentHeader} varying vec2 vUv;
        void main(){float across=vWorld.x*0.71+vWorld.z*0.67;float bands=noise(vec2(across*2.2,vWorld.y*0.09+uTime*0.8*uWaterfallSpeed));float rush=noise(vec2(across*3.7,vWorld.y*0.9+uTime*5.0*uWaterfallSpeed));
          float foam=smoothstep(0.25,0.85,rush)*0.45+0.45;
          float edge=smoothstep(0.0,0.03,vUv.x)*(1.0-smoothstep(0.97,1.0,vUv.x));
          vec3 whiteWater=uSky*0.85+uSun*max(0.0,uSunDirection.y)*0.12;
          gl_FragColor=vec4(mix(uNear,whiteWater,foam),edge*(0.55+bands*0.30)*vVisibility*uWaterfallOpacity);${fogOutput}}`});
    this.sprayMaterial=new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
      vertexShader:`attribute float waterVisibility;varying float vVisibility;attribute float seed;attribute vec2 sprayDirection;attribute float sprayHeight;varying vec3 vWorld;varying float vFogDepth;varying float vLife;uniform float uTime;uniform float uWaterfallSpeed;uniform float uSprayStrength;uniform vec2 uOrigin;
        void main(){vVisibility=waterVisibility;float t=fract(seed+uTime*0.65*uWaterfallSpeed);vLife=1.0-t;vec3 p=position;p.xz+=sprayDirection*t*1.7;p.y+=sin(t*3.14159)*sprayHeight;vWorld=p+vec3(uOrigin.x,0.0,uOrigin.y);vec4 mv=modelViewMatrix*vec4(p,1.0);vFogDepth=-mv.z;gl_Position=projectionMatrix*mv;gl_PointSize=clamp(400.0/max(1.0,vFogDepth),1.0,22.0)*sqrt(uSprayStrength);}`,
      fragmentShader:`${fragmentHeader} varying float vLife;
        void main(){float radius=length(gl_PointCoord-0.5)*2.0;float alpha=(1.0-smoothstep(0.1,1.0,radius))*vLife*0.35*vVisibility*uWaterfallOpacity*uSprayStrength;if(alpha<0.01)discard;gl_FragColor=vec4(uSky,alpha);${fogOutput}}`});
  }
  rebuild(falls){
    this.clear();if(!falls.length)return;
    const positions=[],uv=[],spray=[],seeds=[],directions=[],heights=[];this.visibility=falls.map(fall=>[...new Set(fall.visibility||[])]);
    for(const fall of falls){
      const [a,b]=fall.bottom;
      const refs=fall.visibility||[];
      const height=Math.min(6,Math.max(1.5,fall.drop*.15));
      const radius=Math.max(3,Math.hypot(a[0]-b[0],a[2]-b[2])*.65);
      this.fogVolumes.push({
        center:new THREE.Vector3((a[0]+b[0])*.5-this.origin.x,(a[1]+b[1])*.5+height*.4,(a[2]+b[2])*.5-this.origin.z),
        radius,height,
        strength:()=>.03*Math.min(1,12/radius)*this.sheetMaterial.uniforms.uWaterfallOpacity.value*Math.min(1,...refs.map(ref=>ref?.value??1))
      });
      // Lift over the native river slope to avoid coplanar flicker. A tiny push
      // downstream also keeps touching-edge curtains off the cliff's face.
      const corners=[...fall.top,...fall.bottom].map(p=>[p[0]-this.origin.x+fall.direction[0]*.06,p[1]+.04,p[2]-this.origin.z+fall.direction[1]*.06]);
      const coords=[[0,0],[1,0],[0,fall.drop],[1,fall.drop]];
      for(const i of [0,2,1,1,2,3]){positions.push(...corners[i]);uv.push(...coords[i]);}
      for(let i=0;i<8;i++){
        const t=(i+.5)/8,a=fall.bottom[0],b=fall.bottom[1];spray.push(a[0]+(b[0]-a[0])*t-this.origin.x,a[1]+(b[1]-a[1])*t+.08,a[2]+(b[2]-a[2])*t-this.origin.z);
        seeds.push((i*.61803398875+Math.abs(a[0]*.13+a[2]*.07))%1);directions.push(...fall.direction);heights.push(Math.min(2.5,fall.drop*.15));
      }
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setAttribute('waterVisibility',new THREE.Float32BufferAttribute(new Float32Array(positions.length/3),1));
    this.sheet=new THREE.Mesh(geometry,this.sheetMaterial);this.sheet.name='River waterfalls';this.sheet.renderOrder=11;this.scene.add(this.sheet);
    const particles=new THREE.BufferGeometry();particles.setAttribute('position',new THREE.Float32BufferAttribute(spray,3));particles.setAttribute('seed',new THREE.Float32BufferAttribute(seeds,1));particles.setAttribute('sprayDirection',new THREE.Float32BufferAttribute(directions,2));particles.setAttribute('sprayHeight',new THREE.Float32BufferAttribute(heights,1));particles.setAttribute('waterVisibility',new THREE.Float32BufferAttribute(new Float32Array(spray.length/3),1));particles.computeBoundingSphere();particles.boundingSphere.radius+=4;
    this.spray=new THREE.Points(particles,this.sprayMaterial);this.spray.name='Waterfall spray';this.spray.renderOrder=12;this.scene.add(this.spray);this.updateVisibility();
  }
  updateVisibility(){if(!this.sheet)return;for(const [mesh,count]of [[this.sheet,6],[this.spray,8]]){const attribute=mesh.geometry.attributes.waterVisibility;let changed=false;this.visibility.forEach((refs,i)=>{const value=Math.fround(Math.min(1,...refs.map(ref=>ref?.value??1)));if(attribute.array[i*count]!==value){attribute.array.fill(value,i*count,(i+1)*count);changed=true;}});if(changed)attribute.needsUpdate=true;}}
  clear(){this.fogVolumes.length=0;for(const mesh of [this.sheet,this.spray])if(mesh){this.scene.remove(mesh);mesh.geometry.dispose();}this.sheet=this.spray=null;}
  dispose(){this.clear();this.sheetMaterial.dispose();this.sprayMaterial.dispose();}
}
