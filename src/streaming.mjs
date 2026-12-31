import {TILE_BYTES, TILE_SIZE} from './terrain.mjs';

const key = (x,z) => `${x},${z}`;

// CPU owns scheduling and residency, not geometry generation or draw lists.
// No promise is awaited by the frame loop. Stale results are discarded.
export class TileStreamer {
  constructor({capacity=128, radius=4, maxInFlight=4, uploadBudget=16*1024}={}) {
    if (capacity < (radius*2+1)**2) throw new RangeError('Capacity must cover the desired tile window');
    if (uploadBudget < TILE_BYTES) throw new RangeError('Upload budget must fit one tile');
    this.capacity=capacity; this.radius=radius; this.maxInFlight=maxInFlight;
    this.uploadBudget=uploadBudget;
    this.free=Array.from({length:capacity}, (_,i)=>capacity-1-i);
    this.resident=new Map(); this.desired=new Map(); this.inFlight=new Map();
    this.ready=new Map(); this.sequence=0; this.centerX=NaN; this.centerZ=NaN;
    this.totalUploads=0; this.staleResults=0;
  }
  setView(x,z,yaw) {
    const tx=Math.floor(x/TILE_SIZE), tz=Math.floor(z/TILE_SIZE);
    // Reprioritize when the tile or approximate heading changes.
    const sector=Math.floor((yaw / (Math.PI/8)) + 0.5);
    if(tx===this.centerX && tz===this.centerZ && sector===this.sector) return;
    this.centerX=tx; this.centerZ=tz; this.sector=sector;
    const dx=Math.sin(yaw), dz=Math.cos(yaw);
    this.desired.clear();
    for(let j=-this.radius;j<=this.radius;j++) for(let i=-this.radius;i<=this.radius;i++){
      const distance=Math.hypot(i,j), ahead=dx*i+dz*j;
      const t={tx:tx+i,tz:tz+j,priority:distance-.35*ahead};
      this.desired.set(key(t.tx,t.tz),t);
    }
    for(const k of this.ready.keys()) if(!this.desired.has(k)) {this.ready.delete(k);this.staleResults++;}
  }
  nextRequest() {
    if(this.inFlight.size>=this.maxInFlight) return null;
    let candidate=null;
    for(const [k,t] of this.desired){
      if(this.resident.has(k)||this.ready.has(k)||this.inFlight.has(k)) continue;
      if(!candidate||t.priority<candidate.priority) candidate=t;
    }
    if(!candidate) return null;
    const job={...candidate,id:++this.sequence};
    this.inFlight.set(key(job.tx,job.tz),job);
    return job;
  }
  complete(job,tile) {
    const k=key(job.tx,job.tz);
    if(this.inFlight.get(k)?.id!==job.id) return false;
    this.inFlight.delete(k);
    if(tile?.id!==job.id || tile.error || !this.desired.has(k)) {
      this.staleResults++; return false;
    }
    this.ready.set(k,tile);
    return true;
  }
  upload(uploadTile) {
    let count=0,bytes=0;
    const ordered=[...this.ready].sort(([a],[b])=>this.desired.get(a).priority-this.desired.get(b).priority);
    for(const [k,tile] of ordered) {
      if(bytes+TILE_BYTES>this.uploadBudget) break;
      let slot=this.free.pop();
      if(slot===undefined){
        let victim=null, distance=-1;
        for(const [vk,v] of this.resident) {
          if(this.desired.has(vk)) continue; // never evict a still-desired tile
          const d=Math.hypot(v.tx-this.centerX,v.tz-this.centerZ);
          if(d>distance){victim=vk;distance=d;}
        }
        if(victim===null) break;
        slot=this.resident.get(victim).slot;
        this.resident.delete(victim);
      }
      uploadTile(slot,tile);
      this.resident.set(k,{tx:tile.tx,tz:tile.tz,slot});
      this.ready.delete(k);
      count++; bytes+=TILE_BYTES;
    }
    this.totalUploads+=count;
    return {count,bytes};
  }
  get coverage(){
    let n=0; for(const k of this.desired.keys()) if(this.resident.has(k)) n++;
    return n;
  }
}
