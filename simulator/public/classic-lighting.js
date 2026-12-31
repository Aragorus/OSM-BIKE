// Pinned native light volumes and authored zone boundaries.
import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
export const LIGHTING_TABLES=['Light','LightParams','LightData','LightSkybox','ZoneLight','ZoneLightPoint'];
export const SKY_COLORS=['SkyTopColor','SkyMiddleColor','SkyBand1Color','SkyBand2Color','SkySmogColor','SkyFogColor'];
// The legacy fog-distance band is stored in thirty-sixths of a world unit.
const FOG_DISTANCE_SCALE=36;
const VALUES=['FogEnd','FogScaler','CloudDensity'];
const COLORS=[...SKY_COLORS,'AmbientColor','DirectColor','SunColor','CloudSunColor','CloudLayer1AmbientColor','CloudEmissiveColor','OceanCloseColor','OceanFarColor','RiverCloseColor','RiverFarColor'];
export function parseCSV(text){
  const records=[];let row=[],field='',quoted=false;
  for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(!quoted&&(c===','||c==='\n')){row.push(field.replace(/\r$/,''));field='';if(c==='\n'){records.push(row);row=[];}}else field+=c;}
  if(quoted)throw Error('Truncated Classic table');if(field||row.length){row.push(field.replace(/\r$/,''));records.push(row);}
  const header=records.shift();if(!header?.includes('ID'))throw Error('Invalid Classic table header');
  return records.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(header.map((k,i)=>[k,r[i]!==undefined&&r[i]!==''&&Number.isFinite(Number(r[i]))?Number(r[i]):r[i]||0])));
}
export const rgb=packed=>[(packed>>>16&255)/255,(packed>>>8&255)/255,(packed&255)/255];
export function timeSample(rows,time){
  if(!rows?.length)return null;const t=((time%2880)+2880)%2880;
  let index=rows.length-1;for(let i=0;i<rows.length;i++)if(rows[i].Time<=t)index=i;
  const a=rows[index],b=rows[(index+1)%rows.length],span=(b.Time-a.Time+2880)%2880;
  const f=span?((t-a.Time+2880)%2880)/span:0,result={};
  for(const key of COLORS){const x=rgb(a[key]||0),y=rgb(b[key]||0);result[key]=x.map((v,i)=>v+(y[i]-v)*f);}
  for(const key of VALUES)result[key]=(a[key]||0)+((b[key]||0)-(a[key]||0))*f;
  return result;
}
function insidePolygon(points,north,east){
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const a=points[i],b=points[j];
    if((a.Pos_1>east)!==(b.Pos_1>east)&&north<(b.Pos_0-a.Pos_0)*(east-a.Pos_1)/(b.Pos_1-a.Pos_1)+a.Pos_0)inside=!inside;
  }
  return inside;
}
export class ClassicLighting{
  constructor(lights,params,data,skyboxes,map=1,zoneLights=[],zonePoints=[]){
    this.params=new Map(params.map(p=>[p.ID,p]));this.skyboxes=new Map(skyboxes.map(p=>[p.ID,p]));this.data=new Map();
    this.allLights=lights;
    for(const row of data){let rows=this.data.get(row.LightParamID);if(!rows)this.data.set(row.LightParamID,rows=[]);rows.push(row);}
    for(const rows of this.data.values())rows.sort((a,b)=>a.Time-b.Time);
    const lightsById=new Map(lights.map(light=>[light.ID,light])),pointsByZone=new Map();
    for(const point of zonePoints){const points=pointsByZone.get(point.ZoneLightID)??[];points.push(point);pointsByZone.set(point.ZoneLightID,points);}
    this.zoneLights=zoneLights.flatMap(zone=>{
      const light=lightsById.get(zone.LightID),points=pointsByZone.get(zone.ID);
      if(!light||!this.data.has(light.LightParamsID_0)||!points||points.length<3||zone.PlayerConditionID)return[];
      points.sort((a,b)=>a.PointOrder-b.PointOrder);
      const area=Math.abs(points.reduce((sum,a,i)=>{const b=points[(i+1)%points.length];return sum+a.Pos_0*b.Pos_1-b.Pos_0*a.Pos_1;},0));
      return [{zone,light,points,area}];
    }).sort((a,b)=>a.area-b.area||a.zone.ID-b.zone.ID);
    this.setMap(map);
  }
  setMap(map){this.mapId=map;
    const global=l=>l.GameCoords_0===0&&l.GameCoords_1===0&&l.GameCoords_2===0;
    this.fallback=this.allLights.find(l=>l.ContinentID===map&&global(l))||this.allLights.find(l=>l.ContinentID===0&&global(l));
    this.lights=this.allLights.filter(l=>l.ContinentID===map&&!global(l)).sort((a,b)=>b.GameFalloffEnd-a.GameFalloffEnd);
    this.zones=this.zoneLights.filter(({zone})=>zone.MapID===map);
  }
  static fromTables([lights,params,data,skyboxes,zones,points],map=1){return new ClassicLighting(lights,params,data,skyboxes,map,zones,points);}
  static async load(signal){const tables=await Promise.all(LIGHTING_TABLES.map(async name=>{const r=await fetchAsset('/api/lighting/'+name,signal);if(!r.ok)throw Error(`Classic ${name}: HTTP ${r.status}`);return parseCSV(await r.text());}));return ClassicLighting.fromTables(tables);}
  defaultFogColor(time){
    return timeSample(this.data.get(this.fallback?.LightParamsID_0),time)?.SkyFogColor;
  }
  sample(north,east,elevation,time=1440){
    const zone=this.zones.find(({zone,points})=>elevation>=zone.Zmin&&elevation<=zone.Zmax&&insidePolygon(points,north,east));
    const base=zone?.light??this.fallback;
    let blends=base?[{light:base,weight:1}]:[];
    for(const light of this.lights){
      // An explicit local skybox retains its native falloff over a zone sky.
      if(light===base||zone&&!this.params.get(light.LightParamsID_0)?.LightSkyboxID)continue;
      const distance=Math.hypot(north-light.GameCoords_0,east-light.GameCoords_1,elevation-light.GameCoords_2),end=light.GameFalloffEnd,start=light.GameFalloffStart;
      if(distance>=end||!this.data.has(light.LightParamsID_0))continue;
      const alpha=distance<=start||end<=start?1:(end-distance)/(end-start);
      blends=blends.map(b=>({...b,weight:b.weight*(1-alpha)}));blends.push({light,weight:alpha});
    }
    blends=blends.filter(b=>b.weight>0&&this.data.has(b.light.LightParamsID_0));const total=blends.reduce((s,b)=>s+b.weight,0);if(!total)return null;
    const result={blends:blends.map(b=>({lightID:b.light.ID,paramID:b.light.LightParamsID_0,weight:b.weight/total})),time,zoneName:zone?.zone.Name.trim()??null};
    for(const key of COLORS)result[key]=[0,0,0];for(const key of VALUES)result[key]=0;
    result.fogProfiles=[];
    for(let i=0;i<result.blends.length;i++){
      const {paramID,weight}=result.blends[i];
      const sample=timeSample(this.data.get(paramID),time);
      for(const key of COLORS)for(let i=0;i<3;i++)result[key][i]+=sample[key][i]*weight;
      for(const key of VALUES)result[key]+=sample[key]*weight;
      result.fogProfiles.push({end:sample.FogEnd/FOG_DISTANCE_SCALE,startFactor:sample.FogScaler,weight,elevation:blends[i].light.GameCoords_2});
    }
    const skyboxWeights=new Map();
    for(const {paramID,weight} of result.blends){
      const file=this.skyboxes.get(this.params.get(paramID)?.LightSkyboxID)?.SkyboxFileDataID;
      if(file)skyboxWeights.set(file,(skyboxWeights.get(file)||0)+weight);
    }
    result.skyboxLayers=Array.from(skyboxWeights,([file,weight])=>({file,weight}));
    const dominant=result.blends.reduce((a,b)=>b.weight>a.weight?b:a),param=this.params.get(dominant.paramID);result.params=param;result.skybox=this.skyboxes.get(param?.LightSkyboxID)||null;return result;
  }
}
