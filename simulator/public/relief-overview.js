import {regionalCandidates,validPixel} from './regional-imagery.js?v=regional-landscape1';
import {MAX_DISTANT_IMAGERY_RANGE} from './osm-distance.js?v=range30k1';

// The central 32 ride tiles retain their original spacing for edge stitching.
// Stretch only the two outer bands. No extra rows or columns are needed.
export const VIEW_RANGE=MAX_DISTANT_IMAGERY_RANGE;
// Cover the 30 km disc as the rider moves between relief refreshes. The
// central sampling grid is unchanged; only the outer terrain ring stretches.
export const COARSE_PHOTO_RANGE=VIEW_RANGE+4000;
export function reliefAxis(step){
  return Float64Array.from({length:513},(_,i)=>{
    const d=i-256;
    return step*(i+Math.sign(d)*2.5*Math.max(0,Math.abs(d)-128));
  });
}

// Keep request counts bounded at high latitudes. Web Mercator x wraps, y does not.
export function overviewGrid(frame,zoom,minSpan){
  while(zoom>0&&frame.tiles(zoom).span<minSpan)zoom--;
  return {...frame.tiles(zoom),zoom};
}
export function overviewArea(grid,cx,cz,radius){
  const [u,v]=grid.at(cx,cz),r=radius/grid.span;
  const left=Math.floor(u-r),top=Math.floor(v-r);
  const width=Math.floor(u+r)-left+1,height=Math.floor(v+r)-top+1;
  const jobs=[];
  for(let y=top;y<top+height;y++)for(let x=left;x<left+width;x++){
    if(y>=0&&y<grid.n)jobs.push({x,y,d:(x+.5-u)**2+(y+.5-v)**2});
  }
  jobs.sort((a,b)=>a.d-b.d);
  return {left,top,width,height,jobs};
}

// Match the local Sentinel-2 source and attribution. Decode at most two
// low-priority tiles concurrently. The map cache owns persistent reuse.
export function regionalOverviewPlan(frame,cx,cz){
  // Do not request metre-scale imagery all the way to the horizon. A bounded
  // 13 km swath supplies the middle distance, with a single <=2048px texture.
  const grid=overviewGrid(frame,14,2400),area=overviewArea(grid,cx,cz,6500);
  const pixels=Math.min(512,Math.floor(2048/Math.max(area.width,area.height)));
  return {grid,...area,pixels};
}
async function regionalOverview(frame,source,cx,cz,signal){
  if(!regionalCandidates(...frame.inverse(cx,cz)).length)return null;
  const {grid,left,top,width,height,jobs,pixels}=regionalOverviewPlan(frame,cx,cz);
  const deadline=AbortSignal.any([signal,AbortSignal.timeout(26000)]),loaded=new Map(),providers=new Set();
  // One background source slot, shared with the near terrain imagery queue.
  // Return partial coverage when a provider is slow; the existing vista fills
  // the remainder. No new terrain geometry or OSM requests are involved.
  for(const {x,y} of jobs){
    if(deadline.aborted)break;
    const [wx,wz]=grid.world(x+.5,y+.5);
    for(const id of regionalCandidates(...frame.inverse(wx,wz))){
      if(id==='geodanmark'&&!await source.configured())continue;
      if(deadline.aborted)break;
      const image=await source.load(id,grid.zoom,x,y,id==='naip'?512:256,true,deadline);
      if(image){loaded.set(x+'/'+y,{image,x,y,id});providers.add(id);break;}
    }
  }
  signal.throwIfAborted();if(!loaded.size)return null;
  const canvas=new OffscreenCanvas(width*pixels,height*pixels),ctx=canvas.getContext('2d');
  const scratch=new OffscreenCanvas(pixels,pixels),c=scratch.getContext('2d',{willReadFrequently:true});
  // Feather the edges of any unavailable neighbouring tile. This prevents
  // rectangular holes or stark source boundaries in the distant texture.
  for(const {image,x,y,id} of loaded.values()){
    signal.throwIfAborted();
    c.clearRect(0,0,pixels,pixels);c.drawImage(image,0,0,pixels,pixels);
    const data=c.getImageData(0,0,pixels,pixels),rgba=data.data;
    const neighbours=[[-1,0],[1,0],[0,-1],[0,1]].map(([dx,dy])=>loaded.get((x+dx)+'/'+(y+dy))?.id===id);
    const feather=Math.max(8,Math.round(pixels*.065));
    for(let j=0;j<pixels;j++)for(let i=0;i<pixels;i++){
      const k=(j*pixels+i)*4;
      if(!validPixel(rgba[k],rgba[k+1],rgba[k+2],rgba[k+3])){rgba[k+3]=0;continue;}
      const d=Math.min(neighbours[0]?feather:i,neighbours[1]?feather:pixels-1-i,neighbours[2]?feather:j,neighbours[3]?feather:pixels-1-j);
      const t=Math.max(0,Math.min(1,d/feather));rgba[k+3]=255*t*t*(3-2*t);
    }
    c.putImageData(data,0,0);ctx.drawImage(scratch,(x-left)*pixels,(y-top)*pixels);
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  const [x,z]=grid.world(left,top);
  return {canvas,bounds:[x,z,1/(width*grid.span),1/(height*grid.span)],providers:[...providers]};
}
export function backdropSource(frame,signal,loader,detail=false,source=null){
  const grid=detail?overviewGrid(frame,13,3100):overviewGrid(frame,11,COARSE_PHOTO_RANGE/2);
  return async(cx,cz,requestSignal=signal)=>{
    const active=AbortSignal.any([signal,requestSignal]);
    if(detail&&source){
      const image=await regionalOverview(frame,source,cx,cz,active).catch(()=>null);
      active.throwIfAborted();
      if(image)return image;
    }
    const {left,top,width,height,jobs}=overviewArea(grid,cx,cz,detail?4800:COARSE_PHOTO_RANGE);
    const canvas=new OffscreenCanvas(width*256,height*256);
    const ctx=canvas.getContext('2d');
    const deadline=AbortSignal.any([active,AbortSignal.timeout(14000)]);
    let drawn=0;
    async function paint(){
      while(jobs.length&&!deadline.aborted){
        const {x,y}=jobs.shift(),u=(x%grid.n+grid.n)%grid.n;
        const url='https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/'+grid.zoom+'/'+y+'/'+u+'.jpg';
        try{
          const r=await loader.fetch('satellite',url,{credentials:'omit',priority:'low',
            signal:AbortSignal.any([deadline,AbortSignal.timeout(4500)])});
          if(!r.ok)continue;
          const bitmap=await createImageBitmap(await r.blob());
          try{ctx.drawImage(bitmap,(x-left)*256,(y-top)*256,256,256);drawn++;}
          finally{bitmap.close();}
        }catch{/* Leave the original relief visible where imagery is missing. */}
      }
    }
    await Promise.all([paint(),paint()]);
    active.throwIfAborted();
    if(!drawn)return null;
    const [x,z]=grid.world(left,top);
    return {canvas,bounds:[x,z,1/(width*grid.span),1/(height*grid.span)]};
  };
}

// A sharper global EOX overlay for the distant terrain. Unlike the near
// orthophotos, this has no road, vegetation, building or elevation dependency.
// Bound the atlas to 15x15 native 256px tiles (<=3840px) at every latitude.
export function distantImageryPlan(frame,cx,cz,range){
  const grid=overviewGrid(frame,14,Math.max(1000,range/7));
  return {grid,...overviewArea(grid,cx,cz,range),pixels:256};
}
export function distantBackdropSource(frame,signal,loader){
  // The preceding atlas is already decoded and can be copied when the rider
  // crosses a refresh boundary. Keep only the most recent image.
  let previous=null,generation=0;
  return async(cx,cz,range,requestSignal=signal,onProgress=()=>{})=>{
    const current=++generation;
    if(!range){previous=null;return null;}
    const active=AbortSignal.any([signal,requestSignal]);
    const {grid,left,top,width,height,jobs,pixels}=distantImageryPlan(frame,cx,cz,range);
    const canvas=new OffscreenCanvas(width*pixels,height*pixels),ctx=canvas.getContext('2d');
    const times=new Uint8Array(width*height*4),started=performance.now()-4000;
    const [x,z]=grid.world(left,top),bounds=[x,z,1/(width*grid.span),1/(height*grid.span)];
    const image={canvas,times,width,height,bounds,range,started,left,top,zoom:grid.zoom};
    const deadline=AbortSignal.any([active,AbortSignal.timeout(90000)]);
    let pending=[],last=0,count=0;
    function flush(){
      if(active.aborted||current!==generation||!pending.length)return;
      const arrival=Math.min(254,Math.max(0,Math.round((performance.now()-started)/400)));
      for(const index of pending){times[index*4]=arrival;times[index*4+3]=255;}
      pending=[];last=performance.now();previous=image;onProgress(image);
    }
    // Tile addresses match exactly at the same zoom. Retain the original
    // fade time (already completed for tiles that arrived >4 seconds ago).
    if(previous?.zoom===grid.zoom&&!active.aborted){
      const old=previous;
      for(const {x,y} of jobs){
        const i=x-old.left,j=y-old.top,oldIndex=4*(j*old.width+i);
        if(i<0||j<0||i>=old.width||j>=old.height||!old.times[oldIndex+3])continue;
        ctx.drawImage(old.canvas,i*pixels,j*pixels,pixels,pixels,(x-left)*pixels,(y-top)*pixels,pixels,pixels);
        const index=4*((y-top)*width+x-left);
        times[index]=Math.max(0,Math.min(254,Math.round((old.started+old.times[oldIndex]*400-started)/400)));
        times[index+3]=255;count++;
      }
      if(count){previous=image;last=performance.now();onProgress(image);}
    }
    async function paint(){
      while(jobs.length&&!deadline.aborted&&current===generation){
        const {x,y}=jobs.shift(),u=(x%grid.n+grid.n)%grid.n;
        if(times[4*((y-top)*width+x-left)+3])continue;
        const url='https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/'+grid.zoom+'/'+y+'/'+u+'.jpg';
        try{
          const r=await loader.fetch('satellite',url,{credentials:'omit',priority:'low',signal:AbortSignal.any([deadline,AbortSignal.timeout(5000)])});
          if(!r.ok||active.aborted||current!==generation)continue;
          const bitmap=await createImageBitmap(await r.blob());
          try{
            if(active.aborted||current!==generation)continue;
            ctx.drawImage(bitmap,(x-left)*pixels,(y-top)*pixels,pixels,pixels);
            pending.push((y-top)*width+x-left);count++;
            // Limit expensive uploads of the same progressively painted atlas.
            if(count===1||performance.now()-last>=1200)flush();
          }finally{bitmap.close();}
        }catch{/* Coarse imagery remains underneath unavailable tiles. */}
      }
    }
    await Promise.all([paint(),paint()]);
    flush();active.throwIfAborted();return current===generation&&count?image:null;
  };
}
