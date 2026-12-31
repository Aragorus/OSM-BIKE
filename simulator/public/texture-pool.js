// Stable GPU array slots, pinned by live terrain tiles and reused only when idle.
export class TexturePool{
  constructor(capacity,onEvict=()=>{}){this.capacity=capacity;this.onEvict=onEvict;this.entries=new Map();this.indices=new Map();this.clock=0;}
  canAcquire(ids){const missing=[...new Set(ids)].filter(id=>!this.entries.has(id)).length;return missing<=this.capacity-this.entries.size+[...this.entries.values()].filter(e=>!e.references&&!e.loading).length;}
  acquire(ids){const retained=[];try{for(const id of new Set(ids)){let entry=this.entries.get(id);if(!entry){let slot;if(this.entries.size<this.capacity){const used=new Set(this.indices.values());for(let i=1;i<=this.capacity;i++)if(!used.has(i)){slot=i;break;}}else{const victim=[...this.entries.values()].filter(e=>!e.references&&!e.loading).sort((a,b)=>a.used-b.used)[0];if(!victim)throw Error('Ground texture residency budget is full');slot=victim.slot;this.entries.delete(victim.id);this.indices.delete(victim.id);this.onEvict(victim.id);}entry={id,slot,references:0,loading:false,used:++this.clock};this.entries.set(id,entry);this.indices.set(id,slot);}entry.references++;entry.used=++this.clock;retained.push(entry);}}catch(error){for(const entry of retained)entry.references--;throw error;}
    let released=false;return()=>{if(released)return;released=true;for(const entry of retained){entry.references--;entry.used=++this.clock;}};
  }
  setLoading(id,loading){const entry=this.entries.get(id);if(entry)entry.loading=loading;}
}
