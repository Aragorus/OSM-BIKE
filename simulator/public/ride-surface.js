import {LandTexture as L} from './local-ground.js?v=ground-parallax-safe1';
import {TILE_SIZE} from './adt.js?v=river3';
import {isRoadTexture} from './road-textures.js?v=0.1.0-alpha.3-outland';
import {SOUND_SURFACES,textureSoundSurface} from './surface-audio.js?v=0.1.0-alpha.3-outland';
import {controlledSpeed,cyclingForces,TEST_RIDE} from './physics.js?v=0.1.0-alpha.3-outland';
export const ROAD_CRR=.00325,OFFROAD_CRR=.01;
export const OFFROAD_SPEED_FACTOR=.9;
// Percentage increase in Crr relative to tarmac, not a per-frame speed loss.
export const OSM_SURFACE_PENALTIES=Object.freeze({tarmac:0,gravel:.05,chunkyGravel:.15,mud:.30,sand:.50});
export function osmSurfaceResistance(id,kind,roughness=1){
  const p=OSM_SURFACE_PENALTIES;
  let penalty;
  if(id===L.asphalt||kind==='road')penalty=p.tarmac;
  // Explicit material IDs take precedence over general audio categories.
  if(id===L.fineGravel||id===L.gravel)penalty=p.gravel;
  else if(id===L.chunkyGravel||id===L.stonyGravel)penalty=p.chunkyGravel;
  else if(id===L.mud||kind==='mud')penalty=p.mud;
  else if(id===L.sand||kind==='sand')penalty=p.sand;
  else if(kind==='gravel'&&penalty===undefined)penalty=p.gravel;
  return penalty===undefined?ROAD_CRR+(OFFROAD_CRR-ROAD_CRR)*Math.max(0,Math.min(1,roughness)):ROAD_CRR*(1+penalty);
}
// Approximate lateral grip from the classified surface, independent of the
// rolling-resistance power penalty. Crr itself is not a friction measurement.
export function corneringGrip(resistance){
  const penalty=Math.max(0,(Number.isFinite(resistance)?resistance:OFFROAD_CRR)/ROAD_CRR-1);
  const points=[[0,.66],[.05,.48],[.15,.36],[.30,.26],[.50,.20],[1,.18]];
  for(let i=1;i<points.length;i++)if(penalty<=points[i][0]){
    const [a,x]=points[i-1],[b,y]=points[i];return x+(y-x)*(penalty-a)/(b-a);
  }
  return .18;
}
// Texture names are an approximation of the painted surface, not a road graph.
export function textureResistance(name='',nativeType=''){
  return isRoadTexture(name)?ROAD_CRR:OFFROAD_CRR;
}
export const offroadFraction=value=>Math.max(0,Math.min(1,(value-ROAD_CRR)/(OFFROAD_CRR-ROAD_CRR)));
export const surfaceSpeedFactor=fraction=>1-(1-OFFROAD_SPEED_FACTOR)*Math.max(0,Math.min(1,fraction));
export function surfaceControlledSpeed(speed,dt,grade,controls,fraction){
  // Additional resistance targets the same-power road speed times the surface
  // factor. Momentum is preserved; speed is never multiplied away each frame.
  const settings=controls.settings||TEST_RIDE;
  return controlledSpeed(speed,dt,grade,{...controls,settings:{...settings,crr:surfaceResistance(speed,grade,fraction,settings)}});
}
export function surfaceResistance(speed,grade,fraction,settings=TEST_RIDE){
  const scale=surfaceSpeedFactor(fraction),base=cyclingForces(Math.max(0,speed),grade,settings),equivalent=cyclingForces(Math.max(0,speed)/scale,grade,settings),normal=settings.mass*9.80665/Math.hypot(1,grade),sum=f=>f.gravity+f.rolling+f.drag;
  return settings.crr+Math.max(base.rolling*(1-scale),sum(equivalent)/scale-sum(base))/normal;
}
export const trainerSurfaceResistance=(speed,grade,fraction,settings=TEST_RIDE)=>Math.min(.031875,surfaceResistance(speed,grade,fraction,settings));
export function createSurfaceSampler(atlas,data,files,terrain,definitions={}){
  const {alpha,maxEast,maxNorth}=atlas,big=data.big;
  const soundTypes=new Uint8Array(16*16*8);soundTypes.fill(SOUND_SURFACES.indexOf('dirt'));
  const effectIDs=new Uint32Array(16*16*8),grassCoefficients=new Float32Array(16*16*8),coefficients=new Float32Array(16*16*8);coefficients.fill(OFFROAD_CRR);
  // Atlas indices refer to pooled GPU layers, so preserve native chunk identity.
  const roots=new Map();terrain.chunks.forEach((root,i)=>{const chunk=data.chunks[i],cx=Math.round((maxEast-root.east)/(TILE_SIZE/16)),cy=Math.round((maxNorth-root.north)/(TILE_SIZE/16)),at=(cy*16+cx)*8;roots.set(cy*16+cx,root);chunk.layers.forEach((layer,i)=>{effectIDs[at+i]=layer.effectID;const type=definitions.groundEffects?.[layer.effectID];soundTypes[at+i]=SOUND_SURFACES.indexOf(textureSoundSurface(files.get(layer.fileDataID)?.name,definitions.terrainTypes?.[type]));grassCoefficients[at+i]=/grass|grassy|meadow|lush|field/.test(files.get(layer.fileDataID)?.name||'')&&!isRoadTexture(files.get(layer.fileDataID)?.name)?1:0;coefficients[at+i]=textureResistance(files.get(layer.fileDataID)?.name,definitions.terrainTypes?.[type]);});});
  const pixelWeights=(cx,cy,px,py)=>{
    const p=((cy*64+py)*1024+cx*64+px)*4,a=[alpha[p]/255,alpha[p+1]/255,alpha[p+2]/255,alpha[p+3]/255,...Array.from({length:3},(_,i)=>(atlas.alphaExtra?.[p+i]||0)/255)],base=(cy*16+cx)*8;
    let weights;if(big)weights=[Math.max(0,1-a.reduce((s,v)=>s+v,0)),...a];else{weights=[1];for(const v of a){weights=weights.map(w=>w*(1-v));weights.push(v);}}
    const total=weights.reduce((s,w)=>s+w,0);return weights.map(w=>w/total);
  };
  const atPixel=(cx,cy,px,py,values=coefficients)=>pixelWeights(cx,cy,px,py).reduce((sum,w,i)=>sum+w*values[(cy*16+cx)*8+i],0);
  const sample=(x,z,values)=>{const cellX=(maxEast-x)/(TILE_SIZE/16),cellY=(maxNorth-z)/(TILE_SIZE/16);if(cellX<0||cellY<0||cellX>=16||cellY>=16)return null;const cx=Math.floor(cellX),cy=Math.floor(cellY),px=(cellX-cx)*63,py=(cellY-cy)*63,ix=Math.floor(px),iy=Math.floor(py),fx=px-ix,fy=py-iy,a=atPixel(cx,cy,ix,iy,values),b=atPixel(cx,cy,Math.min(63,ix+1),iy,values),c=atPixel(cx,cy,ix,Math.min(63,iy+1),values),d=atPixel(cx,cy,Math.min(63,ix+1),Math.min(63,iy+1),values);return(a*(1-fx)+b*fx)*(1-fy)+(c*(1-fx)+d*fx)*fy;};
  const rolling=(x,z)=>sample(x,z,coefficients);rolling.grassAt=(x,z)=>sample(x,z,grassCoefficients);
  rolling.soundAt=(x,z)=>{
    const cellX=(maxEast-x)/(TILE_SIZE/16),cellY=(maxNorth-z)/(TILE_SIZE/16);if(cellX<0||cellY<0||cellX>=16||cellY>=16)return null;
    const cx=Math.floor(cellX),cy=Math.floor(cellY),px=(cellX-cx)*63,py=(cellY-cy)*63,ix=Math.floor(px),iy=Math.floor(py),fx=px-ix,fy=py-iy,base=(cy*16+cx)*8;
    const a=pixelWeights(cx,cy,ix,iy),b=pixelWeights(cx,cy,Math.min(63,ix+1),iy),c=pixelWeights(cx,cy,ix,Math.min(63,iy+1)),d=pixelWeights(cx,cy,Math.min(63,ix+1),Math.min(63,iy+1)),mix={};
    for(let i=0;i<8;i++){const weight=(a[i]*(1-fx)+b[i]*fx)*(1-fy)+(c[i]*(1-fx)+d[i]*fx)*fy;if(weight>0){const name=SOUND_SURFACES[soundTypes[base+i]];mix[name]=(mix[name]||0)+weight;}}return mix;
  };
  rolling.effectsAt=(x,z)=>{const cellX=(maxEast-x)/(TILE_SIZE/16),cellY=(maxNorth-z)/(TILE_SIZE/16);if(cellX<0||cellY<0||cellX>=16||cellY>=16)return null;const cx=Math.floor(cellX),cy=Math.floor(cellY),base=(cy*16+cx)*8,root=roots.get(cy*16+cx);if(!root)return null;
   const column=Math.min(7,Math.floor((cellX-cx)*8)),row=Math.min(7,Math.floor((cellY-cy)*8)),slot=row*8+column;
   if((root.noEffectDoodad?.[row]||0)&(1<<column))return[];
   if(root.groundEffectLayers&&!effectIDs.subarray(base+4,base+8).some(Boolean)){
    const layer=(root.groundEffectLayers[slot>>2]>>((slot&3)*2))&3,id=effectIDs[base+layer];
    return definitions.groundDetail?.effects[id]?.doodads.length?[{id,weight:1}]:[];
   }
   // Interpolate native layer coverage once for all effect IDs.
   const px=(cellX-cx)*63,py=(cellY-cy)*63,ix=Math.floor(px),iy=Math.floor(py),fx=px-ix,fy=py-iy,a=pixelWeights(cx,cy,ix,iy),b=pixelWeights(cx,cy,Math.min(63,ix+1),iy),c=pixelWeights(cx,cy,ix,Math.min(63,iy+1)),d=pixelWeights(cx,cy,Math.min(63,ix+1),Math.min(63,iy+1));
   const out=[];for(let i=0;i<8;i++){const id=effectIDs[base+i];if(!id||id===0xffffffff||!definitions.groundDetail?.effects[id]?.doodads.length)continue;
    const weight=(a[i]*(1-fx)+b[i]*fx)*(1-fy)+(c[i]*(1-fx)+d[i]*fx)*fy;if(weight>0)out.push({id,weight});
   }return out;};return rolling;
}
