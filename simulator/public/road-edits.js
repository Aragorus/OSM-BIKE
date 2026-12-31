import {RoadPlanner} from './road-planner.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
import {baseRoadKey} from './road-removals.js?v=0.1.0-alpha.3-outland';
import {continents} from './continents.js?v=0.1.0-alpha.3-outland';
export const ROAD_EDIT_BUILD='1.60.1.70862',MAX_ROAD_LENGTH=100000;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2])*M;
export function roadDocument(roads=[]){return{version:1,build:ROAD_EDIT_BUILD,roads:structuredClone(roads)};}
// Manual lines are authoritative. Use existing road heights as anchors, with
// interpolation between them; no terrain download or collision check can veto
// a repair drawn over a missing bridge, tunnel, or unrecognised road texture.
export function manualRoadPoints(waypoints,{heightAt=()=>0}={}){
  if(waypoints.length<2)throw Error('Draw at least two points.');
  const anchors=waypoints.map(w=>[...w.point]),travel=[0];
  for(let i=0;i<anchors.length;i++){
    if(!Number.isFinite(anchors[i][0])||!Number.isFinite(anchors[i][2]))throw Error('Invalid road coordinates.');
    if(i)travel.push(travel.at(-1)+distance(anchors[i-1],anchors[i]));
    if(!waypoints[i].snapped&&!waypoints[i].terrainHeight)anchors[i][1]=null;
  }
  for(const i of [0,anchors.length-1])if(anchors[i][1]===null){const height=heightAt(anchors[i][0],anchors[i][2]);anchors[i][1]=Number.isFinite(height)?height:0;}
  let a=0;
  for(let b=1;b<anchors.length;b++)if(anchors[b][1]!==null){for(let i=a+1;i<b;i++){const t=(travel[i]-travel[a])/(travel[b]-travel[a]||1);anchors[i][1]=anchors[a][1]+(anchors[b][1]-anchors[a][1])*t;}a=b;}
  const points=[anchors[0]];
  for(let i=1;i<anchors.length;i++){const a=anchors[i-1],b=anchors[i],steps=Math.max(1,Math.ceil(distance(a,b)/2));for(let k=1;k<=steps;k++){const t=k/steps;points.push(a.map((v,j)=>v+(b[j]-v)*t));}}
  return points;
}
export function readRoadDocument(value){
  if(typeof value==='string'){if(value.length>8*1024*1024)throw Error('Road file exceeds 8 MB.');value=JSON.parse(value);}
  if(value?.version!==1||value.build!==ROAD_EDIT_BUILD||!Array.isArray(value.roads)||value.roads.length>1000)throw Error('Choose a Forever road-patches.json file for this build.');
  const ids=new Set();let count=0;
  const roads=value.roads.map(r=>{
    if(!r||typeof r.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(r.id)||ids.has(r.id)||!continents.has(r.mapId)||!Array.isArray(r.points)||r.points.length<2||r.points.length>60000)throw Error('Invalid road connection.');
    ids.add(r.id);count+=r.points.length;if(count>200000)throw Error('Too many road samples.');
    if(!r.points.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)&&Math.abs(p[0])<18000&&Math.abs(p[2])<18000&&p[1]>-3000&&p[1]<5000))throw Error('Invalid road coordinates.');
    const length=r.points.slice(1).reduce((n,p,i)=>n+distance(r.points[i],p),0);
    if(length<.2||length>MAX_ROAD_LENGTH||r.points.slice(1).some((p,i)=>distance(r.points[i],p)>3))throw Error('Invalid road sample spacing or length.');
    return{id:r.id,mapId:r.mapId,points:r.points.map(p=>[...p])};
  });return roadDocument(roads);
}
export function patchedRoadPlanner(base,roads,removals=[]){
  const removed=new Set(removals.filter(record=>record.mapId===base.mapId).map(record=>record.key));
  const edges=base.edges.map(edge=>[...edge.slice(0,4),{...edge[4],baseRoadKey:baseRoadKey(edge[2])}])
    .filter(edge=>!removed.has(edge[4].baseRoadKey));
  const graph=new RoadPlanner({...base,edges});
  for(const r of roads)if(r.mapId===base.mapId&&!removed.has('manual:'+r.id)){
    try{graph.addConnection(r.points,r.id);}catch(error){throw Error('Could not attach road '+r.id+': '+error.message);}
  }
  return graph;
}
export class RoadEdits{
  // This is page memory only. Persistent road storage belongs to the server.
  constructor(defaults=roadDocument()){
    this.defaults=readRoadDocument(defaults).roads;this.local=[];this.shared=[];this.removed=[];this.redoStack=[];this.warning='';
  }
  get roads(){return[...this.defaults,...this.shared,...this.local.filter(r=>!this.shared.some(s=>s.id===r.id))];}
  // A curated main-road graph replaces the old shared texture-patch overlay
  // for that continent. Keep those defaults in exports, and keep manual repairs
  // active, without reintroducing the discarded road fragments into the map.
  roadsForGraph(base){
    const incorporated=base.source?.mainRoads?.incorporatedDefaultRepairs;
    const removed=new Set(this.removed.filter(record=>record.mapId===base.mapId).map(record=>record.key));
    return [...this.defaults.filter(r=>!base.source?.mainRoads||r.mapId!==base.mapId||incorporated&&!incorporated.includes(r.id)),
      ...this.shared,...this.local.filter(r=>!this.shared.some(s=>s.id===r.id))]
      .filter(r=>r.mapId!==base.mapId||!removed.has('manual:'+r.id));
  }
  add(road){const candidate=readRoadDocument(roadDocument([...this.roads,road])).roads.at(-1);this.local.push(candidate);this.redoStack=[];}
  undo(){if(!this.local.length)return;this.redoStack.push(this.local.pop());}
  redo(){if(!this.redoStack.length)return;this.local.push(this.redoStack.pop());}
  import(value,bases){const doc=readRoadDocument(value),merged=[...this.roads];for(const r of doc.roads){const prior=merged.find(p=>p.id===r.id);if(prior){if(JSON.stringify(prior)!==JSON.stringify(r))throw Error('A road ID has conflicting contents.');}else merged.push(r);}readRoadDocument(roadDocument(merged));for(const base of bases)patchedRoadPlanner(base,merged);this.local=merged.filter(r=>!this.defaults.some(d=>d.id===r.id)&&!this.shared.some(s=>s.id===r.id));this.redoStack=[];}
  export(){return JSON.stringify(roadDocument(this.roads),null,2)+'\n';}
}
