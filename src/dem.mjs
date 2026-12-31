// ESRI ASCII grids in a projected coordinate system with metre units.
// Local world origin is the centre of the raster; +x is east and +z is north.
const fields=new Set(['ncols','nrows','xllcorner','yllcorner','xllcenter','yllcenter','cellsize','nodata_value']);
export function parseAsciiDem(text,{maxCells=4_000_000}={}){
  const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  const header={};let line=0;
  while(line<lines.length){
    const parts=lines[line].trim().split(/\s+/);
    const key=parts[0]?.toLowerCase();
    if(!fields.has(key))break;
    if(parts.length!==2||key in header||!Number.isFinite(Number(parts[1])))throw Error('Invalid DEM header: '+key);
    header[key]=Number(parts[1]);line++;
  }
  const {ncols:cols,nrows:rows,cellsize:cell}=header;
  const xKey='xllcorner' in header?'xllcorner':'xllcenter';
  const yKey='yllcorner' in header?'yllcorner':'yllcenter';
  if(!Number.isSafeInteger(cols)||!Number.isSafeInteger(rows)||cols<2||rows<2||cols*rows>maxCells||!(cell>0)||
    !(xKey in header)||!(yKey in header)||('xllcorner' in header&&'xllcenter' in header)||
    ('yllcorner' in header&&'yllcenter' in header))throw Error('Invalid DEM dimensions, origin or cell size');
  const tokens=lines.slice(line).join(' ').trim().split(/\s+/);
  if(tokens.length!==cols*rows)throw Error('DEM sample count does not match dimensions');
  const values=new Float32Array(tokens.length);let valid=0;
  for(let i=0;i<tokens.length;i++){
    const v=Number(tokens[i]);
    if(!Number.isFinite(v)||!Number.isFinite(Math.fround(v)))throw Error('Invalid DEM sample at '+i);
    if(v===header.nodata_value){values[i]=NaN;continue;}
    values[i]=v;valid++;
  }
  if(!valid)throw Error('DEM contains no valid elevations');
  const x0=header[xKey]+(xKey==='xllcorner'?cell/2:0);
  const y0=header[yKey]+(yKey==='yllcorner'?cell/2:0);
  return {cols,rows,cell,originX:x0+(cols-1)*cell/2,originY:y0+(rows-1)*cell/2,values};
}
export function sampleDem(dem,x,z,fallback){
  if(!dem)return fallback(x,z);
  const {cols,rows,cell,values}=dem;
  const col=x/cell+(cols-1)/2,row=(rows-1)/2-z/cell;
  const cx=Math.max(0,Math.min(cols-1,col)),cy=Math.max(0,Math.min(rows-1,row));
  const ix=Math.floor(cx),iy=Math.floor(cy),fx=cx-ix,fy=cy-iy;
  let sum=0,weight=0;
  for(let j=0;j<2;j++)for(let i=0;i<2;i++){
    const v=values[Math.min(rows-1,iy+j)*cols+Math.min(cols-1,ix+i)];
    const w=(i?fx:1-fx)*(j?fy:1-fy);
    if(Number.isFinite(v)&&w>0){sum+=v*w;weight+=w;}
  }
  if(!weight)return fallback(x,z);
  const outside=Math.hypot((col-cx)*cell,(row-cy)*cell);
  if(outside>=192)return fallback(x,z);
  const t=outside/192,blend=t*t*(3-2*t);
  const height=sum/weight;
  return blend===0?height:height*(1-blend)+fallback(x,z)*blend;
}

