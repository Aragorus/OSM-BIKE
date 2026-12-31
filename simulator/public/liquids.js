import {isFelWater,liquidSurfaceColors} from './liquid-colors.js?v=0.1.0-alpha.3-outland';
// MH2O offsets are relative to the payload, not the ADT chunk header.
// Cross-checked with wow.export's MIT-licensed ADTLoader and real Classic Era tiles.
import {LIQUID_TYPES} from './liquid-types.js?v=0.1.0-alpha.3-outland';
const CELL=1600/3/128;
export function parseMH2O(buffer,base,size,chunks,liquidTypes){
  const v=new DataView(buffer,base,size),layers=[],offsets=new Set([size]);
  const range=(offset,length)=>{if(!Number.isInteger(offset)||offset<3072||length<0||offset+length>size)throw Error('Truncated MH2O liquid data');};
  if(size<3072)throw Error('Truncated MH2O headers');
  const terrain=new Map(chunks.map(c=>[c.indexY*16+c.indexX,c]));
  for(let i=0;i<256;i++){
    const at=i*12,instances=v.getUint32(at,true),count=v.getUint32(at+4,true),attributes=v.getUint32(at+8,true);
    if(count>16)throw Error('Too many MH2O layers');
    if(attributes){range(attributes,16);offsets.add(attributes);}
    if(!count)continue;range(instances,count*24);offsets.add(instances);
    const chunk=terrain.get(i);if(!chunk)throw Error('MH2O refers to missing terrain chunk');
    for(let j=0;j<count;j++){
      const p=instances+j*24,type=v.getUint16(p,true),format=v.getUint16(p+2,true),min=v.getFloat32(p+4,true),max=v.getFloat32(p+8,true);
      const x=v.getUint8(p+12),y=v.getUint8(p+13),width=v.getUint8(p+14),height=v.getUint8(p+15),maskOffset=v.getUint32(p+16,true),vertexOffset=v.getUint32(p+20,true);
      if(![min,max].every(Number.isFinite)||!width||!height||x+width>8||y+height>8)throw Error('Invalid MH2O liquid bounds');
      if(maskOffset){range(maskOffset,Math.ceil(width*height/8));offsets.add(maskOffset);}
      if(vertexOffset){range(vertexOffset,1);offsets.add(vertexOffset);}
      layers.push({chunkIndex:i,areaId:chunk.areaId||0,east:chunk.east,north:chunk.north,type,...liquidTypes?.[type]?{typeInfo:liquidTypes[type]}:{},format,min,max,x,y,width,height,maskOffset,vertexOffset});
    }
  }
  const boundaries=[...offsets].sort((a,b)=>a-b);
  for(const layer of layers){
    const {width,height,maskOffset,vertexOffset,format}=layer,count=(width+1)*(height+1);
    layer.mask=maskOffset?new Uint8Array(buffer.slice(base+maskOffset,base+maskOffset+Math.ceil(width*height/8))):null;
    layer.heights=new Float32Array(count).fill(layer.min);layer.depth=new Uint8Array(count).fill(255);layer.uv=null;
    if(!vertexOffset)continue;
    const available=boundaries.find(o=>o>vertexOffset)-vertexOffset;
    const sizes=[5,8,1,9];let bytesPerVertex;
    if(format<4){bytesPerVertex=sizes[format];if(available<count*bytesPerVertex)throw Error('Truncated MH2O vertices');}
    else bytesPerVertex=[1,5,8,9].find(n=>available>=count*n&&available-count*n<=3);
    if(!bytesPerVertex)throw Error(`Unsupported MH2O vertex layout (${available} bytes / ${count} vertices)`);
    layer.vertexFormat=sizes.indexOf(bytesPerVertex);let p=vertexOffset;
    if(bytesPerVertex!==1){for(let i=0;i<count;i++){const h=v.getFloat32(p,true);p+=4;if(!Number.isFinite(h))throw Error('Non-finite MH2O height');layer.heights[i]=h;}}
    if(bytesPerVertex===8||bytesPerVertex===9){layer.uv=new Uint16Array(count*2);for(let i=0;i<count*2;i++){layer.uv[i]=v.getUint16(p,true);p+=2;}}
    if(bytesPerVertex===1||bytesPerVertex===5||bytesPerVertex===9){layer.depth.set(new Uint8Array(buffer,base+p,count));}
  }
  return layers;
}
export function liquidCellExists(layer,x,y){return x>=0&&y>=0&&x<layer.width&&y<layer.height&&(!layer.mask||Boolean(layer.mask[(y*layer.width+x)>>3]&(1<<((y*layer.width+x)&7))));}
function containsClipped(tris,x,y){
  if(!tris)return true;
  const edge=(a,b,c,d)=>(c-a)*(y-b)-(d-b)*(x-a);
  for(let i=0;i<tris.length;i+=6){
    const [a,b,c,d,e,f]=tris.subarray(i,i+6);
    const p=edge(a,b,c,d),q=edge(c,d,e,f),r=edge(e,f,a,b);
    if(p<=1e-7&&q<=1e-7&&r<=1e-7||p>=-1e-7&&q>=-1e-7&&r>=-1e-7)return true;
  }
  return false;
}
export function liquidAt(layers,x,z){
  let highest=null;
  for(const layer of layers||[]){const cell=layer.cellSize??CELL,u=(layer.east-x)/cell-layer.x,v=(layer.north-z)/cell-layer.y,col=Math.floor(u),row=Math.floor(v);
    if(!liquidCellExists(layer,col,row))continue;
    const fx=u-col,fy=v-row;
    if(!containsClipped(layer.clipCells?.[row*layer.width+col],fx,fy))continue;
    const k=row*(layer.width+1)+col,h=layer.heights,a=h[k],b=h[k+1],c=h[k+layer.width+1],d=h[k+layer.width+2];
    const height=fx+fy<=1?a+(b-a)*fx+(c-a)*fy:d+(c-d)*(1-fx)+(b-d)*(1-fy);
    if(highest===null||height>highest.height)highest={height,type:layer.type};
  }return highest;
}
export function liquidKind(type){return LIQUID_TYPES[type]?.kind||'river';}
// Freshwater shares a native liquid type. Named areas come from the pinned
// audio-manifest AreaTable; elsewhere a level surface is a lake, a slope a river.
const RIVER_AREAS=new Set([23,265,377,433,454,456,636,814,815,878,879,1764,2521,2559,2619,2620]);
const LAKE_AREAS=new Set([18,37,68,74,86,89,92,162,170,211,212,223,259,266,386,394,421,422,424,441,463,464,478,556,656,810,919,1102,1107,1112,1234,1338,1339,1883,2197,2251,2297,2299,2621,2624]);
export function liquidMotion(layer){
  const kind=layer.typeInfo?.kind??liquidKind(layer.type),count=(layer.width+1)*(layer.height+1),flows=new Float32Array(count*2);
  if(isFelWater(layer.type))return {kind:'lake',flows};
  if(kind!=='river')return {kind,flows};
  const surface=LIQUID_TYPES[layer.type]?.surface,cell=layer.cellSize??CELL;
  if(surface==='lake')return {kind:'lake',flows};
  let dx=0,dz=0,sloped=false,n=0,sx=0,sz=0,sxx=0,szz=0,sxz=0;
  for(let y=0;y<layer.height;y++)for(let x=0;x<layer.width;x++)if(liquidCellExists(layer,x,y)){
    const a=y*(layer.width+1)+x,b=a+1,c=a+layer.width+1,d=c+1,h=layer.heights;
    // Columns/rows run opposite to world x/z, so these are downhill vectors.
    const gx=(h[b]+h[d]-h[a]-h[c])/(2*cell),gz=(h[c]+h[d]-h[a]-h[b])/(2*cell);
    sloped ||= Math.hypot(gx,gz)>.002;dx+=gx;dz+=gz;
    for(const i of [a,b,c,d]){flows[i*2]+=gx;flows[i*2+1]+=gz;}
    n++;sx+=x;sz+=y;sxx+=x*x;szz+=y*y;sxz+=x*y;
  }
  if(!layer.live&&surface!=='river'&&(LAKE_AREAS.has(layer.areaId)||(!RIVER_AREAS.has(layer.areaId)&&!sloped)))return {kind:'lake',flows:new Float32Array(count*2)};
  if(Math.hypot(dx,dz)<.002&&layer.flowHint){[dx,dz]=layer.flowHint;}
  if(Math.hypot(dx,dz)<.002){
    // Flat river reaches have no authored current. Follow the wet channel's
    // long axis with a stable sign; this is visual flow, not a hydrology model.
    const xx=sxx-sx*sx/(n||1),zz=szz-sz*sz/(n||1),xz=sxz-sx*sz/(n||1);
    const angle=Math.abs(xx-zz)+Math.abs(xz)<1e-6?-Math.PI/2:.5*Math.atan2(2*xz,xx-zz);
    dx=Math.cos(angle);dz=Math.sin(angle);if(dz>1e-6||Math.abs(dz)<1e-6&&dx<0){dx=-dx;dz=-dz;}
  }
  const length=Math.hypot(dx,dz);dx/=length;dz/=length;
  for(let i=0;i<count;i++){const length=Math.hypot(flows[i*2],flows[i*2+1]);if(length>.002){flows[i*2]/=length;flows[i*2+1]/=length;}else{flows[i*2]=dx;flows[i*2+1]=dz;}}
  // OSM centerline tangents take precedence over a bank-induced crossfall.
  if(layer.flowDirections)for(let i=0;i<count;i++){
    const x=layer.flowDirections[2*i],z=layer.flowDirections[2*i+1],l=Math.hypot(x,z);
    if(l>.001){flows[2*i]=x/l;flows[2*i+1]=z/l;}
  }
  return {kind:'river',flows};
}
export function buildLiquidBuffers(layers,origin,groundHeight){
  const groups=new Map();
  for(const layer of layers){const {kind,flows}=liquidMotion(layer),colors=liquidSurfaceColors(layer.type),authoredTint=Number(isFelWater(layer.type));let group=groups.get(kind);if(!group)groups.set(kind,group={kind,positions:[],depths:[],thickness:[],flows:[],grades:[],shoreDepths:[],shoreGradients:[],nearColors:[],farColors:[],authoredTints:[],indices:[]});
    const start=group.positions.length/3;
    const cell=layer.cellSize??CELL,stride=layer.width+1,count=stride*(layer.height+1),raw=new Float32Array(count),known=new Uint8Array(count);
    for(let y=0;y<=layer.height;y++)for(let x=0;x<=layer.width;x++){
      const index=y*(layer.width+1)+x,wx=layer.east-(layer.x+x)*cell,wz=layer.north-(layer.y+y)*cell,h=layer.heights[index],floor=groundHeight(wx,wz);
      known[index]=Number.isFinite(floor)?1:0;raw[index]=known[index]?h-floor:20;group.shoreDepths.push(raw[index]);
      group.nearColors.push(...(colors?.near||[0,0,0]));group.farColors.push(...(colors?.far||[0,0,0]));group.authoredTints.push(authoredTint);group.positions.push(wx-origin.x,h,wz-origin.z);group.depths.push(layer.depth[index]/255);group.thickness.push(known[index]?Math.max(0,raw[index]):20);group.flows.push(flows[index*2],flows[index*2+1]);group.grades.push(layer.flowGrades?.[index]??0);
    }
    for(let y=0;y<=layer.height;y++)for(let x=0;x<=layer.width;x++){
      const i=y*stride+x;if(!known[i]){group.shoreGradients.push(0,0);continue;}
      const left=x>0&&known[i-1]?i-1:i,right=x<layer.width&&known[i+1]?i+1:i,top=y>0&&known[i-stride]?i-stride:i,bottom=y<layer.height&&known[i+stride]?i+stride:i;
      group.shoreGradients.push(left===right?0:(raw[left]-raw[right])/((right-left)*cell),top===bottom?0:(raw[top]-raw[bottom])/((bottom-top)/stride*cell));
    }
    for(let y=0;y<layer.height;y++)for(let x=0;x<layer.width;x++)if(liquidCellExists(layer,x,y)){
      const a=start+y*stride+x,b=a+1,c=a+stride,d=c+1;
      const tris=layer.clipCells?.[y*layer.width+x];
      if(!tris){group.indices.push(a,c,b,b,c,d);continue;}
      // Interpolate every shader attribute on precisely the same ground/water
      // triangles as liquidAt. No water can bridge over a terrain ridge.
      const vertices=new Map();
      for(let k=0;k<tris.length;k+=2){
        const u=tris[k],v=tris[k+1],key=Math.round(u*1e7)+'/'+Math.round(v*1e7);
        let id=vertices.get(key);
        if(id===undefined){
          id=group.positions.length/3;vertices.set(key,id);
          const corners=u+v<=1?[a,b,c]:[d,c,b],weights=u+v<=1?[1-u-v,u,v]:[u+v-1,1-u,1-v];
          for(const [name,size] of [['positions',3],['depths',1],['thickness',1],['flows',2],['grades',1],['shoreDepths',1],['shoreGradients',2],['nearColors',3],['farColors',3],['authoredTints',1]]){
            const values=group[name];
            for(let i=0;i<size;i++)values.push(corners.reduce((sum,c,j)=>sum+weights[j]*values[c*size+i],0));
          }
        }
        group.indices.push(id);
      }
    }
  }
  return [...groups.values()].filter(g=>g.indices.length).map(g=>({kind:g.kind,positions:new Float32Array(g.positions),depths:new Float32Array(g.depths),thickness:new Float32Array(g.thickness),flows:new Float32Array(g.flows),grades:new Float32Array(g.grades),shoreDepths:new Float32Array(g.shoreDepths),shoreGradients:new Float32Array(g.shoreGradients),nearColors:new Float32Array(g.nearColors),farColors:new Float32Array(g.farColors),authoredTints:new Float32Array(g.authoredTints),indices:new Uint32Array(g.indices)}));
}
