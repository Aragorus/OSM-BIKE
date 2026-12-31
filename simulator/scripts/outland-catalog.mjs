import {deflateSync} from 'node:zlib';
import {sections} from '../public/object-formats.js';

export const ZONES = new Map([
  [3483, 'Hellfire Peninsula'], [3521, 'Zangarmarsh'], [3519, 'Terokkar Forest'],
  [3518, 'Nagrand'], [3522, "Blade's Edge Mountains"], [3523, 'Netherstorm'],
  [3520, 'Shadowmoon Valley']
]);

// RFC 4180 fields, including commas, escaped quotes and newlines in quoted names.
export function csvRecords(text) {
  const rows=[]; let row=[], field='', quoted=false;
  text=text.replace(/^\uFEFF/, '');
  for(let i=0;i<text.length;i++) {
    const c=text[i];
    if(c==='"') { if(quoted && text[i+1]==='"'){field+='"';i++;} else quoted=!quoted; }
    else if(!quoted && (c===',' || c==='\n')) {
      row.push(field.replace(/\r$/, '')); field='';
      if(c==='\n'){rows.push(row);row=[];}
    } else field+=c;
  }
  if(quoted)throw Error('Unclosed CSV quote');
  if(field || row.length){row.push(field.replace(/\r$/, ''));rows.push(row);}
  const header=rows.shift();
  if(!header?.includes('ID'))throw Error('Expected a DB2 CSV with an ID column');
  return rows.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(header.map((h,i)=>[h,r[i]??''])));
}

export function wdtTiles(buffer) {
  const s=sections(buffer), v=new DataView(buffer), get=t=>s.find(c=>c.tag===t);
  if(!get('MVER') || v.getUint32(get('MVER').at,true)!==18 ||
    get('MAIN')?.size!==4096*8 || get('MAID')?.size!==4096*32 || (get('MPHD')?.size??0)<4)
    throw Error('Expected a modern v18 WDT with MAIN, MAID and MPHD');
  const terrainFlags=v.getUint32(get('MPHD').at,true), tiles=[];
  for(let y=0;y<64;y++)for(let x=0;x<64;x++) {
    const index=y*64+x, p=get('MAID').at+index*32;
    if(!(v.getUint32(get('MAIN').at+index*8,true)&1))continue;
    const id=offset=>v.getUint32(p+offset,true);
    if(!id(0))throw Error(`Missing WDT root at ${x}/${y}`);
    tiles.push({mapId:530,x,y,fileDataID:id(0),objectId:id(4),textureId:id(12),minimapId:id(28),terrainFlags});
  }
  if(!tiles.length)throw Error('WDT contains no terrain');
  return tiles;
}

export function zoneForArea(id, areas) {
  const seen=new Set();
  while(id && !seen.has(id)) {
    // Shattrath is a top-level city area geographically inside Terokkar Forest.
    if(id===3703)return ZONES.get(3519);
    if(ZONES.has(id))return ZONES.get(id);
    seen.add(id);id=Number(areas.get(id)?.ParentAreaID);
  }
  return null;
}

export function mainlandZone(chunks, areas) {
  const counts=new Map();
  for(const c of chunks){const zone=zoneForArea(c.areaId,areas);if(zone)counts.set(zone,(counts.get(zone)??0)+1);}
  return [...counts].sort((a,b)=>b[1]-a[1])[0]?.[0]??null;
}

export function diffuseIds(buffer, names) {
  const s=sections(buffer), v=new DataView(buffer), mdid=s.find(c=>c.tag==='MDID');
  if(mdid){if(mdid.size%4)throw Error('Invalid MDID');return Array.from({length:mdid.size/4},(_,i)=>v.getUint32(mdid.at+i*4,true));}
  const mtex=s.find(c=>c.tag==='MTEX');
  if(!mtex)throw Error('Texture ADT has neither MDID nor MTEX');
  const paths=new TextDecoder().decode(new Uint8Array(buffer,mtex.at,mtex.size)).split('\0').filter(Boolean);
  return paths.map(path=>{const key=path.toLowerCase().replaceAll('\\','/'),id=names.get(key);if(!id)throw Error('Listfile has no texture ID for '+key);return id;});
}

function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
export function pngRGBA(width,height,pixels){
  if(pixels.length!==width*height*4)throw Error('PNG pixel count mismatch');
  const chunk=(type,data)=>{const tag=Buffer.from(type),out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);tag.copy(out,4);data.copy(out,8);out.writeUInt32BE(crc32(Buffer.concat([tag,data])),out.length-4);return out;};
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
  const scan=Buffer.alloc((width*4+1)*height);
  for(let y=0;y<height;y++)Buffer.from(pixels.buffer,pixels.byteOffset+y*width*4,width*4).copy(scan,y*(width*4+1)+1);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(scan)),chunk('IEND',Buffer.alloc(0))]);
}
