import {woodyMetadata} from '../public/proctree-species-metadata.js';

// A mesh leaf card is a canopy patch, not a metre-long individual leaf.
// Keep conifer sprays, palms, compound leaves, native branch cards and organs.
const broadleafShapes=new Set(['oak','oval','maple','lance','round','apple','citrus','bloom','flame','redbud','magnolia','floss','brush','silk','tulip','wattle','rhododendron','seagrape','raceme','star','firebush']);
export function usesLeafClusters(name,p){
  return woodyMetadata[name]?.kind==='tree'&&broadleafShapes.has(p.shape)&&!p.planes&&!p.asset&&!p.epiphytes&&!p.stemCount&&!(p.branchCards==='single'||p.branchCards==='crossed');
}

// ProcTree uses four independent UV quadrants. Only change quadrants used
// exclusively by ordinary leaf blades (kind 0), never shoots or organs.
export function ordinaryLeafTiles(tree){
  const g=tree.children[1]?.geometry,frames=g?.leafFrames,count=tree.stats.leaves;
  if(!g||!frames||!count||frames.length!==11*count||g.userData.pairedLeaflets||g.userData.coniferShoots||g.userData.branchCards||g.userData.rosettes)return [];
  const uv=g.attributes.uv,stride=g.userData.bladeStride??uv.count/count;
  if(!Number.isInteger(stride)||stride<4||stride*count!==uv.count)return [];
  const kinds=new Uint8Array(4);
  for(let i=0;i<count;i++){
    const start=i*stride,tx=+(uv.getX(start)>=.5),ty=+(uv.getY(start)>=.5),tile=tx+2*ty;
    for(let j=start+1;j<start+stride;j++)if(+(uv.getX(j)>=.5)!==tx||+(uv.getY(j)>=.5)!==ty)return [];
    kinds[tile]|=frames[i*11+10]===0?1:2;
  }
  return Array.from(kinds.entries()).filter(([,kind])=>kind===1).map(([i])=>i);
}

// Ten irregular, overlapping miniature blades per existing card. Four
// independently painted source tiles retain the species' shape and colour.
// No extra geometry, texture layers, shader work or runtime draw calls.
const layout=[[.26,.20,-.77],[.65,.18,.65],[.46,.35,.17],[.78,.40,1.05],[.20,.49,-1.05],[.56,.54,.42],[.34,.69,-.55],[.76,.75,.73],[.18,.81,-.40],[.53,.84,.12]];
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
function rng(seed){let s=seed|0;return ()=>{s=(Math.imul(s,1664525)+1013904223)|0;return (s>>>0)/4294967296;};}
function opacity(data,n,tile){const d=n/2,ox=(tile%2)*d,oy=(tile>>1)*d;let filled=0;for(let y=0;y<d;y++)for(let x=0;x<d;x++)if(data[4*((oy+y)*n+ox+x)+3]>=97)filled++;return filled/(d*d);}
export function clusterLeafAtlas(tree,base,n){
  if(!usesLeafClusters(tree.recipe.species,tree.recipe))return base;
  const tiles=ordinaryLeafTiles(tree);if(!tiles.length)return base;
  const im=tree.children[1].material.map.image,src=im.data,side=im.width/2,d=n/2;
  if(!Number.isInteger(side)||im.width!==im.height||!src||!Number.isInteger(d))return base;
  for(const tile of tiles){
    const random=rng((tree.recipe.seed??1)*31+tile*1777),ox=(tile%2)*d,oy=(tile>>1)*d;
    const leaves=layout.map(([x,y,a])=>({x:x+(random()-.5)*.11,y:y+(random()-.5)*.11,a:a+(random()-.5)*.65,size:.32+random()*.08,tint:.87+random()*.19,src:tiles[Math.floor(random()*tiles.length)]}));
    const target=opacity(src,im.width,tile),tmp=new Uint8Array(d*d*4);
    // Leave the patch nearly as opaque as before. Increase leaf size only
    // if this particular source silhouette is especially narrow or sparse.
    for(const scale of [1,1.10,1.21]){
      tmp.fill(0);
      for(const l of leaves){
        const cs=Math.cos(l.a),sn=Math.sin(l.a),size=l.size*scale,extent=size*.71,px=(l.src%2)*side,py=(l.src>>1)*side;
        for(let y=Math.max(1,Math.floor((l.y-extent)*d));y<Math.min(d-1,Math.ceil((l.y+extent)*d));y++)for(let x=Math.max(1,Math.floor((l.x-extent)*d));x<Math.min(d-1,Math.ceil((l.x+extent)*d));x++){
          const dx=(x+.5)/d-l.x,dy=(y+.5)/d-l.y,u=(cs*dx+sn*dy)/size+.5,v=(-sn*dx+cs*dy)/size+.5;
          if(u<0||u>=1||v<0||v>=1)continue;
          const su=clamp(u*side-.5,0,side-1),sv=clamp(v*side-.5,0,side-1),ix=Math.floor(su),iy=Math.floor(sv),jx=Math.min(side-1,ix+1),jy=Math.min(side-1,iy+1),fx=su-ix,fy=sv-iy;
          const a0=(1-fx)*(1-fy),a1=fx*(1-fy),a2=(1-fx)*fy,a3=fx*fy;
          const k0=4*((py+iy)*im.width+px+ix),k1=4*((py+iy)*im.width+px+jx),k2=4*((py+jy)*im.width+px+ix),k3=4*((py+jy)*im.width+px+jx);
          const w0=a0*src[k0+3],w1=a1*src[k1+3],w2=a2*src[k2+3],w3=a3*src[k3+3],alpha=w0+w1+w2+w3;
          if(alpha<1)continue;
          const k=4*(y*d+x),old=tmp[k+3]*(1-alpha/255),out=alpha+old;
          for(let c=0;c<3;c++)tmp[k+c]=clamp(Math.round(((w0*src[k0+c]+w1*src[k1+c]+w2*src[k2+c]+w3*src[k3+c])*l.tint+old*tmp[k+c])/out),0,255);
          tmp[k+3]=Math.round(out);
        }
      }
      let filled=0;for(let k=3;k<tmp.length;k+=4)if(tmp[k]>=97)filled++;
      if(filled/(d*d)>=target*.82)break;
    }
    for(let y=0;y<d;y++)base.set(tmp.subarray(y*d*4,(y+1)*d*4),4*((oy+y)*n+ox));
  }
  return base;
}
