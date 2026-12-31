// Read MySQL dump values as data, never execute imported SQL.
export function sqlValues(text){
 const rows=[];let row=null,value='',quoted=false,string=false,escape=false;
 const push=()=>{const v=value.trim();row.push(string?value:v==='NULL'?null:Number(v));value='';string=false;};
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(escape){value+=({n:'\n',r:'\r',t:'\t','0':'\0'}[c]??c);escape=false;}else if(c==='\\')escape=true;else if(c==="'"){if(text[i+1]==="'"){value+="'";i++;}else quoted=false;}else value+=c;continue;}
  if(c==="'"){quoted=true;string=true;}else if(c==='('){if(row)throw Error('Nested SQL tuple');row=[];}else if(c===','&&row)push();else if(c===')'){if(!row)throw Error('Unmatched SQL tuple');push();rows.push(row);row=null;}else if(row)value+=c;
 }
 if(quoted||row)throw Error('Truncated SQL values');return rows;
}
export function sqlTable(sql,name){
 if(!/^\w+$/.test(name))throw Error('Invalid SQL table');const create=new RegExp('CREATE TABLE `'+name+'` \\(([\\s\\S]*?)\\) ENGINE=').exec(sql);if(!create)return[];
 const columns=[...create[1].matchAll(/^\s*`(\w+)`/gm)].map(m=>m[1]),rows=[];
 const inserts=new RegExp('^INSERT\\s+INTO\\s+`'+name+'`(?:\\s*\\(([^\\n]*?)\\))?\\s+VALUES\\s+([^\\n]+);\\r?$','gim');
 for(const match of sql.matchAll(inserts)){
  const fields=match[1]?[...match[1].matchAll(/`(\w+)`/g)].map(m=>m[1]):columns;
  for(const tuple of sqlValues(match[2])){if(tuple.length!==fields.length)throw Error(`Column mismatch: ${name}`);rows.push(Object.fromEntries(fields.map((c,i)=>[c,tuple[i]])));}
 }return rows;
}
export const creatureTile=(map,x,z)=>`${map}/${Math.floor(32-x/(1600/3))}/${Math.floor(32-z/(1600/3))}`;
export function applyCreatureOverrides(data,overrides={}){
 const found=new Set(),all=[],tiles={};for(const spawn of data.all){const change=overrides.spawns?.[spawn.row[0]],row=spawn.row.slice();let mapId=spawn.mapId;if(change){found.add(String(row[0]));if(change.disabled)continue;mapId=change.mapId??mapId;for(const[key,index]of[['x',2],['y',3],['z',4],['orientation',5]])if(change[key]!==undefined){if(!Number.isFinite(change[key]))throw Error('Invalid spawn override '+row[0]);row[index]=change[key];}if(![0,1].includes(mapId))throw Error('Unsupported override continent');}
  if((overrides.regions||[]).some(r=>r.disabled&&r.mapId===mapId&&row[2]>=r.minX&&row[2]<=r.maxX&&row[4]>=r.minZ&&row[4]<=r.maxZ))continue;
  const next={mapId,row};all.push(next);(tiles[creatureTile(mapId,row[2],row[4])]??=[]).push(row);
 }for(const guid of Object.keys(overrides.spawns||{}))if(!found.has(guid))throw Error('Unknown spawn override GUID '+guid);return{...data,all,tiles};
}
export function joinCreatureDatabase(sql,{maps=[0,1]}={}){
 const templates=Object.fromEntries(sqlTable(sql,'creature_template').map(t=>[t.Entry,{name:t.Name,title:t.SubName||'',type:t.CreatureType,npcFlags:t.NpcFlags,displays:[1,2,3,4].map(i=>Number(t['DisplayId'+i]??t['ModelId'+i])).filter(Boolean),scale:t.Scale,inhabit:t.InhabitType,movement:t.MovementType,rank:t.Rank}]));
 const alternatives=new Map();for(const row of sqlTable(sql,'creature_spawn_entry')){const list=alternatives.get(row.guid)||[];list.push(row.entry);alternatives.set(row.guid,list);}
 const events=new Map();for(const row of sqlTable(sql,'game_event_creature'))if(row.event>0)events.set(row.guid,row.event);
 const pools=new Map(sqlTable(sql,'pool_creature').map(p=>[p.guid,p.pool_entry])),tiles={},all=[];
 const spawnData=new Map(sqlTable(sql,'creature_spawn_data_template').map(t=>[t.Entry,t])),overrides=new Map(sqlTable(sql,'creature_spawn_data').map(s=>[s.Guid,spawnData.get(s.Id)?.ModelId||0]));
 for(const c of sqlTable(sql,'creature')){if(!maps.includes(Number(c.map))||!Number(c.spawnMask)||c.phaseMask!==undefined&&!(Number(c.phaseMask)&1))continue;const entries=(c.id?[c.id]:alternatives.get(c.guid)||[]).filter(id=>templates[id]);if(!entries.length)continue;
  // Scene X/Z = WoW Y/X. Heights and headings remain in native units/radians.
  const row=[Number(c.guid),entries,Number(c.position_y),Number(c.position_z),Number(c.position_x),Number(c.orientation),Number(c.spawndist),Number(c.MovementType),events.get(c.guid)||0,pools.get(c.guid)||0,overrides.get(c.guid)||0],key=creatureTile(c.map,row[2],row[4]);(tiles[key]??=[]).push(row);all.push({mapId:c.map,row});
 }
 const sourceTemplates=new Map(sqlTable(sql,'creature_template').map(t=>[Number(t.Entry),t]));
 for(const [id,t]of Object.entries(templates)){
  const source=sourceTemplates.get(Number(id));
  t.equipment=Number(source.EquipmentTemplateId??source.equipment_id)||0;
  t.walkSpeed=Number(source.SpeedWalk)||1;t.runSpeed=Number(source.SpeedRun)||1;
 }
 const spawnOverrides=new Map(sqlTable(sql,'creature_spawn_data').map(s=>[Number(s.Guid),spawnData.get(s.Id)]));
 for(const {row}of all){const override=spawnOverrides.get(row[0]);row[11]=Number(override?.EquipmentId??-1);row[13]=Number(override?.SpawnFlags)||0;}
 const equipment=Object.fromEntries(sqlTable(sql,'creature_equip_template').map(e=>[e.entry,[1,2,3].map(i=>Number(e['equipentry'+i])||0)]));
 return{templates,tiles,all,equipment};
}
