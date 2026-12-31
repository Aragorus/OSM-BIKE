import { TILE_SIZE } from './adt.js?v=river3';

export const DOLOMITES_ID = 25833;
export const CELLS = 64;
const stride = CELLS+1;
export const SUBDIVISIONS=4;
const fineStride=CELLS*SUBDIVISIONS+1;

export function decodeGrid(buffer,x,y) {
  if (buffer.byteLength !== stride**2*4) throw Error('Invalid Dolomites terrain tile length.');
  const view = new DataView(buffer);
  const values = Float32Array.from({length:stride**2},(_,i) => view.getFloat32(i*4,true));
  if (!values.every(Number.isFinite)) throw Error('Invalid Dolomites terrain tile elevation.');
  return {values,east:(32-x)*TILE_SIZE,north:(32-y)*TILE_SIZE};
}

// Use the same triangle diagonal as the rendered grid.
export function gridHeight({values,east,north,roadbed},x,z) {
  const u=(east-x)/TILE_SIZE*CELLS,v=(north-z)/TILE_SIZE*CELLS;
  const tolerance=1e-8;
  if (u < -tolerance || v < -tolerance || u > CELLS+tolerance || v > CELLS+tolerance) return null;
  const col=Math.max(0,Math.min(CELLS-1,Math.floor(u)));
  const row=Math.max(0,Math.min(CELLS-1,Math.floor(v)));
  const tx=Math.max(0,Math.min(1,u-col)),ty=Math.max(0,Math.min(1,v-row));
  if(roadbed?.cells[row*CELLS+col]){
    const r=SUBDIVISIONS,xx=tx*r,yy=ty*r,i=Math.min(r-1,Math.floor(xx)),j=Math.min(r-1,Math.floor(yy));
    const k=(row*r+j)*fineStride+col*r+i;
    return triangle(roadbed.heights,k,fineStride,xx-i,yy-j);
  }
  return triangle(values,row*stride+col,stride,tx,ty);
}
function triangle(values,i,width,tx,ty){
  const a=values[i],b=values[i+1],c=values[i+width],d=values[i+width+1];
  return tx+ty<=1 ? a+(b-a)*tx+(c-a)*ty : d+(c-d)*(1-tx)+(b-d)*(1-ty);
}

export function gridGeometry(grid) {
  if(grid.roadbed)return refinedGeometry(grid);
  const positions=new Float32Array(stride**2*3),indices=new Uint32Array(CELLS**2*6);
  const {east,north,values}=grid;
  for(let row=0;row<stride;row++) for(let col=0;col<stride;col++){
    const i=row*stride+col;
    positions.set([east-col*TILE_SIZE/CELLS,values[i],north-row*TILE_SIZE/CELLS],i*3);
    if(row<CELLS&&col<CELLS) indices.set([i,i+stride,i+1,i+1,i+stride,i+stride+1],(row*CELLS+col)*6);
  }
  return {grid,positions,indices,liquids:[],chunks:[{east,north,indexStart:0,indexEnd:indices.length}]};
}

// Apply only the vertices changed by the road builder. Values are global
// elevations in yards, indexed on the 1.905 m lattice within this tile.
export function applyRoadbed(grid,records){
  const r=SUBDIVISIONS,F=fineStride;
  if(records.length%2)throw Error('Truncated roadbed');
  const heights=grid.roadbed?.heights.slice()??new Float32Array(F*F).fill(NaN),cells=grid.roadbed?.cells.slice()??new Uint8Array(CELLS*CELLS);
  for(let k=0;k<records.length;k+=2){
    const i=records[k],h=records[k+1];
    if(!Number.isInteger(i)||i<0||i>=heights.length||!Number.isFinite(h))throw Error('Invalid roadbed sample');
    heights[i]=h;
    const x=i%F,z=Math.floor(i/F);
    for(let b=Math.max(0,Math.floor((z-1)/r));b<=Math.min(CELLS-1,Math.floor(z/r));b++)
    for(let a=Math.max(0,Math.floor((x-1)/r));a<=Math.min(CELLS-1,Math.floor(x/r));a++)
      cells[b*CELLS+a]=1;
  }
  for(let j=0;j<CELLS;j++)for(let i=0;i<CELLS;i++)if(cells[j*CELLS+i]){
    for(let b=0;b<=r;b++)for(let a=0;a<=r;a++){
      const index=(j*r+b)*F+i*r+a;
      if(Number.isNaN(heights[index]))heights[index]=triangle(grid.values,j*stride+i,stride,a/r,b/r);
    }
  }
  grid.roadbed={heights,cells};
}

function refinedGeometry(grid){
  const {east,north,values,roadbed:{heights,cells}}=grid;
  const r=SUBDIVISIONS,F=fineStride,step=TILE_SIZE/(F-1);
  const positions=[],indices=[],ids=new Int32Array(F*F).fill(-1);
  // A refined cell can contain either a fan or a full 4x4 road patch.
  // Retain its exact triangle range for local camera queries.
  const cellStarts=new Uint32Array(CELLS*CELLS+1);
  function vertex(x,z){
    const k=z*F+x;
    if(ids[k]>=0)return ids[k];
    const h=Number.isNaN(heights[k])?values[z/r*stride+x/r]:heights[k];
    ids[k]=positions.length/3;
    positions.push(east-x*step,h,north-z*step);
    return ids[k];
  }
  function quad(x,z,w){
    const a=vertex(x,z),b=vertex(x+w,z),c=vertex(x,z+w),d=vertex(x+w,z+w);
    indices.push(a,c,b,b,c,d);
  }
  for(let j=0;j<CELLS;j++)for(let i=0;i<CELLS;i++){
    const k=j*CELLS+i,x=i*r,z=j*r;
    cellStarts[k]=indices.length;
    if(cells[k]){
      for(let b=0;b<r;b++)for(let a=0;a<r;a++)quad(x+a,z+b,1);
      continue;
    }
    const left=i>0&&cells[k-1],right=i<CELLS-1&&cells[k+1];
    const top=j>0&&cells[k-CELLS],bottom=j<CELLS-1&&cells[k+CELLS];
    if(!left&&!right&&!top&&!bottom){quad(x,z,r);continue;}
    // Fan from the original diagonal midpoint. This stitches the two
    // resolutions without changing the plane of either coarse triangle.
    const center=positions.length/3,m=j*stride+i;
    positions.push(east-(x+r/2)*step,(values[m+1]+values[m+stride])/2,north-(z+r/2)*step);
    for(const [a,b,dx,dz,split] of [[x,z,0,1,left],[x,z+r,1,0,bottom],[x+r,z+r,0,-1,right],[x+r,z,-1,0,top]]){
      const inc=split?1:r;
      for(let t=0;t<r;t+=inc)indices.push(center,vertex(a+t*dx,b+t*dz),vertex(a+(t+inc)*dx,b+(t+inc)*dz));
    }
  }
  cellStarts[CELLS*CELLS]=indices.length;
  return {grid,cellStarts,positions:Float32Array.from(positions),indices:Uint32Array.from(indices),liquids:[],
    chunks:[{east,north,indexStart:0,indexEnd:indices.length}]};
}
