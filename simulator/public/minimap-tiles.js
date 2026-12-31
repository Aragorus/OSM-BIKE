import {fetchAsset,configureAssetSources} from './assets.js?v=0.1.0-alpha.3-outland';
import {decodeAsset} from './asset-decode.js?v=ride-balance1';
import {decodeBLP} from './blp.js?v=0.1.0-alpha.3-outland';
import {tileWindow} from './tile-window.js?v=0.1.0-alpha.3-outland';
import {TILE_SIZE} from './adt.js?v=river3';
import {METRES_PER_WORLD_UNIT} from './units.js?v=0.1.0-alpha.3-outland';

export const MINIMAP_RADIUS_METRES=100,MINIMAP_RADIUS_PIXELS=70;
export const MINIMAP_ZOOM_LEVELS=Object.freeze([20,30,50,75,100,150,200,300,500,750,1000,1500,2500,5000]);
export function minimapScale(radius=100){return TILE_SIZE*METRES_PER_WORLD_UNIT*MINIMAP_RADIUS_PIXELS/Math.max(20,Math.min(5000,radius));}
export const MINIMAP_TILE_SCALE=TILE_SIZE*METRES_PER_WORLD_UNIT*MINIMAP_RADIUS_PIXELS/MINIMAP_RADIUS_METRES;
export function visibleMinimapTiles(index,center,worldX,worldZ,radiusMetres=100){const radius=Math.max(20,Math.min(500,radiusMetres))/METRES_PER_WORLD_UNIT;return tileWindow(index,center,Math.ceil(radius/TILE_SIZE)).filter(t=>{const left=(31-t.x)*TILE_SIZE,top=(31-t.y)*TILE_SIZE,dx=worldX-Math.max(left,Math.min(left+TILE_SIZE,worldX)),dz=worldZ-Math.max(top,Math.min(top+TILE_SIZE,worldZ));return Math.hypot(dx,dz)<=radius;});}

// Native minimap BLPs are north-up; one image covers one ADT square.
export function minimapTileRect(tile,worldX,worldZ,scale){return{x:(tile.x-32+worldX/TILE_SIZE)*scale,y:(tile.y-32+worldZ/TILE_SIZE)*scale,size:scale};}
function decodeMinimap(raw){
  if(raw.byteLength<148)throw Error('Truncated minimap image');
  const v=new DataView(raw);let mip=0;
  while(mip<5&&((v.getUint32(12,true)>>mip)>128||(v.getUint32(16,true)>>mip)>128)&&v.getUint32(20+(mip+1)*4,true)&&v.getUint32(84+(mip+1)*4,true))mip++;
  return decodeBLP(raw,mip);
}
function canvasImage(decoded){const canvas=document.createElement('canvas');canvas.width=decoded.width;canvas.height=decoded.height;canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(decoded.data.buffer,decoded.data.byteOffset,decoded.data.byteLength),decoded.width,decoded.height),0,0);return canvas;}
function releaseImage(image){if(image?.close)image.close();else if(image){image.width=0;image.height=0;}}
export class MinimapTiles{
  constructor(build,{fetcher=fetchAsset,makeImage=canvasImage}={}){
    this.build=build;this.fetcher=fetcher;this.makeImage=makeImage;this.entries=new Map();this.index=new Map();this.active=0;this.controller=new AbortController();this.ready=null;
  }
  async loadManifest(){try{const r=await this.fetcher(new URL('./data/minimap-manifest.json',import.meta.url).href,this.controller.signal);if(!r.ok)throw Error('Minimap catalog HTTP '+r.status);const m=await r.json();this.controller.signal.throwIfAborted();if(m.build!==this.build)throw Error('Minimap and terrain builds must match');this.manifest=m;configureAssetSources(m);if(!this.assetPack)this.setMap(this.mapId);}catch(e){if(e.name!=='AbortError'){this.error=true;console.warn('Classic minimap catalog',e);}}}
  setMap(mapId,assetPack=null){
    this.clear();this.mapId=mapId;this.assetPack=assetPack;this.index.clear();
    if(!assetPack&&!this.ready)this.ready=this.loadManifest();
    for(const[key,file]of Object.entries((assetPack?.minimap??this.manifest)?.tiles||{})){
      const[map,x,y]=key.split('/').map(Number);
      if(map===mapId)this.index.set(`${x}/${y}`,{x,y,file});
    }
  }
  update(center,worldX=(31.5-center.x)*TILE_SIZE,worldZ=(31.5-center.y)*TILE_SIZE,radiusMetres=100){
    if(!this.index.size||this.controller.signal.aborted)return;
    const wanted=visibleMinimapTiles(this.index,center,worldX,worldZ,radiusMetres),key=wanted.map(t=>`${t.x}/${t.y}`).join(',');if(key===this.centerKey)return;this.centerKey=key;
    const keys=new Set(wanted.map(t=>`${t.x}/${t.y}`));
    for(const[id,e]of this.entries)if(!keys.has(id)){e.controller.abort();releaseImage(e.image);this.entries.delete(id);}
    for(const t of wanted){const id=`${t.x}/${t.y}`;if(!this.entries.has(id))this.entries.set(id,{...t,controller:new AbortController()});}
    this.queue=wanted.map(t=>this.entries.get(`${t.x}/${t.y}`)).filter(e=>!e.image&&!e.loading&&!e.error);this.pump();
  }
  pump(){if(this.active||this.controller.signal.aborted)return;const e=this.queue?.shift();if(!e)return;if(e.controller.signal.aborted){this.pump();return;}e.loading=true;this.active++;
    const pack=this.assetPack,signal=e.controller.signal;
    (async()=>{
      const r=await this.fetcher(pack?.assetUrl(e.file)??`/api/minimap/${this.mapId}/${e.x}/${e.y}`,signal);
      if(!r.ok)throw Error('Minimap tile HTTP '+r.status);
      const raw=await r.arrayBuffer();
      const decoded=pack?await decodeAsset('blp',[raw,{maxSize:128}],{signal}):decodeMinimap(raw);
      signal.throwIfAborted();e.image=this.makeImage(decoded);e.bytes=decoded.width*decoded.height*4;
    })().catch(error=>{if(!signal.aborted){e.error=true;console.warn('Minimap tile',e.x,e.y,error);}}).finally(()=>{e.loading=false;this.active--;this.pump();});
  }
  retry(){if(this.error){this.error=false;this.ready=this.loadManifest();}for(const[id,e]of this.entries)if(e.error)this.entries.delete(id);this.centerKey=null;}
  clear(){for(const e of this.entries.values()){e.controller.abort();releaseImage(e.image);}this.entries.clear();this.queue=[];this.centerKey=null;}
  get bytes(){return[...this.entries.values()].reduce((n,e)=>n+(e.bytes||0),0);}
  dispose(){this.controller.abort();this.clear();}
}
