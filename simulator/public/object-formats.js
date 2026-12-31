// Classic Era's modern ADT object, WMO v17, and MD21/SKIN layouts.
// Coordinates/layouts cross-checked against wow.export (MIT).
export function sections(buffer,start=0,end=buffer.byteLength,reverse=true){
  const v=new DataView(buffer),out=[];if(start<0||end>v.byteLength)throw Error('Invalid chunk range');
  for(let p=start;p<end;){if(p+8>end)throw Error('Truncated object chunk');let tag=String.fromCharCode(...new Uint8Array(buffer,p,4));if(reverse)tag=tag.split('').reverse().join('');const size=v.getUint32(p+4,true),at=p+8;if(at+size>end)throw Error('Truncated '+tag);out.push({tag,at,size});p=at+size;}return out;
}
const floats=(v,p,n)=>Array.from({length:n},(_,i)=>v.getFloat32(p+i*4,true));
function array(v,count,offset,stride,limit=v.byteLength){if(count>2e6||offset<0||offset+count*stride>limit)throw Error('Invalid object array');}
function uints(v,s){if(!s)return[];if(s.size%4)throw Error('Invalid ID array');return Array.from({length:s.size/4},(_,i)=>v.getUint32(s.at+i*4,true));}
export function parseObjectADT(buffer){
  const v=new DataView(buffer),s=sections(buffer),out=[];if(v.getUint32(s.find(c=>c.tag==='MVER')?.at??0,true)!==18)throw Error('Expected object ADT v18');
  for(const chunk of s){if(!['MODF','MDDF'].includes(chunk.tag))continue;const wmo=chunk.tag==='MODF',stride=wmo?64:36;if(chunk.size%stride)throw Error('Invalid placement size');
    for(let p=chunk.at;p<chunk.at+chunk.size;p+=stride){const flags=v.getUint16(p+(wmo?56:34),true);if(!(flags&(wmo?8:64)))throw Error('Classic object requires filename lookup');const position=floats(v,p+8,3),rotation=floats(v,p+20,3);if(![...position,...rotation].every(Number.isFinite))throw Error('Non-finite placement');const scale=wmo?(flags&4?v.getUint16(p+62,true)/1024:1):v.getUint16(p+32,true)/1024;out.push({type:wmo?'wmo':'m2',file:v.getUint32(p,true),id:v.getUint32(p+4,true),p:position,r:rotation,s:scale,...wmo?{bounds:floats(v,p+32,6),doodadSet:v.getUint16(p+58,true),nameSet:v.getUint16(p+60,true)}:{}});}
  }return out;
}
export function parseWMORoot(buffer){
  const v=new DataView(buffer),s=sections(buffer),get=t=>s.find(c=>c.tag===t),h=get('MOHD'),m=get('MOMT'),i=get('MOGI');if(!h||h.size<64||!get('MVER')||v.getUint32(get('MVER').at,true)!==17)throw Error('Expected WMO v17 root');
  if(get('MOTX')?.size)throw Error('Legacy WMO texture filenames are not supported in this build');
  const count=v.getUint32(h.at+4,true),ids=uints(v,get('GFID'));if(count>1024||ids.length<count||!i||i.size<count*32)throw Error('Invalid WMO group list');
  const groups=Array.from({length:count},(_,j)=>({file:ids[j],flags:v.getUint32(i.at+j*32,true),bounds:floats(v,i.at+j*32+4,6)})).filter(g=>g.file);
  const materials=[];if(m){if(m.size%64)throw Error('Invalid WMO materials');for(let p=m.at;p<m.at+m.size;p+=64)materials.push({flags:v.getUint32(p,true),shader:v.getUint32(p+4,true),blend:v.getUint32(p+8,true),texture:v.getUint32(p+12,true)});}
  return{type:'wmo',groups,materials,wmoId:v.getUint32(h.at+32,true),bounds:floats(v,h.at+36,6)};
}
function swizzle(data){for(let i=0;i<data.length;i+=3){const y=data[i+1];data[i+1]=data[i+2];data[i+2]=-y;}return data;}
function f32(buffer,s){return s?new Float32Array(buffer.slice(s.at,s.at+s.size)):null;}
function u16(buffer,s){return s?new Uint16Array(buffer.slice(s.at,s.at+s.size)):null;}
export function parseWMOGroup(buffer,ignoredPortalFaces){
  const v=new DataView(buffer),g=sections(buffer).find(c=>c.tag==='MOGP');if(!g||g.size<68)throw Error('Missing WMO group');const s=sections(buffer,g.at+68,g.at+g.size),get=t=>s.find(c=>c.tag===t);
  const positions=swizzle(f32(buffer,get('MOVT'))||new Float32Array()),normals=swizzle(f32(buffer,get('MONR'))||new Float32Array(positions.length)),uvs=f32(buffer,get('MOTV'))||new Float32Array(positions.length/3*2),indices=u16(buffer,get('MOVI'))||new Uint16Array();if(positions.length%3||positions.length>6e6||normals.length!==positions.length||uvs.length!==positions.length/3*2||indices.length%3||!positions.every(Number.isFinite))throw Error('Invalid WMO mesh');for(const i of indices)if(i>=positions.length/3)throw Error('WMO index outside mesh');
  const b=get('MOBA'),batches=[];if(b){if(b.size%24)throw Error('Invalid WMO batches');for(let p=b.at;p<b.at+b.size;p+=24){const first=v.getUint32(p+12,true),count=v.getUint16(p+16,true),flags=v.getUint8(p+22),material=flags&2?v.getUint16(p+10,true):v.getUint8(p+23);if(first+count>indices.length||first%3||count%3)throw Error('Invalid WMO batch range');batches.push({first,count,material});}}
  // Classic MOPY stores uint8 flags + uint8 material per triangle. Forever's
  // MPY2 widens both fields to uint16. Ignoring it made decorative faces fall
  // through to the legacy no-flags fallback and become collision geometry.
  const legacyInfo=get('MOPY'),wideInfo=get('MPY2'),collision=[],faces=indices.length/3;
  if(legacyInfo&&legacyInfo.size!==faces*2||wideInfo&&wideInfo.size!==faces*4)throw Error('Invalid WMO face flags');
  const info=wideInfo||legacyInfo,stride=wideInfo?4:2;
  for(let face=0;face<faces;face++){const at=info?info.at+face*stride:0,flags=wideInfo?v.getUint16(at,true):info?v.getUint8(at):32;
    if(wideInfo&&flags===72&&ignoredPortalFaces?.has(face)&&v.getUint16(at+2,true)===65535)continue;
    if((flags&8)||((flags&32)&&!(flags&4))){const i=face*3;collision.push(indices[i],indices[i+1],indices[i+2]);}
  }
  return{positions,normals,uvs,indices,batches,groupId:v.getUint32(g.at+56,true),collision:new Uint32Array(collision)};
}
function m2Data(buffer){const s=sections(buffer,0,buffer.byteLength,false),md=s.find(c=>c.tag==='MD21');if(!md||md.size<304)throw Error('Expected MD21 static model');return{s,b:new DataView(buffer,md.at,md.size)};}
export function parseM2Info(buffer){
  const{s,b}=m2Data(buffer),ids=uints(new DataView(buffer),s.find(c=>c.tag==='SFID')),tx=uints(new DataView(buffer),s.find(c=>c.tag==='TXID'));const n=b.getUint32(80,true),offset=b.getUint32(84,true);array(b,n,offset,16);const textures=Array.from({length:n},(_,i)=>b.getUint32(offset+i*16,true)===0?tx[i]||0:0);const count=b.getUint32(112,true),at=b.getUint32(116,true);array(b,count,at,4);const materials=Array.from({length:count},(_,i)=>({flags:b.getUint16(at+i*4,true),blend:b.getUint16(at+i*4+2,true)}));
  if(!ids[0]||textures.some((t,i)=>!t&&b.getUint32(offset+i*16,true)===0))throw Error('Missing M2 file ID references');return{type:'m2',skins:ids,viewCount:b.getUint32(68,true),bounds:floats(b,160,6),textures,materials};
}
export function parseStaticM2(buffer,skinBuffer,options={}){
  const{b}=m2Data(buffer),skin=new DataView(skinBuffer);if(skin.byteLength<48||skin.getUint32(0,true)!==0x4e494b53)throw Error('Expected SKIN');const count=b.getUint32(60,true),offset=b.getUint32(64,true);array(b,count,offset,48);const positions=new Float32Array(count*3),normals=new Float32Array(count*3),uvs=new Float32Array(count*2),secondaryUvs=options.waterfall||options.materialTracks?new Float32Array(count*2):null;
  for(let i=0;i<count;i++){const p=offset+i*48;positions.set(floats(b,p,3),i*3);normals.set(floats(b,p+20,3),i*3);uvs.set(floats(b,p+32,2),i*2);if(secondaryUvs)secondaryUvs.set(floats(b,p+40,2),i*2);}swizzle(positions);swizzle(normals);
  const ni=skin.getUint32(4,true),io=skin.getUint32(8,true),nt=skin.getUint32(12,true),to=skin.getUint32(16,true);array(skin,ni,io,2);array(skin,nt,to,2);const indices=new Uint32Array(nt);for(let i=0;i<nt;i++){const at=skin.getUint16(to+i*2,true);if(at>=ni)throw Error('Invalid SKIN triangle');indices[i]=skin.getUint16(io+at*2,true);if(indices[i]>=count)throw Error('Invalid SKIN vertex');}
  const ns=skin.getUint32(28,true),so=skin.getUint32(32,true),nu=skin.getUint32(36,true),uo=skin.getUint32(40,true);array(skin,ns,so,48);array(skin,nu,uo,24);const sections=Array.from({length:ns},(_,i)=>{const p=so+i*48;return{first:skin.getUint16(p+8,true)+(skin.getUint16(p+2,true)<<16),count:skin.getUint16(p+10,true)};});
  const nc=b.getUint32(128,true),co=b.getUint32(132,true);array(b,nc,co,2);const batches=[],used=new Set();for(let i=0;i<nu;i++){const p=uo+i*24,section=skin.getUint16(p+4,true),combo=skin.getUint16(p+16,true),material=skin.getUint16(p+10,true);if(used.has(section)&&!options.waterfall)continue;const part=sections[section];if(!part||part.first+part.count>indices.length||combo>=nc)throw Error('Invalid static model batch');used.add(section);batches.push({...part,material,texture:b.getUint16(co+combo*2,true),...(options.waterfall||options.materialTracks?{nativeBatch:i}:{})});}
  const nci=b.getUint32(216,true),cio=b.getUint32(220,true),ncp=b.getUint32(224,true),cpo=b.getUint32(228,true);array(b,nci,cio,2);array(b,ncp,cpo,12);const collisionPositions=swizzle(Float32Array.from({length:ncp*3},(_,i)=>b.getFloat32(cpo+i*4,true))),collision=new Uint32Array(nci);for(let i=0;i<nci;i++){collision[i]=b.getUint16(cio+i*2,true);if(collision[i]>=ncp)throw Error('Invalid M2 collision');}
  if(!positions.every(Number.isFinite)||!collisionPositions.every(Number.isFinite))throw Error('Invalid static model coordinates');return{positions,normals,uvs,indices,batches,collisionPositions,collision,...(secondaryUvs?{secondaryUvs}:{})};
}
export function largePlacement(p,info,metres=8){
  const category=info?.name&&classifyObject(info.name,info.type);
  if(category==='building'||category==='city')return true;
  if(category==='dock'||info?.dock||info?.vegetation||info?.bridge||info?.scenery||info?.passage)return true;if(p.type==='wmo')return p.bounds&&Math.max(Math.abs(p.bounds[3]-p.bounds[0]),Math.abs(p.bounds[5]-p.bounds[2]))*.9144>=metres;
  return info?.bounds&&Math.max(Math.abs(info.bounds[3]-info.bounds[0]),Math.abs(info.bounds[4]-info.bounds[1]))*p.s*.9144>=metres;
}
export function isStreetlamp(name=''){
  const file=name.toLowerCase().split('/').at(-1);
  return /(?:streetlamp|lamppost)/.test(file)&&!/wrecked|broken|unlit|off\.m2/.test(file);
}
export function isFlightStand(name=''){
  return /(?:gryphon|griffin|hippogryph|wyvern|windrider|bat|flightmaster|taxi)[a-z0-9_ -]*(?:roost|nest|stand|perch|platform)/i.test(name.split('/').at(-1)??'')
    &&!/ruined|_\d{3}\.wmo$/i.test(name);
}
export function isWaterfall(name=''){
  const base=name.toLowerCase().split('/').at(-1)||'';
  return /water.?fall/.test(base)&&/\.m2$/.test(base)&&!/sand|lava|frozen|mist|ripple|drip|tree|collision/.test(base);
}
export function isLighthouseBeam(name=''){return /(?:^|\/)stormwind_lighthousebeam_01\.m2$/i.test(name);}
// Dock decks and their structural pieces are riding surfaces, including small ramps.
export function isDock(name=''){
  const n=name.toLowerCase(),base=n.split('/').at(-1)??'';
  if(/ship|boat|transport|wreck|destroy|destruct|particle|_fx|pierc/.test(base))return false;
  return /dock|(?:^|_)pier(?:_|[0-9.]|$)|jetty|gangplank|boardingramp/.test(base)
    ||/\/docks?\//.test(n)&&/boardwalk|plank|ramp|pylon|beam|post|stairs|platform|curve/.test(base);
}
export function classifyObject(name='',type='m2'){
  if(type==='m2'&&isWaterfall(name))return 'scenery';
  if(isDock(name))return 'dock';
  if(isFlightStand(name))return type==='wmo'?'building':'scenery';
  if(type==='m2'&&isStreetlamp(name))return 'scenery';
  // These dungeon-labelled models have native placements on outdoor Kalimdor.
  if(type==='wmo'&&/^world\/wmo\/dungeon\/kl_ahnqiraj\/(?:40man(?:courtyard|enterance)|(?:inner|outer)gateenterance)\.wmo$/i.test(name))return 'passage';
  if(type==='wmo'&&/^world\/wmo\/dungeon\/kl_ahnqiraj\/(?:ahn_qiraj_(?:columnd|facade|object)|(?:eastern|western)frontlandscape)\.wmo$/i.test(name))return 'building';
  if(type==='wmo'&&/^world\/wmo\/dungeon\/md_hive\/(?:exterior_(?:arch|piece0[1-5])|mini-hive_(?:b|c(?:_albino)?|e(?:_albino)?|f_albino))\.wmo$/i.test(name))return 'passage';
  if(type==='m2'&&/^world\/kalimdor\/silithus\/passivedoodads\/(?:quirajruins\/quiraj(?:lwall0[1-3]|twall0[1-3]|twallroof0[12]|wall0[13])|ruins\/silithusruinswall0[1-6])\.m2$/i.test(name))return 'building';
  // Northshire's defensive walls live under collidable doodads, not buildings.
  if(type==='wmo'&&/^world\/wmo\/azeroth\/collidable doodads\/elwynn\/abbeygate(?:02)?\/abbeygate0[12]\.wmo$/i.test(name))return'building';
  // Sunnyglade's native road bridge has a generated keep directory/name.
  if(type==='wmo'&&name.toLowerCase()==='world/wmo/autogen-names/rivergladeskeep/20355.wmo')return'bridge';
  // Outdoor road connections; their directory labels also include dungeons.
  if(type==='wmo'&&(/^world\/wmo\/azeroth\/buildings\/stranglethorn_bootybay\/bootybay\.wmo$/i.test(name)||name==='world/wmo/autogen-names/unknown/21064.wmo'))return'passage';
  if(type==='wmo'&&(/^world\/wmo\/dungeon\/(az_blackrock\/blackrock|md_algazgate\/algazgate|md_timbermawhold\/md_timbermawhold|kz_gnomeragon\/kz_gnomeragon)\.wmo$/i.test(name)||name==='world/wmo/autogen-names/unknown/21070.wmo'))return'passage';
  // Native Flame Crest / northern Burning Steppes cave placements. Their
  // dungeon directory previously omitted the outdoor entrances and floors.
  if(type==='wmo'&&/^world\/wmo\/dungeon\/(md_caveden\/md_mushroomden|md_ogremound\/md_brogremound)\.wmo$/i.test(name))return'passage';
  // Native outdoor Hyjal approaches reuse this dungeon-labelled cave segment.
  // Keep every interior group and let its floor override the mountain above.
  if(type==='wmo'&&/^world\/wmo\/(dungeon\/md_cavetunnels\/md_cavetunnel01|dungeon\/md_caveden\/md_volcanicden|kalimdor\/hyjal\/tunnel\/hyjal_tunnel|autogen-names\/blackmawhold\/21177)\.wmo$/i.test(name))return'passage';
  if(type==='wmo'&&/^world\/wmo\/khazmodan\/buildings\/thandolspan_bridge\/thandolspan\.wmo$/i.test(name))return'bridge';
  // Forever uses generated names for replacement architecture. Keep the
  // existing size filter for unknown placed structures; capitals stream groups.
  if(type==='wmo'&&/^world\/wmo\/autogen-names\/unknown\/(20736|20884)\.wmo$/i.test(name))return'city';
  if(type==='wmo'&&/\/autogen-names\/(stormwindcity|orgrimmar|ironforge|dalaran)\//i.test(name))return'city';
  if(type==='wmo'&&/\/autogen-names\/unknown\//i.test(name))return'building';
  // This outdoor road connection is stored under dungeon/, despite being
  // required to leave Coldridge Valley. Keep the exception narrow.
  if(type==='wmo'&&/^world\/wmo\/dungeon\/(md_anvilmarpass\/anvilmarpass|md_dwarven tunnels\/(large|medium|small)tunnel(_snow)?|md_cavetunnels\/md_stoneashen_tunnel)\.wmo$/.test(name.toLowerCase()))return'passage';
  const n=name.toLowerCase(),base=n.split('/').at(-1);
  if(n==='world/wmo/autogen-names/deepwatertavern/21072.wmo')return 'building';
  if(type==='wmo'&&(/mine|tunnel|cave/.test(base)||/\/md_(?:animalden|barrowdens|barrowdensonerm|caveden|ogremound)\//.test(n)))return 'passage';
  if(/statue/.test(base)&&!/lava|bubble|particle|_fx/.test(base))return 'scenery';
  if(/smoke|particle|spell|emitter|\/fx\/|flowerpot|potted|planter/.test(n))return null;
  if(type==='wmo'&&(/\/(ogrimmar|thunderbluff|undercity)\//.test(n)||/\/(stormwind|ironforge)\.wmo$/.test(n)))return'city';
  // Classify the bridge itself, not nearby props or loose construction pieces.
  if(/bridge/.test(base)&&!/brick|parts?\d|gears?|doors?|gates?|lantern|brazier|statue|_fx|_spirits|_graphics|_control|_reflection|_volumelight|_swirl/.test(base))return'bridge';
  // Jotunheim's outdoor cave floor lies below the ADT mountain at its entrance.
  if(type==='wmo'&&n==='world/wmo/dungeon/nd_vrykulmicros/vr_icecrown_micro01.wmo')return'passage';
  if(type==='wmo'&&/cave|mine|\/dungeon\//.test(n))return null;
  if(type==='m2'&&/\/[^/]*(?:fence|railing)[^/]*\//.test(n)&&/post|pole|end|segment|rail|fence/.test(base))return 'scenery';
  if(type==='m2'&&/rock|boulder|fence|streetlamp|signpost|wagon|cart|bench/.test(base)&&!/rocket|rocketch|rocktree|brokenwheel|cartoon/.test(base))return'scenery';
  if(type==='wmo'&&/\/(?:buildings|cities)\//.test(n)&&!/railing|lantern|signpost|bench|crate|barrel|ship|boat/.test(base))return'building';
  if(/tree|bush|shrub|plant|flower|grass|fern|cactus|mushroom|kelp|vine|root|reed|palm|coral/.test(base))return'vegetation';
  if(/bridge|dock|pier|railing|fence|streetlamp|lantern|signpost|bench|crate|barrel|cart|ship|boat|transport|rubble/.test(base))return null;
  if(type==='wmo'&&/\.wmo$/.test(n))return'building';
  return /building|house|tower|hut|tent|barn|windmill|lighthouse|barracks|stable|temple|shrine|cottage|castle|chapel|church|townhall|bunker|pagoda|farm|inn\d?\./.test(base)?'building':null;
}

