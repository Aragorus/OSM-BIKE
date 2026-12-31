import {timeTrialCatalog} from '../public/time-trial-routes.js';

export async function readTimeTrialChanges(db){
  if(!db)return [];
  const {results}=await db.prepare('SELECT id, route FROM shared_time_trials ORDER BY id').bind().all();
  return results.map(({id,route})=>({id,route:route===null?null:JSON.parse(route)}));
}

export async function readTimeTrialCatalog(db,base){
  return timeTrialCatalog(base,await readTimeTrialChanges(db));
}
