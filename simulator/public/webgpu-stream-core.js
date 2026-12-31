// Deterministic corridor used on both CPU and GPU. Metres, not map degrees.
export const TILE=96, GRID=96, ROAD_STEPS=192, ROAD_WIDTH=9.6, COLS=5, ROWS=5;
export const roadX=z=>15*Math.sin(z*.012)+5*Math.sin(z*.034);
export const roadGrade=z=>5*Math.sin(z*.009)+1.4*Math.sin(z*.038);
export function terrainHeight(x,z){const d=Math.abs(x-roadX(z));const f=Math.min(1,Math.max(0,(d-6)/26));const blend=f*f*(3-2*f);return roadGrade(z)+blend*(9*Math.sin(x*.018+z*.013)+4*Math.cos(x*.041-z*.019)+.00085*d*d+1.6*Math.sin(x*.093+z*.074));}
export function terrainNormal(x,z,delta=.45){const dx=(terrainHeight(x+delta,z)-terrainHeight(x-delta,z))/(2*delta),dz=(terrainHeight(x,z+delta)-terrainHeight(x,z-delta))/(2*delta),n=Math.hypot(dx,1,dz);return [-dx/n,1/n,-dz/n];}
export function topology(nx,nz){const count=(nx+1)*(nz+1),Index=count>65535?Uint32Array:Uint16Array,ids=new Index(nx*nz*6);let p=0;for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i,b=a+nx+1;ids[p++]=a;ids[p++]=b;ids[p++]=a+1;ids[p++]=a+1;ids[p++]=b;ids[p++]=b+1;}return ids;}
export const tileOrigin=(col,row)=>[(col-.5)*TILE,row*TILE];
// CPU baseline fills the same grid, terrain normals and conforming road ribbon.
export function generateCPU({nx,nz,x0,z0,width,road=false,positions,normals}){for(let j=0,k=0;j<=nz;j++){const z=z0+j*TILE/nz;for(let i=0;i<=nx;i++,k+=3){const u=i*width/nx,x=road?roadX(z)+u-width/2:x0+u;positions[k]=x-x0;positions[k+1]=terrainHeight(x,z)+(road?.045:0);positions[k+2]=z-z0;const n=terrainNormal(x,z);normals[k]=n[0];normals[k+1]=n[1];normals[k+2]=n[2];}}}
export function seeded(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);}
export function tileSeed(col,row){return (Math.imul(col+321,73856093)^Math.imul(row+789,19349663))>>>0;}
