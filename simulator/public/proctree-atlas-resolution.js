export const PROC_FAR_ATLAS_SIZE=128;
// Real, smaller GPU allocation for outer tile impostors, not just a mip bias.
// Box-average the premultiplied sprite pixels so alpha coverage is retained.
export function downsampleProcAtlas(asset,size=PROC_FAR_ATLAS_SIZE){
  const n=asset.size??128,depth=15;
  const src=new Uint8Array(asset.rgba);
  if(![128,256,512].includes(n)||src.length!==n*n*4*depth||!Number.isInteger(n/size)||size<1)throw Error('invalid generated ProcThreeTree atlas');
  if(n===size)return {...asset,size};
  const ratio=n/size,area=ratio*ratio,rgba=new Uint8Array(size*size*4*depth);
  for(let l=0;l<depth;l++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let r=0,g=0,b=0,a=0;
    for(let dy=0;dy<ratio;dy++)for(let dx=0;dx<ratio;dx++){
      const i=4*(l*n*n+(y*ratio+dy)*n+x*ratio+dx);
      r+=src[i];g+=src[i+1];b+=src[i+2];a+=src[i+3];
    }
    const j=4*(l*size*size+y*size+x);
    rgba[j]=Math.round(r/area);rgba[j+1]=Math.round(g/area);rgba[j+2]=Math.round(b/area);rgba[j+3]=Math.round(a/area);
  }
  return {...asset,size,rgba:rgba.buffer};
}
