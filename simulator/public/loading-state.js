export const STARTUP_VEGETATION_MAX_MS=60000;
// Render only after the join completes. In particular, closing the pre-bake
// gate queues joinRide asynchronously; the world must not draw in that gap.
export function holdWorldRendering({joined=false,autoJoinPending=false,joiningRide=false,hasStart=false}={}){
 return !joined&&(autoJoinPending||joiningRide||hasStart);
}
const typeName={tree:'Trees',shrub:'Shrubs',scrub:'Shrubs',grass:'Grass geometry',crop:'Crops',flower:'Flowers',wildflower:'Flowers',fern:'Ferns',fungus:'Fungi',aquatic:'Aquatic plants',debris:'Debris',shore:'Shore plants',ornamental:'Ornamental plants',vine:'Climbers',succulent:'Succulents',groundcover:'Ground cover'};
export function vegetationLoadingState(snapshot,timedOut=false){
 if(!snapshot)return null;
 const items=snapshot.items??[],rows=new Map(),models=new Map();
 let ready=0,failed=0,cached=0,generated=0,geometry=0;
 for(const item of items){
  const type=typeName[item.kind]??(item.kind?item.kind[0].toUpperCase()+item.kind.slice(1).replaceAll('_',' '):'Other plants');
  let row=rows.get(type);if(!row)rows.set(type,row={type,total:0,ready:0,cached:0,failed:0});
  row.total++;
  const name=item.name??'Unnamed recipe',key=type+'/'+name;
  let model=models.get(key);if(!model)models.set(key,model={name,type,total:0,ready:0,failed:0});
  model.total++;if(item.status==='ready')model.ready++;else if(item.status==='failed')model.failed++;
  if(item.status==='ready'){ready++;row.ready++;if(item.source==='cache'){cached++;row.cached++;}else if(item.source==='geometry')geometry++;else generated++;}
  else if(item.status==='failed'){failed++;row.failed++;}
 }
 const total=items.length,settled=ready+failed;
 const complete=snapshot.planned&&settled===total;
 // Unknown recipes can be discovered until the tile's placement pass settles.
 const fraction=complete||timedOut?1:total?Math.min(.95,settled/total):0;
 return {total,ready,failed,cached,generated,geometry,queued:total-settled-items.filter(i=>i.status==='baking').length,baking:items.filter(i=>i.status==='baking').map(i=>i.name+(i.kind==='tree'?' (variant '+((i.variant??0)+1)+')':'')),rows:[...rows.values()].sort((a,b)=>a.type.localeCompare(b.type)),models:[...models.values()].sort((a,b)=>a.type.localeCompare(b.type)||a.name.localeCompare(b.name)),planned:snapshot.planned,tilesReady:snapshot.tilesReady,tilesTotal:snapshot.tilesTotal,complete:complete||timedOut,deferred:timedOut&&!complete,fraction};
}
export function rideLoadingState({terrain=false,textures=false,bike=false,placements=false,detail=false,sceneryReady=0,sceneryTotal=0,vegetation=null}={}){
 const scenery=sceneryTotal>0?Math.min(1,sceneryReady/sceneryTotal):placements?1:0;
 const complete=terrain&&textures&&bike&&placements&&detail&&scenery===1&&(!vegetation||vegetation.complete);
 const progress=Math.round((Number(terrain)+Number(textures)+Number(bike)+Number(placements)+Number(detail)+scenery+(vegetation?.fraction??0))/(vegetation?7:6)*100);
 const message=!terrain?'Loading starting terrain...':!textures?'Loading ground textures...':!bike?'Loading bike and rider...':!placements?'Loading nearby buildings...':!detail?'Preparing grass and flowers...':scenery<1?`Loading nearby scenery (${sceneryReady}/${sceneryTotal})...`:vegetation&&!vegetation.complete?(vegetation.total?`Preparing vegetation (${vegetation.ready+vegetation.failed}/${vegetation.total})...`:'Planning nearby vegetation...'):'Starting ride...';
 return{complete,progress,message};
}
