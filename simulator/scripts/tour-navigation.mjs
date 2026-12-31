// Snap navigation to connected OSM ways. This module emits guidance only.
// The pavement builder never reads the matched path or the GPX samples.
import fs from 'node:fs';

const cache=new URL('../.local/dolomites-source/',import.meta.url);
export function navigator(project){
  const files=fs.readdirSync(cache).filter(x=>/^osm-.*\.json$/.test(x));
  const filename=process.argv.find(a=>a.startsWith('--osm='))?.slice(6);
  if(!filename&&files.length!==1)throw Error('Provide the same --osm= file as prepare:dolomites');
  const raw=JSON.parse(fs.readFileSync(filename??new URL(files[0],cache)));
  const nodes=new Map();
  for(const {tags:t,nodes:ids,geometry:p} of raw.elements){
    if(!t?.highway||!ids||!p||t.area==='yes')continue;
    let prev;
    for(const [i,id] of ids.entries()){
      if(!p[i]){prev=null;continue;}
      if(!nodes.has(id)){
        const [x,z]=project(p[i]);
        nodes.set(id,{x,z,edges:[]});
      }
      const node=nodes.get(id);
      if(prev&&prev!==node){
        const len=Math.hypot(node.x-prev.x,node.z-prev.z);
        const penalty=['track','service','cycleway'].includes(t.highway)?2.4:1;
        const directed=t.oneway==='yes'||t.junction==='roundabout';
        if(t.oneway!=='-1')prev.edges.push({to:node,len,penalty});
        if(!directed)node.edges.push({to:prev,len,penalty});
      }
      prev=node;
    }
  }
  return points=>{
    const key=(x,z)=>Math.floor(x/100)*10000+Math.floor(z/100);
    const bins=new Map();
    for(let i=1;i<points.length;i++){
      const [s,x,z]=points[i-1],[end,u,v]=points[i],len=end-s;
      const seg={s,x,z,len,dx:(u-x)/len,dz:(v-z)/len};
      for(let j=0;j<=Math.ceil(len/60);j++){
        const d=Math.min(len,j*60);
        for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){
          const k=key(x+d*seg.dx+100*a,z+d*seg.dz+100*b);
          if(!bins.has(k))bins.set(k,new Set());
          bins.get(k).add(seg);
        }
      }
    }
    function match(x,z){
      let gap=Infinity,at;
      for(const q of bins.get(key(x,z))??[]){
        const a=x-q.x,b=z-q.z,t=Math.min(q.len,Math.max(0,a*q.dx+b*q.dz));
        const d=(a-q.dx*t)**2+(b-q.dz*t)**2;
        if(d<gap){gap=d;at=q.s+t;}
      }
      return {gap:Math.sqrt(gap),at};
    }
    let start,finish,min=Infinity,end=Infinity;
    for(const n of nodes.values()){
      n.cost=Infinity;n.parent=null;
      Object.assign(n,match(n.x,n.z));
      if(!n.edges.length)continue;
      const a=Math.hypot(n.x-points[0][1],n.z-points[0][2]),b=Math.hypot(n.x-points.at(-1)[1],n.z-points.at(-1)[2]);
      if(a<min){start=n;min=a;}
      if(b<end){finish=n;end=b;}
    }
    const queue=new Set([start]);
    start.cost=0;
    while(queue.size){
      let a;
      for(const n of queue)if(!a||n.cost<a.cost)a=n;
      queue.delete(a);
      if(a===finish)break;
      for(const {to:b,len,penalty} of a.edges){
        if(!Number.isFinite(b.gap))continue;
        // Penalize drift, shortcuts across hairpins, and backward progress.
        const delta=b.at-a.at;
        const cost=a.cost+len*(penalty+Math.min(50,(a.gap+b.gap)/9))+Math.max(0,Math.abs(delta-len)-6)*2;
        if(cost>=b.cost)continue;
        b.parent=a;b.cost=cost;queue.add(b);
      }
    }
    if(!finish.parent)throw Error('OSM routing graph is disconnected');
    const path=[];
    let max=0,total=0;
    for(let node=finish;node;node=node.parent){
      max=Math.max(max,node.gap);
      if(node.parent)total+=Math.hypot(node.x-node.parent.x,node.z-node.parent.z);
      path.push([node.x,node.z,node.at]);
    }
    console.log('OSM matched guidance',path.length,'nodes',total.toFixed(1),'m, max offset',max.toFixed(1));
    return path.reverse();
  };
}
