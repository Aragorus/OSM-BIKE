import {business} from './storefront-plan.js?v=streetscape3';
import {speciesName,speciesForm,sourceKind,forestLeafType} from './tree-species.js';
import {pathSegments} from './osm-index.js';
import {Cover as C,coverCode} from './earth-cover.js?v=ground-parallax-safe1';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function metres(value){
  if(typeof value==='number')return Number.isFinite(value)?value:undefined;
  const m=String(value??'').trim().match(/^(-?\d+(?:\.\d+)?)\s*(m|ft|feet|'|cm)?$/i);
  if(!m)return undefined;
  return Number(m[1])*(/^(ft|feet|')$/i.test(m[2]||'')?.3048:m[2]==='cm'?.01:1);
}
export function numeric(value){const n=Number(value);return value!==undefined&&value!==''&&Number.isFinite(n)?n:undefined;}
export function gradeValue(value){const m=String(value??'').match(/^(-?\d+(?:\.\d+)?)\s*(%|°)?$/);return m?clamp(m[2]==='°'?Math.tan(+m[1]*Math.PI/180):+m[1]/100,-.4,.4):undefined;}
const dirt=new Set(['unpaved','gravel','fine_gravel','dirt','earth','ground','sand','compacted','mud','grass','grass_paver','pebblestone','woodchips']);
export function roadAttributes(t={},fallback={}){
  const lanes=numeric(t.lanes),width=metres(t.width??t.est_width),surface=t.surface;
  const track=t.tracktype,smooth=t.smoothness;
  const unpaved=surface?dirt.has(surface):track?track!=='grade1':fallback.dirt;
  const sidewalk=t.sidewalk??(t['sidewalk:both']==='yes'?'both':t['sidewalk:left']==='yes'?'left':t['sidewalk:right']==='yes'?'right':undefined);
  const cycleway=t.cycleway??t['cycleway:both'];
  const side=(key,side,common)=>t[key+':'+side]??common;
  const cycling=t.bicycle??fallback.bicycle,access=t.access??fallback.access;
  return {surface,lanes,width:width>0?clamp(width,.65,36):lanes>0?clamp(lanes*3.1,2.1,36):undefined,
    dirt:unpaved,paved:surface?!unpaved:fallback.paved,tracktype:track,smoothness:smooth,condition:t['surface:condition']??t.condition,incline:gradeValue(t.incline),
    sidewalk,sidewalkLeft:side('sidewalk','left',sidewalk),sidewalkRight:side('sidewalk','right',sidewalk),
    shoulder:t.shoulder,shoulderWidth:metres(t['shoulder:width']),cycleway,cycleLeft:side('cycleway','left',cycleway),cycleRight:side('cycleway','right',cycleway),cycleWidth:metres(t['cycleway:width']),
    structure:t['bridge:structure'],layer:numeric(t.layer)??fallback.layer,bridge:t.bridge!==undefined?t.bridge!=='no':fallback.bridge,
    tunnel:t.tunnel!==undefined?t.tunnel!=='no'&&t.tunnel!=='building_passage':fallback.tunnel,
    cutting:t.cutting&&t.cutting!=='no',embankment:t.embankment&&t.embankment!=='no',
    junction:t.junction,calming:t.traffic_calming,lit:t.lit,maxspeed:t.maxspeed,oneway:t['oneway:bicycle']==='no'?'no':t.oneway??fallback.oneway,
    access,cycling,legal:cycling!=='no'&&!(cycling!=='yes'&&cycling!=='designated'&&(['private','no'].includes(access)||fallback.c==='motorway')),name:t.name,ref:t.ref};
}
export function surfaceKind(s,d=false){
  if(/cobblestone|sett|paving_stones|brick|granite/.test(s??''))return 'cobble';
  if(/concrete/.test(s??''))return 'concrete';
  if(/gravel|pebblestone|compacted/.test(s??''))return 'gravel';
  if(/sand/.test(s??''))return 'sand';
  if(/wood/.test(s??''))return 'wood';
  if(/grass/.test(s??''))return 'grass';
  if(/mud|dirt|ground|earth|unpaved/.test(s??''))return 'dirt';
  return d?'gravel':'road';
}
export const surfaceRoughness=(kind,smooth,track)=>{
  const base={road:.0,concrete:.12,cobble:.52,gravel:.65,dirt:.72,sand:1,wood:.3,grass:.8}[kind]??0;
  const extra={excellent:0,good:.04,intermediate:.2,bad:.42,very_bad:.65,horrible:.85,very_horrible:1,impassable:1}[smooth]??0;
  return Math.max(base,extra,({grade1:0,grade2:.35,grade3:.6,grade4:.8,grade5:1}[track]??0));
};
export function buildingAttributes(t={}){
  const kind=t.building&&t.building!=='yes'?t.building:t['building:use']??t.amenity??t.tourism??t['building:part']??'house';
  const levels=numeric(t['building:levels']),roofLevels=numeric(t['roof:levels']),minLevel=numeric(t['building:min_level']);
  const shape=t['roof:shape']??t['building:roof:shape']??t['building:shape'];
  const degrees=value=>numeric(value?.toString().trim().replace(/\u00b0$/,''));
  const roofAngle=degrees(t['roof:angle']);
  const aliases={pitched:'gabled',pyramid:'pyramidal',cone:'pyramidal',half_hipped:'half-hipped'};
  const roofShape=Object.hasOwn(aliases,shape)?aliases[shape]:shape??(roofAngle>0||roofLevels>0||metres(t['roof:height'])>0?'hipped':undefined);
  const roofHeight=metres(t['roof:height'])??(roofLevels!==undefined?roofLevels*2.7:undefined);
  const measured=metres(t.height);
  const height=measured>0?measured:levels>0?levels*3+(roofHeight??0):undefined;
  return {kind,utility:['toilets','shelter','waste_disposal'].includes(t.amenity)||['substation','transformer'].includes(t.power),explicitHeight:measured>0,h:height>0?clamp(height,1,550):undefined,levels,roofHeight,roofShape,roofAngle,flat:roofShape==='flat',
    roofMaterial:t['roof:material']??t['building:roof:material'],roofColor:t['roof:colour']??t['roof:color'],roofDirection:degrees(t['roof:direction'])??({N:0,NE:45,E:90,SE:135,S:180,SW:225,W:270,NW:315}[String(t['roof:direction']).toUpperCase()]),roofOrientation:t['roof:orientation'],
    wallMaterial:t['building:facade:material']??t['building:material']??t.material,wallColor:t['building:colour']??t['building:color'],architecture:t['building:architecture'],
    minLevel,use:t['building:use'],genericBuilding:!t.building||t.building==='yes',country:t['addr:country'],historic:t.historic,startDate:t.start_date,base:metres(t.min_height)??(minLevel??0)*3,part:Boolean(t['building:part']&&t['building:part']!=='no'),name:t.name,number:t['addr:housenumber']??t.housenumber,street:t['addr:street']??t['addr:place']??t.street};
}
export function plantMeta(t,individual=false){
  return {mapped:individual||metres(t.height)>0,heightKnown:metres(t.height)>0,crown:metres(t.diameter_crown),
    individual,leafType:forestLeafType(t),leafCycle:t.leaf_cycle,deciduous:t.leaf_cycle==='deciduous',species:speciesName(t),
    oldGrowth:t.old_growth==='yes'||t.forest_type==='old_growth'};
}
export function vegetationKind(t={}){
  const species=String(speciesName(t)??'').toLowerCase();
  const kind=sourceKind(speciesForm(species));
  if(kind!==undefined)return kind;
  const leaf=forestLeafType(t);
  if(leaf==='palm'||/palm/.test(species))return 4;
  if(/pinus|picea|abies|larix|cedrus/.test(species)||leaf==='needleleaved')return 0;
  if(leaf==='broadleaved'||/quercus|platanus|acer|fagus|betula|citrus/.test(species))return 1;
  if(leaf==='mixed')return undefined;
  if(t.landuse==='orchard')return /olive/.test(species)?3:1;
  if(t.landuse==='vineyard')return 5;
  if(t.natural==='shrubbery'||t.natural==='scrub')return 2;
  return undefined;
}
export function boundsOf(p){let l=Infinity,b=Infinity,r=-Infinity,t=-Infinity;for(const [x,z] of p){l=Math.min(l,x);r=Math.max(r,x);b=Math.min(b,z);t=Math.max(t,z);}return [l,b,r,t];}
export const midpoint=([l,b,r,t])=>[(l+r)/2,(b+t)/2];
export const owns=(p,e,n,s)=>p[0]<=e&&p[0]>e-s&&p[1]<=n&&p[1]>n-s;
export function inside(p,ring){let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;}
const same=(a,b)=>a&&b&&Math.hypot(a[0]-b[0],a[1]-b[1])<.03;
function rings(paths){
  const pending=paths.filter(p=>p.length>1).map(p=>p.slice()),out=[];
  while(pending.length){const p=pending.shift();while(!same(p[0],p.at(-1))){const i=pending.findIndex(q=>same(q[0],p.at(-1))||same(q.at(-1),p.at(-1)));if(i<0)break;const q=pending.splice(i,1)[0];if(!same(q[0],p.at(-1)))q.reverse();p.push(...q.slice(1));}if(p.length>=4&&same(p[0],p.at(-1)))out.push(p.slice(0,-1));}
  return out;
}
// OpenMapTiles folds tunnel/bridge into brunnel. Check both encodings
// before discarding the source attributes or projecting track geometry.
export function hiddenRail(t,kind=t.railway??t.subclass){
  if(kind==='subway'||kind==='metro'||t.route==='subway'||t.route==='metro'||t.station==='subway')return true;
  if(t.brunnel==='tunnel'||(t.tunnel&&!['no','false','0'].includes(String(t.tunnel))))return true;
  if(t.location==='underground'||t.location==='underwater'||Number(t.level)<0)return true;
  // Layer is relative to nearby features. An explicit bridge can still
  // have a negative layer beneath another bridge.
  return Number(t.layer)<0&&t.brunnel!=='bridge'&&(!t.bridge||t.bridge==='no')&&
    t.location!=='surface'&&t.location!=='overground'&&t.location!=='elevated';
}
export function readDetail(elements,frame){
  const buildings=[],features=[],businesses=[],vegetation=[],areas=[],roadTags=new Map(),roads=new Map();
  const project=p=>frame.project([p.lat,p.lon]);
  const path=geometry=>(geometry??[]).filter(p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)).map(project);
  const consumed=new Set(elements.filter(e=>e.type==='relation'&&(e.tags?.building||e.tags?.['building:part'])).flatMap(e=>(e.members??[]).filter(m=>m.role==='outer').map(m=>m.ref)));
  for(const e of elements){
    const id=e.id;
    let t=e.tags??{};
    const shop=business(t);
    if(shop){
      const shape=e.type==='node'?path([e]):e.type==='relation'?
        (e.members??[]).filter(m=>m.role==='outer').flatMap(m=>path(m.geometry)):path(e.geometry);
      if(shape.length){
        const [l,b,r,u]=boundsOf(shape);
        businesses.push({...shop,id:e.type+'/'+id,buildingId:t.building||t['building:part']?id:undefined,p:[[(l+r)/2,(b+u)/2]]});
      }
    }
    if(t.railway&&hiddenRail(t)){
      // A shared tram/road way or station building can still be useful.
      if(!t.highway&&!t.building&&!t['building:part']&&!t.barrier)continue;
      t={...t};delete t.railway;
    }
    if(e.type==='node'&&Number.isFinite(e.lat)&&Number.isFinite(e.lon)){features.push({id,t,p:[project(e)],node:true});continue;}
    const points=path(e.geometry);
    if(e.type==='way'&&t.highway){roadTags.set(id,t);roads.set(id,points);}
    const outer=e.type==='relation'?rings((e.members??[]).filter(m=>m.role==='outer'||!m.role).map(m=>path(m.geometry))):rings([points]);
    const inner=e.type==='relation'?rings((e.members??[]).filter(m=>m.role==='inner').map(m=>path(m.geometry))):[];
    if((t.building||t['building:part'])&&!['no','demolished','collapsed'].includes(t.building)&&!(e.type==='way'&&consumed.has(id))){
      for(const [i,p] of outer.entries())buildings.push({id: id*10+(e.type==='relation'?4:0)+i,osmId:id,p,holes:inner.filter(h=>inside(h[0],p)),bounds:boundsOf(p),...buildingAttributes(t)});
      continue;
    }
    const landCode=coverCode('landcover',{...t,class:t.natural??t.landuse??t.leisure,wetland:t.wetland});
    for(const p of outer){
      const holes=inner.filter(h=>inside(h[0],p)),zone={rings:[p,...holes],bounds:boundsOf(p),osmId:e.type+'/'+id,code:landCode,t,waterType:t.water==='river'||t.water==='canal'?'river':undefined};
      if(landCode)areas.push(zone);
      if(forestLeafType(t)||t.leaf_cycle||speciesName(t)||(t.height||t.old_growth||t.forest_type)&&(t.landuse==='forest'||t.natural==='wood')||t.landuse==='orchard'||t.landuse==='vineyard'||t.crop||t.produce||['farmland','allotments','flowerbed','plant_nursery'].includes(t.landuse)||t.leisure==='garden')vegetation.push(zone);
    }
    if(e.type==='relation'&&(t.barrier||t.historic==='citywalls'||t.man_made==='wall'||t.natural==='hedge'))for(const m of e.members??[]){
      const p=path(m.geometry);
      if(p.length>1)features.push({id:m.ref,t,p,node:false});
    }
    if(points.length>=2)features.push({id,t,p:points,node:false});
  }
  return {buildings,features,businesses,areas,vegetation,roadTags,roads};
}
// Fetch the original attributes only around active tiles; vector data remains the fallback.
export function detailQuery(bbox){
  return '[out:json][timeout:18][bbox:'+bbox+'];('+[
    'way[highway]',
    'way[building]','relation[building]','nwr["building:part"]',
    'nwr[natural~"^(tree|tree_row|shrubbery|cliff|peak|volcano|cave_entrance|spring|wood|scrub|wetland|heath|glacier|snow|snowfield|ice_shelf)$"]',
    'nwr[landuse~"^(farmland|orchard|vineyard|meadow|allotments|flowerbed|plant_nursery|farmyard|residential|industrial|commercial|retail)$"]',
    'nwr[landuse=forest]','way[leisure=garden]','relation[leisure=garden]',
    'nwr[barrier]','way[man_made=wall]','way[historic=citywalls]','way[natural=hedge]','nwr[natural=water][water~"^(lake|river|reservoir|canal|pond)$"]','nwr[waterway~"^(river|stream|canal|drain|ditch|waterfall|dam|weir)$"]',
    'node[highway~"^(street_lamp|traffic_signals|stop|give_way|bus_stop|crossing|milestone|speed_camera|mini_roundabout|turning_circle)$"]',
    'nwr[shop][name]','nwr[amenity~"^(cafe|restaurant|fast_food|ice_cream|pub|bar|pharmacy|bank|biergarten)$"][name]',
    'nwr[tourism~"^(hotel|guest_house|hostel)$"][name]',
    'node[traffic_sign]','node[traffic_calming]','node[entrance]','node["addr:housenumber"]','node[amenity=parking_entrance]',
    'nwr[man_made~"^(pier|breakwater|lighthouse|tower|mast|water_tower|windmill|silo|storage_tank)$"]',
    'nwr[power~"^(line|minor_line|tower|pole|generator)$"]','nwr[railway~"^(rail|light_rail|tram|narrow_gauge|level_crossing|crossing|station)$"][tunnel!~"^(yes|building_passage|cut_and_cover)$"][location!~"^(underground|underwater)$"][station!="subway"]',
    'nwr[aerialway]','node[amenity~"^(bench|drinking_water|waste_basket|shelter|bicycle_parking)$"]','node[tourism=viewpoint]','nwr[historic~"^(monument|memorial|ruins|wayside_cross|castle)$"]'
  ].join(';')+';);out geom;';
}
// A much smaller query for the most visible streetscape features when the
// comprehensive region is too large for Overpass or the provider is down.
export function streetscapeQuery(bbox){
  return '[out:json][timeout:12][bbox:'+bbox+'];('+[
    'nwr[barrier~"^(hedge|hedge_bank|wall|city_wall|retaining_wall|fence|chain)$"]',
    'wr[man_made=wall]','wr[historic=citywalls]','wr[natural=hedge]',
    'node[barrier~"^(gate|lift_gate|swing_gate|entrance|wicket_gate|kissing_gate|stile|cycle_barrier|bollard)$"]',
    'node["addr:housenumber"]','node[entrance]',
    'wr[building]','wr["building:part"]','node[natural=tree]','way[natural=tree_row]',
    'wr[natural=wood]','wr[landuse=forest]','wr[landuse~"^(farmyard|residential|industrial|commercial|retail)$"]',
    'wr[natural~"^(glacier|snow|snowfield|ice_shelf)$"]',
    'nwr[shop][name]','nwr[amenity~"^(cafe|restaurant|fast_food|ice_cream|pub|bar|pharmacy|bank|biergarten)$"][name]',
    'nwr[tourism~"^(hotel|guest_house|hostel)$"][name]'
  ].join(';')+';);out geom;';
}
// IDs on OpenMapTiles are usually OSM ID * 10 plus a geometry discriminator.
// Check the actual geometry too, avoiding an unrelated original way with the same ID.
export function roadMatch(detail,w){
  if(!detail)return null;
  if(!detail.roads){const tags=detail.tags?.get(Math.floor(w.id/10));return tags?{tags}:null;}
  const mid=[(w.a[0]+w.b[0])/2,(w.a[1]+w.b[1])/2],vx=w.b[0]-w.a[0],vz=w.b[1]-w.a[1],len=Math.hypot(vx,vz);
  for(const id of [Math.floor(w.id/10),w.id]){
    const t=detail.roadTags?.get(id),p=detail.roads?.get(id);
    if(!t||!p?.length)continue;
    const path=pathSegments(p);
    let best=null;
    for(const {a,dx,dz,d,offset} of path.near(mid)){
      const f=clamp(((mid[0]-a[0])*dx+(mid[1]-a[1])*dz)/(dx*dx+dz*dz||1),0,1);
      const dist=Math.hypot(mid[0]-a[0]-f*dx,mid[1]-a[1]-f*dz);
      if(dist<(best?.dist??12))best={dist,station:offset+d*f,reverse:vx*dx+vz*dz<0};
    }
    if(!best)continue;
    const offset=path.length;
    const tags={...t};
    if(best.reverse){
      for(const key of ['sidewalk','cycleway','shoulder','tree_lined']){const a=tags[key+':left'],b=tags[key+':right'];if(a!==undefined||b!==undefined){tags[key+':left']=b;tags[key+':right']=a;}if(tags[key]==='left')tags[key]='right';else if(tags[key]==='right')tags[key]='left';}
      const incline=gradeValue(tags.incline);if(incline!==undefined)tags.incline=(-incline*100)+'%';
      if(['yes','1','true'].includes(tags.oneway))tags.oneway='-1';else if(tags.oneway==='-1')tags.oneway='yes';
    }
    return {tags,station:Math.max(0,(best.reverse?offset-best.station:best.station)-len/2),spanLength:offset};
  }
  return null;
}
export function roadTagFor(detail,w){return roadMatch(detail,w)?.tags??{};}
export const roadColors={road:'#505255',concrete:'#9a9b9d',cobble:'#5052ff',gravel:'#8b8068',dirt:'#94704a',sand:'#cba979',wood:'#705637',grass:'#69872d'};
export function maskSurface(r,g,b){let kind='road',best=Infinity;for(const [k,v] of Object.entries(roadColors)){const d=(r-parseInt(v.slice(1,3),16))**2+(g-parseInt(v.slice(3,5),16))**2+(b-parseInt(v.slice(5,7),16))**2;if(d<best){best=d;kind=k;}}return kind;}
