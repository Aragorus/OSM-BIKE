// Shared deterministic vegetation placement reference for CPU/GPU experiment.
import {TILE,roadX,terrainHeight} from './webgpu-stream-core.js';
export const CLEARANCE={grass:5.4,trunk:9,leaf:9};
// 32-bit integer avalanche, with 24-bit output exactly representable in f32.
export function random01(seed,index,channel){let v=(seed^Math.imul(index+1,0x9e3779b9)^Math.imul(channel+1,0x85ebca6b))>>>0;v=Math.imul(v^(v>>>16),0x7feb352d)>>>0;v=Math.imul(v^(v>>>15),0x846ca68b)>>>0;v=(v^(v>>>16))>>>0;return (v>>>8)/16777216;}
export function vegetationCover(x,z){return Math.max(0,Math.min(1,.52+.27*Math.sin(x*.035+Math.sin(z*.018))+.20*Math.cos(z*.047-x*.021)));}
export function placement(type,seed,i,x0,z0){const j=type==='leaf'?i%3:0,index=type==='leaf'?Math.floor(i/3):i;const r=c=>random01(seed,index,c),z=z0+r(0)*TILE,rx=roadX(z),d=CLEARANCE[type],left=Math.max(0,Math.min(TILE,rx-d-x0)),right=Math.max(0,Math.min(TILE,x0+TILE-rx-d)),a=r(1)*(left+right),x=x0+(a<left?a:TILE-right+a-left),cover=vegetationCover(x,z),y=terrainHeight(x,z),angle=r(2)*Math.PI*2;
  if(type==='grass'){const scale=(.55+r(3)*.95)*(.68+.55*cover);return {root:[x-x0,y-.02,z-z0,angle],scale:[scale,scale,scale,cover]};}
  const scale=(.7+r(3)*1.25)*(.80+.35*cover);if(type==='trunk')return {root:[x-x0,y+2.6*scale,z-z0,angle],scale:[.32*scale,5.2*scale,.32*scale,cover]};
  const branch=angle+j*2.1;return {root:[x+Math.sin(branch)*scale*.85-x0,y+(3.2+j*.64)*scale,z+Math.cos(branch)*scale*.85-z0,angle+j*.6],scale:[4*scale,3.8*scale,4*scale,cover]};
}
export function fillVegetation(type,seed,x0,z0,roots,scales){for(let i=0;i<roots.length/4;i++){const p=placement(type,seed,i,x0,z0);roots.set(p.root,i*4);scales.set(p.scale,i*4);}}
