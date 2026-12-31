import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

// Original cutout assets. Each climate shares one four-panel atlas and
// one wide distant strip. Values are linear multipliers of the local tint.
// profile, blades per tuft, root spread, leaf half-width (px), curl, stalks
const styles=[
  ['Fine meadow',64,.24,1.25,.21,3],
  ['Wild oats',48,.17,.98,.30,8],
  ['Upland fescue',78,.21,.97,.18,2],
  ['Arching grass',38,.19,2.50,.39,3],
  ['Dry bunchgrass',51,.14,1.09,.27,6],
  ['Rushes',42,.29,1.60,.09,5]
];
const cache=new Map();
export function bladeAtlas(variant,distant=false){
  const key=variant+':'+distant;
  if(cache.has(key))return cache.get(key);
  const [name,blades,spread,width,curl,stalks]=styles[variant];
  const W=512,H=distant?256:512,bytes=new Uint8ClampedArray(W*H*4);
  // Edge padding carries leaf light through the lower mips.
  for(let i=0;i<bytes.length;i+=4){bytes[i]=185;bytes[i+1]=188;bytes[i+2]=158;}
  let seed=34172+variant*4537;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let patch=0;patch<(distant?10:4);patch++){
    const ox=distant?0:256*(patch%2),oy=distant?0:256*(patch>>1);
    const span=distant?512:256;
    const origin=distant?(patch+.45+random()*.2)*51:128;
    const factor=distant?.34:1,wind=(random()-.5)*.23;
    const n=Math.floor(blades*(distant?.65:.76+.34*random()));
    const stature=.76+.24*random();
    const ink=(x,y,r,light,warm,gold)=>{
      if(y<0||y>=252)return;
      for(let j=Math.max(3,Math.floor(x-r));j<=Math.min(span-4,Math.ceil(x+r));j++){
        const a=Math.min(1,r+.5-Math.abs(j+.5-x))*255;
        const k=4*((oy+y)*W+ox+j);
        if(a<=bytes[k+3])continue;
        bytes[k]=light*(warm+(gold?.19:0));bytes[k+1]=light;
        bytes[k+2]=light*(gold?.66:.83);bytes[k+3]=a;
      }
    };
    for(let i=0;i<n;i++){
      const head=i<stalks,root=(random()+random()-1)*spread,dir=random()*2-1;
      const foot=origin+root*256*factor;
      const sway=wind+(head?.15:curl)*(dir+.68*root/spread);
      const bend=(random()-.5)*.17;
      const tip=T.MathUtils.clamp(foot+sway*256*factor,6,span-6);
      const h=Math.floor(244*stature*(head?.81+.18*random():.35+.46*random()-.19*Math.abs(dir)));
      const w=head?.78:width*(.63+.8*random()),warm=.90+.19*random();
      const exposure=.68+.32*random();
      for(let y=0;y<h;y++){
        const t=y/h;
        const x=foot+(tip-foot)*t*(.33+.67*t)+256*factor*bend*t*(1-t);
        const r=(head?w:w*(1-.95*t*t))*(distant?.83:1);
        const light=(71+184*Math.sqrt(t))*exposure;
        ink(x,y,r,light,warm,false);
        // Paired tapering spikelets on alternate sides of each culm.
        if(head&&t>.75&&y%5===0){
          const sign=y%10===0?1:-1,length=5+Math.floor(random()*4);
          for(let k=0;k<length;k++){
            const s=k/length;
            ink(x+sign*s*(variant===1?6:3)*factor,y+k,.55+.78*Math.sin(s*Math.PI),light,warm,true);
          }
        }
      }
    }
  }
  const map=new T.DataTexture(new Uint8Array(bytes.buffer),W,H);
  map.name=name+(distant?' · distant':' · near');
  map.generateMipmaps=true;map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.needsUpdate=true;
  cache.set(key,map);
  return map;
}

// One camera and one lighting pass. Perspective interpolation of clip X
// puts the divider at the centre regardless of pixel ratio or render scale.
export const splitWoW={value:0};
export function splitGrass(material,side){
  const before=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    before.call(this,shader,renderer);
    shader.uniforms.uGrassHalf=side;
    shader.vertexShader='varying float vGrassClipX;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nvGrassClipX=gl_Position.x;');
    shader.fragmentShader='varying float vGrassClipX; uniform float uGrassHalf;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\nif((uGrassHalf<0. && vGrassClipX>=0.)||(uGrassHalf>0. && vGrassClipX<0.))discard;');
  };
  material.customProgramCacheKey=()=>key+'-grass-split';
}
