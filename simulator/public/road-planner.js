import {METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
import {GRADIENT_MULTIPLIER} from './gradient.js?v=real-grade1';
import {permittedRoadEdge} from './road-policy.js?v=0.1.0-alpha.3-outland';
import {smoothRoadPath} from './route-path.js?v=0.1.0-alpha.3-outland';
class MinHeap{
  constructor(){this.items=[];}
  push(node,priority){const value={node,priority},a=this.items;let i=a.length;a.push(value);while(i){const p=(i-1)>>1;if(a[p].priority<=priority)break;a[i]=a[p];i=p;}a[i]=value;}
  pop(){const a=this.items,first=a[0],last=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let c=i*2+1;if(c+1<a.length&&a[c+1].priority<a[c].priority)c++;if(a[c].priority>=last.priority)break;a[i]=a[c];i=c;}a[i]=last;}return first;}
  get length(){return this.items.length;}
}
const metres=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])*M;
export class RoadPlanner{
  constructor(data){
    if(!Array.isArray(data.nodes)||!Array.isArray(data.edges)||!Array.isArray(data.settlements))throw Error('Road network is unavailable.');this.data=structuredClone(data);this.pointCounter=0;this.rebuild();
  }
  rebuild(){
    const data=this.data;this.adjacency=Array.from({length:data.nodes.length},()=>[]);this.settlements=new Map(data.settlements.map(s=>[s.id,s]));
    data.edges.forEach((edge,i)=>{const[a,b,points,length]=edge;if(!this.adjacency[a]||!this.adjacency[b]||points.length<2||!Number.isFinite(length)||length<=0)throw Error('Invalid road connection');if(!permittedRoadEdge(edge))return;this.adjacency[a].push({to:b,edge:i,cost:length});this.adjacency[b].push({to:a,edge:i,cost:length});});
  }
  nearestRoad(x,z,{maxDistance=75,height=null,heightTolerance=2,reachable=null,accept=null}={}){
    if(!Number.isFinite(x)||!Number.isFinite(z))throw Error('Choose a point on a mapped road.');let best=null;
    this.data.edges.forEach((edge,index)=>{if((reachable&&!reachable.has(edge[0]))||!permittedRoadEdge(edge)||(accept&&!accept(edge)))return;for(let i=1;i<edge[2].length;i++){const a=edge[2][i-1],b=edge[2][i],dx=b[0]-a[0],dz=b[2]-a[2],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz||1))),point=[a[0]+dx*t,a[1]+(b[1]-a[1])*t,a[2]+dz*t],gap=Math.hypot(x-point[0],z-point[2])*M;if(gap<=maxDistance&&(height===null||Math.abs(height-point[1])*M<=heightTolerance)&&(!best||gap<best.gap))best={index,i,point,gap};}});
    if(!best)throw Error(Number.isFinite(maxDistance)?'No mapped road within '+maxDistance+' m. Click closer to a road.':'No connected road available.');
    return best;
  }
  splitRoad(best){
    const {index,i,point}=best,edge=this.data.edges[index];let node;
    if(metres(point,this.data.nodes[edge[0]])<.05)node=edge[0];else if(metres(point,this.data.nodes[edge[1]])<.05)node=edge[1];
    else{node=this.data.nodes.length;this.data.nodes.push(point);if(this.data.components)this.data.components.push(this.data.components[edge[0]]);const paths=[edge[2].slice(0,i).concat([point]),[point].concat(edge[2].slice(i))],ends=[[edge[0],node],[node,edge[1]]],parts=paths.map((points,j)=>[...ends[j],points,points.slice(1).reduce((n,p,k)=>n+metres(points[k],p),0),...(edge[4]?[edge[4]]:[])]);this.data.edges.splice(index,1,...parts);}
    return node;
  }
  addConnection(points,id){
    if(!Array.isArray(points)||points.length<2||!points.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)))throw Error('Invalid road samples.');
    const attach=p=>{let best;try{best=this.nearestRoad(p[0],p[2],{maxDistance:.2,height:p[1],heightTolerance:.2});}catch{}if(best)return this.splitRoad(best);const existing=this.data.nodes.findIndex(n=>metres(n,p)<.05);if(existing>=0)return existing;const node=this.data.nodes.length;this.data.nodes.push([...p]);return node;};
    const a=attach(points[0]),b=attach(points.at(-1));
    const path=points.map(p=>[...p]);path[0]=this.data.nodes[a];path[path.length-1]=this.data.nodes[b];
    this.data.edges.push([a,b,path,path.slice(1).reduce((n,p,i)=>n+metres(path[i],p),0),{manual:id}]);
    // A repair can join previously separate islands of roads.
    this.data.components=null;this.rebuild();
  }
  addPoint(x,z,{maxDistance=75,allowOffRoad=false,fromId=null}={}){
    let reachable=null;
    const from=this.settlements.get(fromId);
    if(allowOffRoad&&from?.node!=null){
      reachable=new Set([from.node]);
      for(const node of reachable)for(const next of this.adjacency[node])reachable.add(next.to);
    }
    const nearest=this.nearestRoad(x,z,{maxDistance:allowOffRoad?Infinity:maxDistance,reachable});
    const node=this.splitRoad(nearest),anchor=this.data.nodes[node];
    const offRoad=allowOffRoad&&nearest.gap>.01;
    const point=offRoad?[x,anchor[1],z]:anchor;
    const prior=this.data.settlements.find(s=>s.custom&&s.node===node&&Boolean(s.offRoad)===offRoad&&metres(s.point,point)<.01);
    if(prior){this.rebuild();return prior;}
    const id='map-point-'+(++this.pointCounter),stop={id,name:'Map point '+this.pointCounter,node,point,custom:true,unavailable:false};
    if(offRoad)stop.offRoad=true;
    this.data.settlements.push(stop);this.rebuild();return stop;
  }
  leg(fromId,toId){
    const from=this.settlements.get(fromId),to=this.settlements.get(toId);if(!from||!to||from.node===null||to.node===null)throw Error('Choose a settlement connected to the road network.');if(fromId===toId)throw Error('Choose different consecutive stops.');if(from.node===to.node&&!from.offRoad&&!to.offRoad)throw Error('These stops share the same road entrance. Choose another stop.');
    const noRoute=()=>Error('No continuous cycling route connects '+from.name+' and '+to.name+'. Automatic roads must stay within 25% incline; manual repairs may be steeper.');if(this.data.components&&this.data.components[from.node]!==this.data.components[to.node])throw noRoute();
    const count=this.data.nodes.length,cost=new Float64Array(count).fill(Infinity),previous=new Int32Array(count).fill(-1),via=new Int32Array(count).fill(-1),closed=new Uint8Array(count),heap=new MinHeap(),goal=this.data.nodes[to.node];cost[from.node]=0;heap.push(from.node,0);
    while(heap.length){const {node}=heap.pop();if(closed[node])continue;closed[node]=1;if(node===to.node)break;for(const next of this.adjacency[node]){const value=cost[node]+next.cost;if(value>=cost[next.to])continue;cost[next.to]=value;previous[next.to]=node;via[next.to]=next.edge;heap.push(next.to,value+metres(this.data.nodes[next.to],goal));}}
    if(!Number.isFinite(cost[to.node]))throw noRoute();const chain=[];for(let node=to.node;node!==from.node;node=previous[node]){if(previous[node]<0)throw noRoute();chain.push({node,edge:via[node]});}chain.reverse();const roadPoints=[this.data.nodes[from.node]],unverifiedSections=[];let current=from.node;
    for(const step of chain){const edge=this.data.edges[step.edge],path=edge[4]?.preserveGeometry?edge[2]:smoothRoadPath(edge[2],{allowSteep:!!edge[4]?.manual}),segment=edge[0]===current?path:[...path].reverse();if(edge[4]?.needsRideVerification)unverifiedSections.push(segment);for(const p of segment)if(metres(roadPoints.at(-1),p)>.01)roadPoints.push(p);current=step.node;}
    const points=[...roadPoints],offRoadSections=[];
    if(from.offRoad){offRoadSections.push([from.point,roadPoints[0]]);points.unshift(from.point);}
    if(to.offRoad){offRoadSections.push([roadPoints.at(-1),to.point]);points.push(to.point);}
    return{from,to,points,roadPoints,offRoadSections,unverifiedSections};
  }
  plan(ids){
    if(ids.length<2)throw Error('Choose at least two stops.');const legs=[],points=[];for(let i=1;i<ids.length;i++){const leg=this.leg(ids[i-1],ids[i]);legs.push(leg);points.push(...(points.length?leg.points.slice(1):leg.points));}
    const unverifiedSections=legs.flatMap(leg=>leg.unverifiedSections),offRoadSections=legs.flatMap(leg=>leg.offRoadSections);
    let distance=0,gain=0,anchor=points[0][1]*M;const profile=points.map((point,i)=>{if(i)distance+=metres(points[i-1],point);const height=point[1]*M,rise=height-anchor;if(Math.abs(rise)>=.05){if(rise>0)gain+=rise*GRADIENT_MULTIPLIER;anchor=height;}return{distance,elevation:height*GRADIENT_MULTIPLIER};});
    return{legs,points,profile,distance,gain,unverifiedSections,offRoadSections,needsRideVerification:unverifiedSections.length>0||offRoadSections.length>0,stops:ids.map(id=>this.settlements.get(id)),mapId:this.data.mapId};
  }
  navigation(plan){
    return{title:plan.stops.map(s=>s.name).join(' → '),location:plan.stops[0].custom?'road-map-'+plan.mapId:plan.stops[0].id,mapId:plan.mapId,planned:true,smoothed:true,needsRideVerification:!!plan.needsRideVerification,points:plan.points.map((p,i)=>{const next=plan.points[Math.min(i+1,plan.points.length-1)],before=plan.points[Math.max(0,i-1)],a=i===plan.points.length-1?before:p,b=i===plan.points.length-1?p:next,heading=Math.atan2(-(b[0]-a[0]),-(b[2]-a[2]));return[i,p[0],p[1],p[2],heading];})};
  }
}
