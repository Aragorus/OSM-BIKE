import {TILE_SIZE} from './adt.js?v=river3';
import {METRES_PER_WORLD_UNIT as M} from './units.js';

export const osmTiles='https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const wrap=(v,n)=>((v%n)+n)%n;

function mercator([lat,lon]){
  return [lon/360+.5,.5-Math.asinh(Math.tan(lat*Math.PI/180))/(2*Math.PI)];
}

// The map canvas already rotates with the bicycle. Convert OSM tile
// coordinates to the same east/south axes as the GPX overlay. Sampling
// both axes accounts for grid convergence on the prepared UTM routes.
export function navigationView(locate,x,z,scale,radius,fixedZoom){
  const [u,v]=mercator(locate(x,z)),delta=50/M;
  function basis(point){
    const [a,b]=mercator(point);
    return [(wrap(a-u+.5,1)-.5)/delta,(b-v)/delta];
  }
  const [a,b]=basis(locate(x-delta,z)),[c,d]=basis(locate(x,z-delta));
  const det=a*d-b*c;
  if(!(det>0)||!Number.isFinite(det))return null;
  const zoom=fixedZoom??Math.max(0,Math.min(19,Math.round(Math.log2(scale/(256*Math.sqrt(det))))));
  const n=2**zoom,k=scale/(det*n),cx=u*n,cy=v*n;
  const reach=radius*n/scale*Math.max(Math.hypot(a,c),Math.hypot(b,d));
  const tiles=[];
  for(let j=Math.max(0,Math.floor(cy-reach));j<=Math.min(n-1,Math.floor(cy+reach));j++){
    for(let i=Math.floor(cx-reach);i<=Math.floor(cx+reach);i++){
      const dx=i-cx,dy=j-cy;
      if(Math.hypot(Math.max(0,dx,-dx-1),Math.max(0,dy,-dy-1))>reach)continue;
      tiles.push({zoom,x:wrap(i,n),y:j,dx,dy});
    }
  }
  return {matrix:[k*d,-k*b,-k*c,k*a,0,0],tiles};
}

// Navigation consumes only imagery already decoded for terrain and road masks
// already painted for the ground. The OSM URL above is for the map picker.
export class EarthNavigation{
  constructor(locate,terrain,raster=null){
    this.raster=raster;this.satellite=true;this.layers=new Map();
    this.locate=locate;this.terrain=terrain;
  }
  layer(source,road=false,border=0,segments=[]){
    let canvas=this.layers.get(source);
    if(canvas){this.layers.delete(source);this.layers.set(source,canvas);return canvas;}
    const res=road?Math.max(256,source.width-2*border):256;
    canvas=new OffscreenCanvas(res,res);
    const c=canvas.getContext('2d');
    if(road){
      // Recolour the existing transparent road mask once per visible tile.
      c.drawImage(source,border,border,source.width-2*border,source.height-2*border,0,0,res,res);
      c.globalCompositeOperation='source-in';c.fillStyle='#fff4d6';c.fillRect(0,0,res,res);
      // Bridge decks and tunnel bores are separate from the ground mask.
      c.globalCompositeOperation='source-over';c.strokeStyle='#fff4d6';c.lineCap='round';
      const scale=res/TILE_SIZE;
      for(const row of segments){
        if(!row.bridge&&!row.tunnel)continue;
        c.globalAlpha=row.tunnel?.48:1;
        c.lineWidth=Math.max(.85,row[4]*scale);
        c.beginPath();c.moveTo(row[0]*scale,row[1]*scale);c.lineTo(row[2]*scale,row[3]*scale);c.stroke();
      }
    }else c.putImageData(new ImageData(source,256,256),0,0);
    this.layers.set(source,canvas);
    if(this.layers.size>16)this.layers.delete(this.layers.keys().next().value);
    return canvas;
  }
  regionalLayer(photo){
    const source=photo.detailRGB??photo.rgb;
    let canvas=this.layers.get(source);
    if(canvas)return canvas;
    const res=Math.sqrt(source.length/4),rgba=new Uint8ClampedArray(source);
    for(let i=3;i<rgba.length;i+=4)rgba[i]=rgba[i]?255:0;
    canvas=new OffscreenCanvas(res,res);canvas.getContext('2d').putImageData(new ImageData(rgba,res,res),0,0);
    this.layers.set(source,canvas);
    if(this.layers.size>16)this.layers.delete(this.layers.keys().next().value);
    return canvas;
  }
  draw(ctx,x,z,scale,radius){
    ctx.fillStyle='#445747';ctx.fillRect(-radius,-radius,2*radius,2*radius);
    let rasterComplete=false;
    if(this.satellite&&this.raster){
      // Never request oversampled Sentinel imagery. At distant zoom levels,
      // use the correct coarse pyramid level and leave local roads on top.
      let view=navigationView(this.locate,x,z,scale,radius);
      const nativeZoom=Math.min(13,Math.max(7,view?.tiles[0]?.zoom??13));
      if(view&&view.tiles[0]?.zoom!==nativeZoom)view=navigationView(this.locate,x,z,scale,radius,nativeZoom);
      const wide=true; // Missing imagery may be requested even at ordinary riding zoom.
      if(view){
        const images=view.tiles.map(tile=>{const pixels=this.raster(tile.x,tile.y,tile.zoom,wide);return pixels?this.layer(pixels):null;});
        rasterComplete=images.every(Boolean);
        // Reuse already-decoded local satellite imagery as the wide-area
        // fallback until the overview arrives, but cap the work at 1.5 km.
        if(nativeZoom<13&&radius*M/scale<=1500&&images.some(i=>!i)){
          const fallback=navigationView(this.locate,x,z,scale,radius,13);
          if(fallback)this.drawImages(ctx,fallback,fallback.tiles.map(tile=>{const pixels=this.raster(tile.x,tile.y);return pixels?this.layer(pixels):null;}));
        }
        this.drawImages(ctx,view,images);
      }
    }
    const size=TILE_SIZE*scale;
    for(const {surface,data,segments} of this.terrain.values()){
      if(!data?.grid)continue;
      const left=(x-data.grid.east)*scale,top=(z-data.grid.north)*scale;
      if(left>radius||top>radius||left+size< -radius||top+size< -radius)continue;
      if(this.satellite&&(data.grid.satellite?.detailRGB||data.grid.satellite?.provider||!rasterComplete&&data.grid.satellite?.rgb)){
        const layer=this.regionalLayer(data.grid.satellite);
        ctx.drawImage(layer,1,1,layer.width-2,layer.height-2,left,top,size+.25,size+.25);
      }
      if(!surface?.image)continue;
      if(data.grid.cover){
        ctx.drawImage(this.layer(surface.image,true,surface.border,segments),left,top,size+.25,size+.25);
      }else{
        const {image,border=0}=surface;
        ctx.drawImage(image,border,border,image.width-2*border,image.height-2*border,left,top,size+.25,size+.25);
      }
    }
  }
  drawImages(ctx,view,images){
    ctx.save();
    ctx.transform(...view.matrix);
    // Slight overlap prevents hairlines at rotated tile edges.
    const side=1+.8/Math.hypot(view.matrix[0],view.matrix[1]);
    view.tiles.forEach(({dx,dy},i)=>{if(images[i])ctx.drawImage(images[i],dx,dy,side,side);});
    ctx.restore();
  }
}
