// Reconstruct the Consell de Mallorca northern circuit from public OSM ways.
// Start and finish on the one-way loop above the cove instead of in Alcúdia.
import fs from 'node:fs';
import proj4 from 'proj4';
export const projection='+proj=tmerc +lat_0=39.83 +lon_0=2.94 +k=1 +ellps=WGS84 +units=m';
export const mallorcaDir=new URL('../public/data/mallorca/',import.meta.url);
export const cacheDir=new URL('../.local/mallorca/',import.meta.url);
export const readSource=name=>JSON.parse(fs.readFileSync(new URL(name+'.json',cacheDir)));
export function northernCircuit(raw){
 const graph=new Map(),project=proj4('EPSG:4326',projection);
 for(const {nodes,geometry,tags:t,id} of raw.elements){
  if(!nodes||!geometry||!t||t.area==='yes'||/^(motorway|trunk|pedestrian|track)/.test(t.highway)||t.bicycle==='no')continue;
  if(!['yes','designated'].includes(t.bicycle)&&[t.access,t.vehicle].some(a=>['private','no'].includes(a)))continue;
  const factor=t.highway==='service'?5:t.highway==='residential'?1.1:1;
  let a;
  for(let i=0;i<nodes.length;i++){
   const k=nodes[i],p=geometry[i];
   if(!graph.has(k))graph.set(k,{id:k,ll:[p.lon,p.lat],xy:project.forward([p.lon,p.lat]),edges:[],refs:new Set()});
   const b=graph.get(k);
   b.refs.add(t.ref);b.refs.add(id);
   if(a&&a!==b){
    const len=Math.hypot(a.xy[0]-b.xy[0],a.xy[1]-b.xy[1]);
    if(t.oneway!=='-1')a.edges.push({b,len,factor,id});
    if(t['oneway:bicycle']==='no'||(t.oneway!=='yes'&&t.junction!=='roundabout'))b.edges.push({b:a,len,factor,id});
   }
   a=b;
  }
 }
 const anchors=[
  ['Sa Calobra',2.79912,39.85103,24286447],
  ['Nus de sa Corbata',2.81582,39.83189,25073138],
  ['Coll dels Reis',2.81799,39.82754,'Ma-2141'],
  ['Gorg Blau junction',2.82405,39.81605,'Ma-2141'],
  ['Coll de sa Batalla',2.88969,39.81246,'Ma-2130'],
  ['Caimari',2.90237,39.76863,1359298457],
  [null,2.9117,39.76099,31904859],
  [null,2.93115,39.76511,'Ma-2131'],
  ['Campanet',2.95723,39.77934,110861802],
  [null,2.9643,39.79253,110861802],
  ['Camí Vell de Pollença',2.98947,39.81611,964701381],
  [null,3.02972,39.84135,'Ma-2200'],
  [null,3.02972,39.85699,'Ma-2200'],
  [null,3.03658,39.8554,27435616],
  [null,3.04239,39.86544,27435616],
  [null,3.07353,39.84814,'Ma-2201'],
  ['Alcúdia',3.11529,39.85176,'Ma-2220'],
  [null,3.08647,39.87048,'Ma-2202'],
  ['Pollença',3.02205,39.87582,'Ma-2202'],
  ['Coll de Femenia',2.90106,39.85559,'Ma-10'],
  ['Lluc junction',2.88937,39.81351,'Ma-10'],
  [null,2.82397,39.81622,'Ma-2141'],
  ['Sa Calobra descent',2.81799,39.82754,'Ma-2141'],
  [null,2.79912,39.85103,24286447]
 ];
 let distance=0,from;
 const points=[],stops=[],ids=[];
 for(const [label,lon,lat,ref] of anchors){
  const [x,y]=project.forward([lon,lat]);
  let target,best=Infinity;
  for(const n of graph.values()){
   if(!n.refs.has(ref))continue;
   const d=Math.hypot(x-n.xy[0],y-n.xy[1]);
   if(d<best){best=d;target=n;}
  }
  if(best>100)throw Error('Missing waypoint '+ref+' '+best);
  if(!from)points.push(target.ll);
  else{
   const queue=new Set([from]),cost=new Map([[from,0]]),parent=new Map();
   while(queue.size){
    let u;
    for(const node of queue)if(!u||cost.get(node)<cost.get(u))u=node;
    queue.delete(u);
    if(u===target)break;
    for(const edge of u.edges){
     const {b,len,factor}=edge,c=cost.get(u)+len*factor;
     if(c>=(cost.get(b)??Infinity))continue;
     cost.set(b,c);parent.set(b,{u,edge});queue.add(b);
    }
   }
   const part=[];
   for(let v=target;v!==from;){
    const hit=parent.get(v);
    if(!hit)throw Error('No path to '+ref);
    part.push(hit.edge);v=hit.u;
   }
   for(const e of part.reverse()){
    if(e.len<.01)continue;
    distance+=e.len;points.push(e.b.ll);ids.push(e.id);
   }
  }
  if(label)stops.push({label,index:points.length-1,km:Math.round(distance/10)/100});
  from=target;
 }
 return {name:'Serra de Tramuntana Nord',points,stops,ids};
}
