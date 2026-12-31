import {speciesForm,coniferForm,broadleafForm} from './tree-species.js';
import {vegetationClimate} from './vegetation-zone.js';
import {treeHeight} from './dolomites-vegetation.js';

// Visual presets in metres above sea level. The bands approximate exposure
// and growing season, not local surveys. Fallback for prepared Alpine tiles.
const profiles={
  mediterranean:{limit:2080,size:1.04,low:[9,6],high:12},
  dry:{limit:2760,size:.89,low:[10,9],high:12},
  tropical:{limit:3570,size:1.64,low:[11,1],high:9},
  temperate:{limit:2200,size:1.29,low:[1,14],high:0},
  boreal:{limit:1050,size:1.10,low:[0,14],high:0}
};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
function ramp(a,b,v){
  const f=clamp((v-a)/(b-a));
  return f*f*(3-2*f);
}
export function treeClimate({latitude:lat,longitude:lon},island=false){
  let zone=vegetationClimate(lat,lon,island);
  // Coastal summer-dry regions outside the Mediterranean basin.
  if((lat>=32&&lat<42&&lon>=-125&&lon<-117)||
     (lat<=-30&&lat>-39&&lon>=-74&&lon<-70)||
     (lat<=-31&&lat>-36&&lon>=114&&lon<119))zone='mediterranean';
  const p=profiles[zone];
  const limit=zone==='boreal'?clamp(p.limit-(Math.abs(lat)-57)*82,-420,p.limit):
    zone==='temperate'&&Number.isFinite(lat)?p.limit+clamp((46-Math.abs(lat))*105,-1100,820):p.limit;
  return {...p,zone,limit};
}
function noise(x,z,seed){
  let n=Math.imul(Math.round(10*x),73856093)^Math.imul(Math.round(10*z),19349663)^seed;
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/4294967296;
}

// Mature patches are estimates where no age or height was supplied. Keep
// neighbouring trees correlated, and suppress the boost at the treeline.
function maturity(x,z,y,profile,meta){
  const patch=.5+.3*Math.cos(.009*x-.005*z)+.2*Math.sin(.014*z+.004*x);
  const old=meta?.oldGrowth?1:ramp(.46,.93,patch);
  return 1+old*(profile.zone==='dry'?.25:.84)*(1-ramp(profile.limit*.55,profile.limit,y));
}

// Keep mapped individuals, tagged stands, crops and deliberately placed
// plants. Resolve only generic planting sites once, independent of LOD.
export function treeForm(profile,x,z,y,h,kind,inferred,exposed,meta,woodland=false){
  if(meta&&!meta.canopyHeight||inferred===false||!(kind===0||kind===1||kind===6)){
    const tagged=speciesForm(meta?.species);
    let shape=tagged??(kind===4&&meta?.tropical?16:kind);
    // Explicit leaf type is a constraint, not a climate preference. Mixed
    // stands use a stable mix in both the base and supplemental planting passes.
    if(tagged===undefined&&meta?.leafType&&(coniferForm(kind)||broadleafForm(kind)||kind===4)){
      const leaf=meta.leafType==='mixed'?(noise(x,z,482)<.5?'needleleaved':'broadleaved'):meta.leafType;
      if(leaf==='needleleaved'&&(!coniferForm(shape)||shape===13))shape=profile.zone==='mediterranean'?12:0;
      if(leaf==='broadleaved'&&!broadleafForm(shape))shape=1;
      if(leaf==='palm')shape=4;
    }
    const grow=woodland&&!meta?.mapped&&inferred&&[0,1,6].includes(kind);
    return {kind:shape,h:grow?treeHeight(h*maturity(x,z,y,profile,meta)):meta?.mapped||kind===2||kind===5||kind===8?h:treeHeight(h),spread:1};
  }
  const stand=.54*Math.sin(x*.021+z*.008)+.46*Math.cos(z*.034-x*.013);
  const level=y+stand*125+(exposed?190:0);
  const edge=level-profile.limit;
  const wind=ramp(-540,140,edge);
  const age=noise(x,z,312);
  if(!meta?.canopyHeight&&noise(x,z,337)<ramp(-190,190,edge))return null;
  if(!meta?.canopyHeight&&noise(x,z,172)<wind*wind+(exposed?.24:0)){
    return {kind:13,h:(2.2+age*3.1)*(1-.55*wind),spread:1.1+.25*wind};
  }
  const fraction=level/Math.max(500,profile.limit);
  const mountain=ramp(.29,.75,fraction);
  const form=noise(x,z,852)<mountain?profile.high:
    profile.low[Number(noise(x,z,451)<.33+.30*stand)];
  const size=(woodland&&!exposed?maturity(x,z,y,profile):1)*profile.size*(1-.18*mountain)*(1-.32*wind)*(exposed?.84:1);
  return {kind:form,h:meta?.canopyHeight?h:treeHeight(h*size*(.83+.41*age)),
    spread:(.82+.31*age+.17*wind)*(exposed?1.12:1)};
}

// The existing 66x66 Sentinel tile has a one-cell border and vegetation
// confidence in alpha. Ignore water, deep shadows, rock and missing pixels
// before interpolation. Retain the species palette under mixed cover.
export function canopyTint(colour,rgb,u,v){
  if(!rgb)return colour;
  const x=clamp(u)*64+.5,z=clamp(v)*64+.5,i=Math.floor(x),j=Math.floor(z);
  let r=0,g=0,b=0,sum=0;
  for(let m=j;m<=j+1;m++)for(let n=i;n<=i+1;n++){
    const k=4*(m*66+n),a=rgb[k+3],red=rgb[k],green=rgb[k+1],blue=rgb[k+2];
    if(a<=1||blue>=green||red>green+12||green<22||green>222)continue;
    const w=(1-Math.abs(x-n))*(1-Math.abs(z-m))*(a-1)/254;
    r+=w*red;g+=w*green;b+=w*blue;sum+=w;
  }
  if(sum<.025)return colour;
  const lum=.3*r+.6*g+.1*b;
  const tone=clamp(.78+lum/(420*sum),.84,1.14);
  const blend=.73*ramp(0,.72,sum);
  const tint=c=>1+blend*(tone*clamp(c/lum,.62,1.36)-1);
  colour.r*=tint(r);colour.g*=tint(g);colour.b*=tint(b);
  return colour;
}
