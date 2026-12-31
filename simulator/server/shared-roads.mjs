import {readRoadDocument,roadDocument,patchedRoadPlanner,RoadEdits} from '../public/road-edits.js';
import {baseRoadKey,validRoadRemoval} from '../public/road-removals.js';

import {setWorldClock} from './shared-world-clock.mjs';
import {readTimeTrialChanges} from './shared-time-trials.mjs';
import {makeTimeTrial} from '../public/time-trial-routes.js';

const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const digest=async value=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
const key=async value=>Array.from(await digest(value),n=>n.toString(16).padStart(2,'0')).join('');
const hour=3600000;
const activeRoads=`FROM shared_roads r WHERE NOT EXISTS (
  SELECT 1 FROM shared_road_removals d WHERE d.map_id=json_extract(r.document,'$.mapId') AND d.road_key='manual:'||r.id
)`;
export function createSharedRoadHandler({database,password,readBase,readDefaults=()=>[],baseTrials={segments:[]},centralNetwork=false}){
  const attempts=new Map();
  return async(request,env)=>{
    const db=database??env?.DB;
    if(!db)return response({error:'Shared road storage is unavailable.'},503);
    const query=(sql,...args)=>db.prepare(sql).bind(...args);
    const list=async(includeDeleted=false)=> (await query(`SELECT json_remove(document,'$.replaces') AS document ${includeDeleted?'FROM shared_roads':activeRoads} ORDER BY rowid`).all()).results.map(r=>JSON.parse(r.document));
    const removals=async()=> (await query('SELECT map_id AS mapId, road_key AS key FROM shared_road_removals ORDER BY map_id, road_key').all()).results;
    const seed=async(id,read,store)=> {
      if(!store)return read();
      const current=await query('SELECT document FROM road_network_seed WHERE key=?',id).first();
      if(current)return JSON.parse(current.document);
      const document=JSON.stringify(await read());
      await query('INSERT OR IGNORE INTO road_network_seed(key,document) VALUES(?,?)',id,document).run();
      return JSON.parse((await query('SELECT document FROM road_network_seed WHERE key=?',id).first()).document);
    };
    const readGraph=(map,store=centralNetwork)=>seed('map-'+map,()=>readBase(map),store);
    const readRoadDefaults=(store=centralNetwork)=>seed('defaults',readDefaults,store);
    try{
      if(request.method==='GET'){
        const params=new URL(request.url).searchParams;
        if(params.has('network')){
          const map=params.get('network');
          if(!['0','1','530','571'].includes(map))return response({error:'Choose a continent.'},400);
          const graph=await readGraph(Number(map),true),defaults=roadDocument(await readRoadDefaults(true));
          return response({...roadDocument(await list()),removed:await removals(),graph,defaults});
        }
        if(params.has('timeTrials'))return response({changes:await readTimeTrialChanges(db)});
        return response({...roadDocument(await list()),removed:await removals()});
      }
      if(request.method!=='POST')return response({error:'Use GET or POST.'},405);
      const origin=request.headers.get('origin');
      if(origin&&origin!==new URL(request.url).origin)return response({error:'Same-origin request required.'},403);
      const body=await request.text();
      if(body.length>8*1024*1024)return response({error:'Road exceeds 8 MB.'},413);
      let packet;
      try{packet=JSON.parse(body);}catch{return response({error:'Invalid request.'},400);}
      const now=Date.now();
      if(packet?.action==='admin on'){
        const secret=password??env?.ROAD_EDITOR_PASSWORD;
        if(!secret)return response({error:'The editor password has not been configured.'},503);
        if(typeof packet.password!=='string'||packet.password.length>256)return response({error:'Invalid password.'},403);
        const id=database?'local':request.headers.get('cf-connecting-ip')??'worker';
        for(const [ip,state] of attempts)if(state.until<=now)attempts.delete(ip);
        const state=attempts.get(id)??{count:0,until:now+60000};
        if(state.count>=5)return response({error:'Too many attempts. Try again in a minute.'},429);
        state.count++;attempts.set(id,state);
        const [actual,expected]=await Promise.all([digest(packet.password),digest(secret)]);
        let difference=0;
        for(let i=0;i<actual.length;i++)difference|=actual[i]^expected[i];
        if(difference)return response({error:'Incorrect editor password.'},403);
        attempts.delete(id);
        const token=crypto.randomUUID()+crypto.randomUUID();
        await query('DELETE FROM road_editor_sessions WHERE expires <= ?',now).run();
        await query('INSERT INTO road_editor_sessions(token,expires) VALUES (?,?)',await key(token),now+8*hour).run();
        return response({token});
      }
      const authorization=request.headers.get('authorization')??'';
      const token=/^Bearer ([a-f0-9-]{72})$/.exec(authorization)?.[1];
      if(!token)return response({error:'Editor access required.'},403);
      const hash=await key(token);
      if(packet?.action==='admin off'){
        await query('DELETE FROM road_editor_sessions WHERE token = ?',hash).run();
        return response({ok:true});
      }
      if(!await query('SELECT token FROM road_editor_sessions WHERE token = ? AND expires > ?',hash,now).first())return response({error:'Editor access expired. Use admin on again.'},403);
      if(packet?.action==='create-time-trial'){
        let route;
        try{route=makeTimeTrial('tt-'+crypto.randomUUID(),packet.route);}
        catch(error){return response({error:error.message},400);}
        const saved=await query(`INSERT INTO shared_time_trials(id,route)
          SELECT ?,? WHERE EXISTS (SELECT 1 FROM road_editor_sessions WHERE token=? AND expires>?)
          AND (SELECT COUNT(*) FROM shared_time_trials WHERE route IS NOT NULL)<100
          AND (SELECT COALESCE(SUM(json_array_length(route,'$.points')),0) FROM shared_time_trials)+?<=100000
          RETURNING id`,route.id,JSON.stringify(route),hash,Date.now(),route.points.length).first();
        if(!saved)return response({error:'Time trial capacity reached or admin access expired.'},409);
        return response({route,changes:await readTimeTrialChanges(db)},201);
      }
      if(packet?.action==='delete-time-trial'){
        const {id}=packet,changes=await readTimeTrialChanges(db),existing=changes.find(change=>change.id===id);
        if(existing?.route===null)return response({changes});
        if(!existing&&!baseTrials.segments.some(segment=>segment.id===id&&segment.trial))
          return response({error:'Time trial not found.'},404);
        if(existing){
          await query(`DELETE FROM shared_time_trials WHERE id=? AND
            EXISTS (SELECT 1 FROM road_editor_sessions WHERE token=? AND expires>?)`,id,hash,Date.now()).run();
        }else{
          await query(`INSERT OR IGNORE INTO shared_time_trials(id,route) SELECT ?,NULL WHERE
            EXISTS (SELECT 1 FROM road_editor_sessions WHERE token=? AND expires>?)`,id,hash,Date.now()).run();
        }
        const updated=await readTimeTrialChanges(db);
        const remaining=updated.find(change=>change.id===id);
        if(existing?remaining:remaining?.route!==null)return response({error:'Time trial could not be removed. Try again.'},409);
        return response({changes:updated});
      }
      if(packet?.action==='set-time'){
        const minute=packet.minute;
        if(!Number.isInteger(minute)||minute<0||minute>=1440)return response({error:'Invalid world time.'},400);
        const worldClock=await setWorldClock(db,minute,hash,Date.now());
        return worldClock?response({worldClock}):response({error:'Editor access expired. Use admin on again.'},403);
      }
      if(packet?.action==='remove'){
        const {mapId,key:roadKey}=packet;
        if(!validRoadRemoval(mapId,roadKey))return response({error:'Invalid road selection.'},400);
        const existing=await removals();
        if(existing.some(r=>r.mapId===mapId&&r.key===roadKey))return response({removed:existing});
        const found=roadKey.startsWith('base:')
          ?(await readGraph(mapId)).edges.some(edge=>baseRoadKey(edge[2])===roadKey)
          :[...await list(true),...await readRoadDefaults()].some(road=>road.mapId===mapId&&'manual:'+road.id===roadKey);
        if(!found)return response({error:'This road is no longer in the shared network.'},404);
        await query(`INSERT OR IGNORE INTO shared_road_removals(map_id,road_key) SELECT ?,?
          WHERE EXISTS (SELECT 1 FROM road_editor_sessions WHERE token = ? AND expires > ?)
          AND (SELECT COUNT(*) FROM shared_road_removals) < 2000`,mapId,roadKey,hash,Date.now()).run();
        const removed=await removals();
        if(!removed.some(r=>r.mapId===mapId&&r.key===roadKey))return response({error:'The road could not be removed. Reopen the map and retry.'},409);
        return response({removed});
      }
      if(packet?.action==='import'){
        let pending;
        try{
          const incoming=readRoadDocument(packet.document).roads;
          const known=[...await readRoadDefaults(),...await list(true)];
          pending=incoming.filter(road=>{
            const prior=known.find(saved=>saved.id===road.id);
            if(prior&&JSON.stringify(prior)!==JSON.stringify(road))throw Error('A road ID has conflicting contents.');
            return !prior;
          });
          readRoadDocument(roadDocument([...await list(),...pending]));
        }catch(error){return response({error:error.message},400);}
        if(pending.length){
          const document=JSON.stringify(pending),samples=pending.reduce((n,r)=>n+r.points.length,0);
          // One statement imports the complete document atomically on SQLite/D1.
          await query(`INSERT OR IGNORE INTO shared_roads(id,document)
            SELECT json_extract(value,'$.id'),value FROM json_each(?)
            WHERE EXISTS (SELECT 1 FROM road_editor_sessions WHERE token = ? AND expires > ?)
            AND (SELECT COUNT(*) ${activeRoads}) + ? <= 1000
            AND (SELECT COALESCE(SUM(json_array_length(document,'$.points')),0) ${activeRoads}) + ? <= 200000
            AND NOT EXISTS (SELECT 1 FROM shared_roads r JOIN json_each(?) incoming
              ON r.id = json_extract(incoming.value,'$.id') WHERE json_remove(r.document,'$.replaces') != incoming.value)`,
            document,hash,Date.now(),pending.length,samples,document).run();
          const saved=await list();
          if(pending.some(road=>!saved.some(r=>JSON.stringify(r)===JSON.stringify(road))))
            return response({error:'Roads could not be imported. Reopen the map and retry.'},409);
        }
        return response({...roadDocument(await list()),removed:await removals()});
      }
      if(packet?.action==='merge-roads'){
        let road;
        try{road=readRoadDocument(roadDocument([packet.road])).roads[0];}
        catch(error){return response({error:error.message},400);}
        const {sources}=packet,map=road.mapId;
        if(!Array.isArray(sources)||sources.length!==2||sources.some(s=>!validRoadRemoval(map,s?.key))||sources[0].key===sources[1].key)
          return response({error:'Choose two different roads to merge.'},400);
        const keys=sources.map(s=>s.key),expected=[];
        let samples=road.points.length;
        for(const source of sources){
          const {key:roadKey}=source;
          let prior;
          if(roadKey.startsWith('base:'))prior=(await readGraph(map)).edges.find(e=>baseRoadKey(e[2])===roadKey)?.[2];
          else{
            const id=roadKey.slice(7),saved=await query(`SELECT document ${activeRoads} AND r.id=?`,id).first();
            const active=saved&&JSON.parse(saved.document);
            if(active?.mapId===map){prior=active.points;expected.push({id,document:saved.document});samples-=prior.length;}
            else prior=(await readRoadDefaults()).find(r=>r.id===id&&r.mapId===map)?.points;
          }
          if(!prior||JSON.stringify(prior)!==JSON.stringify(source.points))
            return response({error:'One of the selected roads has changed. Reload the network.'},409);
        }
        const {results}=await query(`INSERT INTO shared_roads(id,document)
          SELECT ?,? WHERE EXISTS(SELECT 1 FROM road_editor_sessions WHERE token=? AND expires>?)
          AND NOT EXISTS(SELECT 1 FROM shared_roads WHERE id=?)
          AND NOT EXISTS(SELECT 1 FROM shared_road_removals d JOIN json_each(?) j ON d.road_key=j.value WHERE d.map_id=?)
          AND NOT EXISTS(SELECT 1 FROM json_each(?) j LEFT JOIN shared_roads r ON r.id=json_extract(j.value,'$.id')
            WHERE r.document IS NOT json_extract(j.value,'$.document'))
          AND (SELECT COUNT(*) FROM shared_road_removals)+2<=2000
          AND (SELECT COUNT(*) ${activeRoads})+?<=1000
          AND (SELECT COALESCE(SUM(json_array_length(document,'$.points')),0) ${activeRoads})+?<=200000
          RETURNING id`,road.id,JSON.stringify({...road,replaces:keys}),hash,Date.now(),road.id,
          JSON.stringify([...keys,'manual:'+road.id]),map,JSON.stringify(expected),1-expected.length,samples).all();
        if(results.length!==1)return response({error:'The roads changed, admin access expired, or shared capacity was reached.'},409);
        return response({road});
      }
      if(packet?.action==='replace-base-road'){
        let pieces;
        try{pieces=readRoadDocument(roadDocument(packet.roads)).roads;}
        catch(error){return response({error:error.message},400);}
        const map=pieces[0]?.mapId,roadKey=packet.key;
        if(!pieces.length||pieces.length>2||!validRoadRemoval(map,roadKey)||
          pieces.some(p=>p.mapId!==map))return response({error:'Choose a road and its replacement.'},400);
        const original=roadKey.startsWith('base:')
          ?(await readGraph(map)).edges.find(edge=>baseRoadKey(edge[2])===roadKey)?.[2]
          :(await readRoadDefaults()).find(road=>road.mapId===map&&'manual:'+road.id===roadKey)?.points;
        if(!original)return response({error:'Road not found. Reload the network.'},404);
        if(pieces.length===2){
          const [a,b]=pieces.map(p=>p.points),same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
          if(!same(a[0],original[0])||!same(b.at(-1),original.at(-1))||!same(a.at(-1),b[0]))
            return response({error:'The pieces must meet at one cut and preserve the original endpoints.'},400);
        }
        const document=JSON.stringify(pieces.map(p=>({...p,replaces:roadKey})));
        const {results}=await query(`INSERT INTO shared_roads(id,document)
          SELECT json_extract(value,'$.id'),value FROM json_each(?)
          WHERE EXISTS(SELECT 1 FROM road_editor_sessions WHERE token=? AND expires>?)
          AND NOT EXISTS(SELECT 1 FROM shared_road_removals WHERE map_id=? AND road_key=?)
          AND NOT EXISTS(SELECT 1 FROM json_each(?) j JOIN shared_roads r ON r.id=json_extract(j.value,'$.id'))
          AND NOT EXISTS(SELECT 1 FROM json_each(?) j JOIN shared_road_removals d ON d.map_id=? AND d.road_key='manual:'||json_extract(j.value,'$.id'))
          AND (SELECT COUNT(*) FROM shared_road_removals)<2000
          AND (SELECT COUNT(*) ${activeRoads})+?<=1000
          AND (SELECT COALESCE(SUM(json_array_length(document,'$.points')),0) ${activeRoads})+?<=200000
          RETURNING id`,document,hash,Date.now(),map,roadKey,document,document,map,pieces.length,
          pieces.reduce((n,p)=>n+p.points.length,0)).all();
        if(results.length!==pieces.length)return response({error:'The base road changed, admin access expired, or shared capacity was reached.'},409);
        return response({roads:pieces});
      }
      if(packet?.action==='split-road'){
        let pieces;
        try{
          pieces=readRoadDocument(roadDocument(packet.roads)).roads;
          if(pieces.length!==2)throw Error('Choose two road pieces.');
        }catch(error){return response({error:error.message},400);}
        const [left,right]=pieces,same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
        const saved=await query(`SELECT document ${activeRoads} AND r.id=?`,left.id).first();
        const prior=saved&&JSON.parse(saved.document);
        if(prior)delete prior.replaces;
        if(!prior||prior.mapId!==left.mapId)return response({error:'This shared road is no longer available.'},404);
        const next=await query(`SELECT document ${activeRoads} AND r.id=?`,right.id).first();
        if(same(left,prior)&&next?.document===JSON.stringify(right))return response({roads:pieces});
        if(!same(packet.before,prior.points))return response({error:'This road changed on the server. Reload the network before editing it.'},409);
        if(right.mapId!==left.mapId||!same(left.points[0],prior.points[0])||!same(right.points.at(-1),prior.points.at(-1))||
          !same(left.points.at(-1),right.points[0]))return response({error:'The pieces must meet at one cut and preserve the original endpoints.'},400);
        const count=left.points.length+right.points.length-prior.points.length;
        const {results}=await query(`INSERT INTO shared_roads(id,document)
          SELECT json_extract(value,'$.id'),value FROM json_each(?)
          WHERE EXISTS(SELECT 1 FROM road_editor_sessions WHERE token=? AND expires>?)
          AND EXISTS(SELECT 1 ${activeRoads} AND r.id=? AND r.document=?)
          AND NOT EXISTS(SELECT 1 FROM shared_roads WHERE id=?)
          AND NOT EXISTS(SELECT 1 FROM shared_road_removals WHERE map_id=? AND road_key=?)
          AND (SELECT COUNT(*) ${activeRoads})<1000
          AND (SELECT COALESCE(SUM(json_array_length(document,'$.points')),0) ${activeRoads})+?<=200000
          ON CONFLICT(id) DO UPDATE SET document=excluded.document RETURNING id`,
          JSON.stringify(pieces),hash,Date.now(),left.id,saved.document,right.id,right.mapId,'manual:'+right.id,count).all();
        if(results.length!==2)return response({error:'The road changed, admin access expired, or shared capacity was reached.'},409);
        return response({roads:pieces});
      }
      if(packet?.action==='replace-road'){
        let road;
        try{road=readRoadDocument(roadDocument([packet.road])).roads[0];}
        catch(error){return response({error:error.message},400);}
        const saved=await query(`SELECT document ${activeRoads} AND r.id=?`,road.id).first();
        const prior=saved&&JSON.parse(saved.document);
        if(!prior||prior.mapId!==road.mapId)return response({error:'This shared road is no longer available.'},404);
        const document=JSON.stringify(road);
        if(document===saved.document)return response({road});
        if(JSON.stringify(packet.before)!==JSON.stringify(prior.points))
          return response({error:'This road changed on the server. Reload the network before editing it.'},409);
        const changed=await query(`UPDATE shared_roads SET document=? WHERE id=? AND document=?
          AND EXISTS (SELECT 1 FROM road_editor_sessions WHERE token=? AND expires>?)
          AND NOT EXISTS (SELECT 1 FROM shared_road_removals WHERE map_id=? AND road_key=?)
          AND (SELECT COALESCE(SUM(json_array_length(document,'$.points')),0) ${activeRoads}) + ?<=200000
          RETURNING id`,document,road.id,saved.document,hash,Date.now(),road.mapId,'manual:'+road.id,road.points.length-prior.points.length).first();
        if(!changed)return response({error:'The road changed, admin access expired, or shared capacity was reached.'},409);
        return response({road});
      }
      if(packet?.action!=='publish')return response({error:'Unknown action.'},400);
      let road,roads,base,removed;
      try{
        road=readRoadDocument(roadDocument([packet.road])).roads[0];
        roads=await list();
        removed=await removals();
        if(removed.some(r=>r.mapId===road.mapId&&r.key==='manual:'+road.id))
          return response({error:'This shared road was deleted.'},409);
        const saved=await query('SELECT document FROM shared_roads WHERE id=?',road.id).first();
        const prior=saved&&JSON.parse(saved.document);
        if(prior)return JSON.stringify(prior)===JSON.stringify(road)?response({road:prior}):response({error:'Road ID already exists.'},409);
        if(roads.length>=1000||roads.reduce((n,r)=>n+r.points.length,road.points.length)>200000)
          return response({error:'Shared road capacity reached.'},409);
        base=await readGraph(road.mapId);
        const edits=new RoadEdits(roadDocument(await readRoadDefaults()),null);edits.shared=roads;edits.removed=removed;
        const graph=patchedRoadPlanner(base,edits.roadsForGraph(base),edits.removed);
        const start=road.points[0];
        if(packet.allowUnanchored!==true)graph.nearestRoad(start[0],start[2],{maxDistance:.2,height:start[1],heightTolerance:.2});
        graph.addConnection(road.points,road.id);
      }catch(error){return response({error:error.message},400);}
      const data=JSON.stringify(road);
      await query(`INSERT OR IGNORE INTO shared_roads(id,document) SELECT ?,? WHERE EXISTS (SELECT 1 FROM road_editor_sessions WHERE token = ? AND expires > ?) AND (SELECT COUNT(*) ${activeRoads}) < 1000 AND (SELECT COALESCE(SUM(json_array_length(document, '$.points')),0) ${activeRoads}) + ? <= 200000`,road.id,data,hash,Date.now(),road.points.length).run();
      const saved=await query('SELECT document FROM shared_roads WHERE id = ?',road.id).first();
      if(saved?.document!==data)return response({error:'The road could not be published. Reopen the map and retry.'},409);
      return response({road});
    }catch(error){console.error('Shared roads',error);return response({error:'Shared road storage is unavailable.'},503);}
  };
}
