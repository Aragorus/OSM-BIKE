import {overviewArea,overviewGrid} from './relief-overview.js?v=range30k1';

// Four 64-cell backdrop blocks around the map centre. The middle of each
// coarse interval gets an extra terrain sample in both directions. The
// edge rolls back to exactly the original height and linear edge midpoints.
export const detailHalf=128,detailSide=detailHalf*2+1;
export async function detailHeights(frame,read,signal,cx,cz,step,coarse){
  const grid=overviewGrid(frame,13,3100);
  const spacing=step/2,radius=detailHalf*spacing;
  const {jobs,left,top,width}=overviewArea(grid,cx,cz,radius+grid.span/512);
  const tiles=[];
  // The normal ride provider owns caching, fallbacks and cancellation.
  for(const {x,y} of jobs){
    signal.throwIfAborted();
    tiles[(y-top)*width+x-left]=await read(grid.zoom,x,y);
  }
  const sample=(i,j)=>tiles[Math.floor(j/512)*width+Math.floor(i/512)]?.[(j&511)*512+(i&511)];
  const xs=[],zs=[];
  for(let k=0;k<detailSide;k++){
    const [u,v]=grid.at(cx+(k-detailHalf)*spacing,cz+(k-detailHalf)*spacing);
    xs.push((u-left)*512-.5);zs.push((v-top)*512-.5);
  }
  const h=new Float32Array(detailSide*detailSide);
  for(let j=0;j<detailSide;j++){
    if(j&&j%40===0){await new Promise(resolve=>setTimeout(resolve,0));signal.throwIfAborted();}
    const y=Math.floor(zs[j]),v=zs[j]-y;
    for(let i=0;i<detailSide;i++){
      const x=Math.floor(xs[i]),u=xs[i]-x;
      const dem=(1-v)*((1-u)*sample(x,y)+u*sample(x+1,y))+v*((1-u)*sample(x,y+1)+u*sample(x+1,y+1));
      const k=(192+(j>>1))*513+192+(i>>1);
      const base=(coarse[k]+coarse[k+i%2]+coarse[k+513*(j%2)]+coarse[k+i%2+513*(j%2)])*.0625;
      const t=Math.min(1,Math.min(i,j,detailSide-1-i,detailSide-1-j)/26);
      h[j*detailSide+i]=Number.isFinite(dem)?base+(dem-base)*t*t*(3-2*t):base;
    }
  }
  return h;
}
