import {sqlTable,creatureTile} from './world-database.mjs';

// Only automatic waypoint motion is imported. Scripted escort/event paths need
// game logic and are deliberately left as ordinary stationary spawns.
export function importPatrols(sql,mapId,tiles,templates,coverage){
 const byGuid=new Map(),byEntry=new Map();
 const add=(map,key,node)=>{const nodes=map.get(key)??[];nodes.push(node);map.set(key,nodes);};
 for(const node of sqlTable(sql,'creature_movement'))add(byGuid,Number(node.Id),node);
 for(const node of sqlTable(sql,'creature_movement_template'))if(Number(node.PathId)===0)add(byEntry,Number(node.Entry),node);
 const patrols={},missing=[],outside=[],scripted=new Set();
 const spawns=new Map(Object.values(tiles).flat().map(row=>[row[0],row]));
 for(const row of spawns.values()){
  if(row[7]!==2)continue;
  const entry=row[1][row[0]%row[1].length],nodes=byGuid.get(row[0])??byEntry.get(entry);
  if(!nodes?.length){missing.push(row[0]);continue;}
  const points=nodes.slice().sort((a,b)=>a.Point-b.Point).map(n=>{
   if(n.ScriptId)scripted.add(Number(n.ScriptId));
   return [Number(n.PositionY),Number(n.PositionZ),Number(n.PositionX),Math.max(0,Number(n.WaitTime)||0)/1000,Number(n.Orientation)||0];
  });
  if(points.length<2||points.some(p=>!p.every(Number.isFinite)||!coverage.has(creatureTile(mapId,p[0],p[2])))){outside.push(row[0]);continue;}
  const running=Boolean(row[13]&1),template=templates[entry],speed=(running?7*template.runSpeed:2.5*template.walkSpeed);
  const route={points,speed,run:running};
  // Index the whole route, including segment interiors. This discovers patrols
  // near the rider even when their database spawn is several tiles away.
  const keys=new Set();
  for(let i=0;i<points.length;i++){
   const a=points[i],b=points[(i+1)%points.length],steps=Math.max(1,Math.ceil(Math.hypot(a[0]-b[0],a[2]-b[2])/120));
   for(let j=0;j<=steps;j++){
    const t=j/steps,key=creatureTile(mapId,a[0]+(b[0]-a[0])*t,a[2]+(b[2]-a[2])*t);
    if(!coverage.has(key)){keys.clear();break;}keys.add(key);
   }
   if(!keys.size)break;
  }
  if(!keys.size){outside.push(row[0]);continue;}
  const id=String(row[0]);row[12]=id;patrols[id]=route;
  for(const key of keys){const list=tiles[key]??=[];if(!list.some(r=>r[0]===row[0]))list.push(row);}
 }
 return {patrols,diagnostics:{missingPatrols:missing,outsideCoveragePatrols:outside,unexecutedWaypointScripts:[...scripted]}};
}
