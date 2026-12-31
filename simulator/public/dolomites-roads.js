import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';
import {twoTrack,terrainRoadTexture,NATURAL_PATH_MATERIAL} from './local-ground.js?v=ground-parallax-safe1';

export const naturalWear=row=>terrainRoadTexture(row.surface??(row[5]?'gravel':'road'),row.attrs,row.roadClass,row.subclass)===NATURAL_PATH_MATERIAL;

// Signed lateral distance, dash phase and validity. A one-texel guard band
// makes bilinear samples agree at tile boundaries. The road is shaded on
// the terrain itself so no pair of triangles competes for the same depth.
export function markingPixels(segments=[],plan){
  const paths=segments.filter(p=>!p.bridge&&!p.tunnel&&(twoTrack(p.attrs,p.roadClass)||naturalWear(p)||(p.paint?p.paint!=='none':p.length===10)));
  if(!paths.length)return null;
  const n=514,scale=512/TILE_SIZE,bytes=new Uint8Array(n*n*4);
  const nearest=new Float32Array(n*n).fill(100);
  let painted=false;
  for(const row of paths){
    const [x,z,u,v,width,,station]=row;
    const track=twoTrack(row.attrs,row.roadClass),trail=naturalWear(row);
    const len=Math.hypot(u-x,v-z);
    if(len<.001)continue;
    const dx=(u-x)/len,dz=(v-z)/len;
    const left=Math.max(0,Math.floor((Math.min(x,u)-(width*.5+5/M))*scale)-3);
    const right=Math.min(n-1,Math.ceil((Math.max(x,u)+(width*.5+5/M))*scale)+3);
    const top=Math.max(0,Math.floor((Math.min(z,v)-(width*.5+5/M))*scale)-3);
    const bottom=Math.min(n-1,Math.ceil((Math.max(z,v)+(width*.5+5/M))*scale)+3);
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      const a=(i-.5)/scale-x,b=(j-.5)/scale-z;
      const axial=a*dx+b*dz;
      if(axial<-.7||axial>len+.7)continue;
      const t=Math.max(0,Math.min(len,axial));
      const d=Math.hypot(a-t*dx,b-t*dz)*M,k=j*n+i;
      if(d>Math.max(8,width*M/2+4)||d>=nearest[k])continue;
      nearest[k]=d;painted=true;
      const signed=(a*dz-b*dx<0?-d:d)*7.3/(width*M);
      const encoded=Math.max(0,Math.min(65535,Math.round((signed+8)*4096)));
      bytes[4*k]=encoded>>>8;bytes[4*k+1]=encoded&255;

      const lanes=track||trail||row.paint==='edge'?1:Math.max(2,Math.min(8,Math.round(row.attrs?.lanes??2)));
      bytes[4*k+2]=trail?Math.min(31,Math.max(1,Math.round(width*M/.2))):(lanes-1)*32+(row.paint==='edge'?0:Math.round(15.5+15.5*Math.sin((station+t*M)*Math.PI/4)));
      bytes[4*k+3]=track?230:trail?204:255;
    }
  }
  if(!painted)return null;
  // Reject discontinuities between unrelated distance fields before the
  // GPU interpolates through zero. Work in metres so narrow paths keep
  // their true centreline. Invalidate both sides of each broken pair.
  const limit=1.55*M/scale;
  function check(k,l){
    if(nearest[l]===100)return;
    const i=4*k,j=4*l;
    const flip=(bytes[i]^bytes[j])&128;
    const jump=flip?nearest[k]+nearest[l]:Math.abs(nearest[k]-nearest[l]);
    if(jump>limit||(bytes[i+2]>>5)!==(bytes[j+2]>>5))bytes[i+3]=bytes[j+3]=0;
  }
  for(let k=0;k<n*n;k++)if(nearest[k]!==100){
    if(k%n)check(k,k-1);
    if(k>=n)check(k,k-n);
  }
  // Zero validity only. Zeroing signed distance produces phantom edge lines
  // where the shader filters a valid sample against the junction mask.
  for(const {p:[x,z],radius} of plan?.junctions??[]){
    const u=x*scale/M+.5,v=z*scale/M+.5,r=(radius+.65)*scale/M;
    for(let j=Math.max(0,Math.floor(v-r));j<=Math.min(n-1,v+r);j++)
      for(let i=Math.max(0,Math.floor(u-r));i<=Math.min(n-1,u+r);i++)
        if((i-u)**2+(j-v)**2<=r*r)bytes[4*(j*n+i)+3]=0;
  }
  return bytes;
}
export function routeMarkings(segments=[],plan){
  const bytes=plan?.markings===undefined?markingPixels(segments,plan):plan.markings;
  if(!bytes)return null;
  const texture=new T.DataTexture(bytes,514,514);
  texture.magFilter=texture.minFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

// Only OSM major ways carry chainage, terrain-derived endpoint heights and
// a way ID. The active GPX never enters the road or terrain builder.
export function gradeRoads(grid,segments=[]){
  const paths=segments.filter(p=>p.length>=10);
  if(!paths.length)return;
  const step=TILE_SIZE/64;
  const nearest=new Float32Array(65*65).fill(22),target=new Float32Array(65*65);
  for(const [x,z,u,v,,,s,h,y] of paths){
    const dx=u-x,dz=v-z,len2=dx*dx+dz*dz;
    if(len2<.0001)continue;
    const minX=Math.max(0,Math.floor(Math.min(x,u)/step)-3),maxX=Math.min(64,Math.ceil(Math.max(x,u)/step)+3);
    const minZ=Math.max(0,Math.floor(Math.min(z,v)/step)-3),maxZ=Math.min(64,Math.ceil(Math.max(z,v)/step)+3);
    for(let j=minZ;j<=maxZ;j++)for(let i=minX;i<=maxX;i++){
      const a=i*step-x,b=j*step-z,t=Math.min(1,Math.max(0,(a*dx+b*dz)/len2));
      const d=Math.hypot(a-t*dx,b-t*dz)*M,k=j*65+i;
      if(d>=nearest[k])continue;
      nearest[k]=d;target[k]=(h+t*(y-h))/M;
    }
  }
  grid.values.forEach((v,k)=>{
    const t=Math.min(1,(22-nearest[k])/13);
    grid.values[k]=v+(target[k]-v)*t*t*(3-2*t);
  });
  grid.clearRoad=(x,z)=>{
    const i=grid.east-x/M,j=grid.north-z/M;
    return !paths.some(([a,b,c,d,w])=>{
      const dx=c-a,dz=d-b;
      const t=Math.max(0,Math.min(1,((i-a)*dx+(j-b)*dz)/(dx*dx+dz*dz||1)));
      return (i-a-t*dx)**2+(j-b-t*dz)**2<(w/2+3/M)**2;
    });
  };
}
