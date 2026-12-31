import{fetchAsset}from'./assets.js?v=0.1.0-alpha.3-outland';
import {decodeAsset} from './asset-decode.js?v=ride-balance1';
import{decodeBLP}from'./blp.js?v=0.1.0-alpha.3-outland';
import{TILE_SIZE}from'./adt.js?v=river3';
import {loadContinentPack} from './continent-pack.js?v=ride-balance1';
const BASE=TILE_SIZE*32;
export const PLANNER_DETAIL_LIMIT=64;
export function plannerTileRect(x,y,{cx,cz,scale},width,height,span=1){return{x:width/2+(cx-BASE+x*TILE_SIZE)*scale,y:height/2+(cz-BASE+y*TILE_SIZE)*scale,size:TILE_SIZE*scale*span};}
export function visiblePlannerTiles(index,view,width,height){
 if(TILE_SIZE*view.scale<64)return[];
 const minX=Math.max(0,Math.floor((BASE-view.cx-width/2/view.scale)/TILE_SIZE)),maxX=Math.min(63,Math.floor((BASE-view.cx+width/2/view.scale)/TILE_SIZE)),minY=Math.max(0,Math.floor((BASE-view.cz-height/2/view.scale)/TILE_SIZE)),maxY=Math.min(63,Math.floor((BASE-view.cz+height/2/view.scale)/TILE_SIZE)),out=[];
 for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){const tile=index.get(`${x}/${y}`);if(tile)out.push(tile);}
 return out.length>PLANNER_DETAIL_LIMIT?[]:out;
}
function decodePlannerTile(raw){
 if(raw.byteLength<148)throw Error('Truncated map image');
 const v=new DataView(raw);let mip=0;
 while(mip<8&&Math.max(v.getUint32(12,true)>>mip,v.getUint32(16,true)>>mip)>256&&v.getUint32(20+(mip+1)*4,true))mip++;
 return decodeBLP(raw,mip);
}
async function tileImage(raw,{packed,signal}={}){
 const image=packed?await decodeAsset('blp',[raw,{maxSize:256}],{signal}):decodePlannerTile(raw);
 signal?.throwIfAborted();
 const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
 canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(image.data),image.width,image.height),0,0);
 return canvas;
}
function release(image){if(image?.close)image.close();else if(image){image.width=0;image.height=0;}}
export class PlannerArtwork{
 constructor({onChange=()=>{},fetcher=fetchAsset,decodeTile=tileImage,decodeOverview=blob=>createImageBitmap(blob),fallbackLabel='Map artwork unavailable · roads remain usable'}={}){
  Object.assign(this,{onChange,fetcher,decodeTile,decodeOverview,fallbackLabel});this.controller=new AbortController();this.entries=new Map();this.overviews=new Map();this.index=new Map();this.active=0;this.clock=0;this.ready=null;
 }
 async json(file){const r=await this.fetcher(new URL('./data/'+file,import.meta.url).href,this.controller.signal);if(!r.ok)throw Error('Map artwork catalog HTTP '+r.status);return r.json();}
 async loadMetadata(){try{const[minimaps,art]=await Promise.all([this.json('minimap-manifest.json'),this.json('planner-artwork.json')]);if(minimaps.build!==art.build)throw Error('Map artwork builds do not match');this.manifest=minimaps;this.art=art;return true;}catch(e){if(!this.controller.signal.aborted){this.error=true;this.onChange();}return false;}}
 async setMap(mapId){
  if(this.mapId===mapId&&!this.error)return;
  this.mapId=mapId;this.clearDetails();this.index.clear();this.error=false;
  try{
   const pack=await loadContinentPack(mapId);
   if(!pack){this.ready??=this.loadMetadata();if(!await this.ready)throw Error('Map artwork catalog unavailable.');}
   if(this.controller.signal.aborted||this.mapId!==mapId)return;
   this.clipOverview=Boolean(pack);
   for(const[key,file]of Object.entries((pack?.minimap??this.manifest).tiles)){
    const[map,x,y]=key.split('/').map(Number);
    if(map===mapId)this.index.set(`${x}/${y}`,{x,y,file,url:pack?.assetUrl(file)});
   }
   if(!this.overviews.has(mapId)){
    const e={};this.overviews.set(mapId,e);
    const url=pack?.overviewUrl??new URL('./maps/overview-'+mapId+'.webp',import.meta.url).href;
    e.promise=(async()=>{
     const r=await this.fetcher(url,this.controller.signal);
     if(!r.ok)throw Error('Map overview HTTP '+r.status);
     const image=await this.decodeOverview(await r.blob());
     if(this.controller.signal.aborted){release(image);return;}
     e.image=image;
    })().catch(()=>{if(!this.controller.signal.aborted)e.error=true;})
      .finally(()=>{if(!this.controller.signal.aborted&&this.mapId===mapId)this.onChange();});
   }
   this.centerKey=null;
  }catch{if(this.mapId===mapId)this.error=true;}
  if(!this.controller.signal.aborted&&this.mapId===mapId)this.onChange();
 }
 update(view,width,height){
  if(!this.index.size||this.controller.signal.aborted)return;const wanted=visiblePlannerTiles(this.index,view,width,height),key=this.mapId+':'+wanted.map(t=>`${t.x}/${t.y}`).join(',');if(key===this.centerKey)return;this.centerKey=key;
  const ids=new Set(wanted.map(t=>`${t.x}/${t.y}`));
  for(const[id,e]of this.entries)if(!ids.has(id)&&!e.image){e.controller.abort();this.entries.delete(id);}
  for(const t of wanted){const id=`${t.x}/${t.y}`;let e=this.entries.get(id);if(!e){e={...t,mapId:this.mapId,controller:new AbortController()};this.entries.set(id,e);}e.used=++this.clock;}
  const old=[...this.entries].filter(([id])=>!ids.has(id)).sort((a,b)=>a[1].used-b[1].used);while(this.entries.size>PLANNER_DETAIL_LIMIT&&old.length){const[id,e]=old.shift();e.controller.abort();release(e.image);this.entries.delete(id);}
  this.queue=wanted.map(t=>this.entries.get(`${t.x}/${t.y}`)).filter(e=>!e.loading&&!e.image&&!e.error);this.pump();
 }
 pump(){
  while(this.active<2&&!this.controller.signal.aborted){const e=this.queue?.shift();if(!e)return;if(e.controller.signal.aborted)continue;e.loading=true;this.active++;
   (async()=>{const r=await this.fetcher(e.url??`/api/minimap/${e.mapId}/${e.x}/${e.y}`,e.controller.signal);if(!r.ok)throw Error('Map tile HTTP '+r.status);const raw=await r.arrayBuffer();e.controller.signal.throwIfAborted();const image=await this.decodeTile(raw,{packed:Boolean(e.url),signal:e.controller.signal});if(e.controller.signal.aborted){release(image);return;}e.image=image;})().catch(()=>{if(!e.controller.signal.aborted)e.error=true;}).finally(()=>{e.loading=false;this.active--;if(!this.controller.signal.aborted){this.onChange();this.pump();}});
  }
 }
 draw(c,view,width,height){
  this.update(view,width,height);c.save();c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';const overview=this.overviews.get(this.mapId),r=plannerTileRect(0,0,view,width,height,64);
  if(overview?.image){
   c.save();
   if(this.clipOverview){
    c.beginPath();
    for(const tile of this.index.values()){
     const rect=plannerTileRect(tile.x,tile.y,view,width,height);
     if(rect.x+rect.size>=0&&rect.y+rect.size>=0&&rect.x<=width&&rect.y<=height)c.rect(rect.x,rect.y,rect.size,rect.size);
    }
    c.clip();
   }
   c.drawImage(overview.image,r.x,r.y,r.size,r.size);
   c.restore();
  }
  for(const e of this.entries.values())if(e.image){const r=plannerTileRect(e.x,e.y,view,width,height);if(r.x+r.size>=0&&r.y+r.size>=0&&r.x<=width&&r.y<=height)c.drawImage(e.image,r.x,r.y,r.size+.15,r.size+.15);}
  if(!overview?.image){c.fillStyle='#112d37d9';c.fillRect(12,12,300,27);c.font='12px system-ui';c.fillStyle='#fff0cb';c.fillText(this.error||overview?.error?this.fallbackLabel:'Loading WoW map artwork…',22,30);}c.restore();
 }
 suspend(){this.queue=[];for(const[id,e]of this.entries)if(!e.image){e.controller.abort();this.entries.delete(id);}this.centerKey=null;}
 clearDetails(){this.suspend();for(const e of this.entries.values())release(e.image);this.entries.clear();}
 dispose(){this.controller.abort();this.clearDetails();for(const e of this.overviews.values())release(e.image);this.overviews.clear();}
}
