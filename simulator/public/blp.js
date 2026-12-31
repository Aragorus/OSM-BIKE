// BLP2 diffuse image decoder. Supports Classic paletted, BC1/2/3 and BGRA images.
// The returned RGBA pixels are kept in memory and uploaded to the GPU.
export function decodeBLP(buffer,mipmap=0){
  const v=new DataView(buffer),bytes=new Uint8Array(buffer);
  if(v.byteLength<148||v.getUint32(0,true)!==0x32504c42||v.getUint32(4,true)!==1)throw Error('Expected a BLP2 image');
  const encoding=v.getUint8(8),alphaDepth=v.getUint8(9),alphaEncoding=v.getUint8(10);
  const fullWidth=v.getUint32(12,true),fullHeight=v.getUint32(16,true);
  if(!fullWidth||!fullHeight||fullWidth>4096||fullHeight>4096)throw Error('Invalid BLP dimensions');
  if(!Number.isInteger(mipmap)||mipmap<0||mipmap>15)throw Error('Invalid BLP mip level');
  const width=Math.max(1,fullWidth>>mipmap),height=Math.max(1,fullHeight>>mipmap);
  const offset=v.getUint32(20+mipmap*4,true),size=v.getUint32(84+mipmap*4,true);
  if(!offset||!size||offset+size>buffer.byteLength)throw Error('Truncated BLP mipmap');
  const data=new Uint8Array(width*height*4),raw=bytes.subarray(offset,offset+size),count=width*height;
  if(encoding===1){
    const alphaBytes=Math.ceil(count*alphaDepth/8);
    if(buffer.byteLength<1172||raw.length<count+alphaBytes||![0,1,4,8].includes(alphaDepth))throw Error('Invalid paletted BLP');
    for(let i=0;i<count;i++){
      const p=148+raw[i]*4,d=i*4;data[d]=bytes[p+2];data[d+1]=bytes[p+1];data[d+2]=bytes[p];
      data[d+3]=alphaDepth===0?255:alphaDepth===8?raw[count+i]:alphaDepth===4?((raw[count+(i>>1)]>>((i&1)*4))&15)*17:((raw[count+(i>>3)]>>(i&7))&1)*255;
    }
  }else if(encoding===3){
    if(raw.length<count*4)throw Error('Truncated BGRA BLP');
    for(let i=0;i<count;i++){const p=i*4;data[p]=raw[p+2];data[p+1]=raw[p+1];data[p+2]=raw[p];data[p+3]=alphaDepth?raw[p+3]:255;}
  }else if(encoding===2){
    const mode=alphaDepth>1?(alphaEncoding===7?5:3):1,blockSize=mode===1?8:16;
    if(raw.length<Math.ceil(width/4)*Math.ceil(height/4)*blockSize)throw Error('Truncated BC-compressed BLP');
    let p=0;
    for(let y=0;y<height;y+=4)for(let x=0;x<width;x+=4,p+=blockSize){
      const colorStart=p+(mode===1?0:8),a=raw[colorStart]|raw[colorStart+1]<<8,b=raw[colorStart+2]|raw[colorStart+3]<<8;
      const colors=[rgb565(a),rgb565(b)];
      if(mode===1&&a<=b){colors.push(colors[0].map((c,i)=>i===3?255:Math.floor((c+colors[1][i])/2)),[0,0,0,0]);}
      else{colors.push(colors[0].map((c,i)=>i===3?255:Math.floor((2*c+colors[1][i])/3)),colors[0].map((c,i)=>i===3?255:Math.floor((c+2*colors[1][i])/3)));}
      let alphaValues,alphaIndices=0;
      if(mode===5){const a0=raw[p],a1=raw[p+1];alphaValues=[a0,a1];if(a0>a1){for(let i=1;i<=6;i++)alphaValues.push(Math.floor(((7-i)*a0+i*a1)/7));}else{for(let i=1;i<=4;i++)alphaValues.push(Math.floor(((5-i)*a0+i*a1)/5));alphaValues.push(0,255);}for(let i=0;i<6;i++)alphaIndices+=raw[p+2+i]*2**(8*i);}
      for(let i=0;i<16;i++){
        const sx=x+(i&3),sy=y+(i>>2);if(sx>=width||sy>=height)continue;
        const color=colors[(raw[colorStart+4+(i>>2)]>>((i&3)*2))&3],d=(sy*width+sx)*4;
        data[d]=color[0];data[d+1]=color[1];data[d+2]=color[2];
        data[d+3]=mode===3?((raw[p+(i>>1)]>>((i&1)*4))&15)*17:mode===5?alphaValues[Math.floor(alphaIndices/2**(i*3))&7]:color[3];
      }
    }
  }else throw Error(`Unsupported BLP encoding ${encoding}`);
  return{width,height,data};
}
function rgb565(value){const r=(value>>11)&31,g=(value>>5)&63,b=value&31;return[(r<<3)|(r>>2),(g<<2)|(g>>4),(b<<3)|(b>>2),255];}
