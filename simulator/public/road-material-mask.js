import {packRoadMaterial,LandTexture as L} from './local-ground.js?v=ground-parallax-safe1';
// The coverage mask may be antialiased, but categorical texture IDs must
// never interpolate. Rasterize just the centre of each texel in draw order.
export class RoadMaterialMask{
  constructor(side,border,scale){
    this.side=side;this.border=border;this.scale=scale;this.ids=new Uint8Array(side*side);
  }
  clear(){this.ids.fill(0);}
  segment(x,z,u,v,width,id,wear=0){
    const {side,scale,border,ids}=this;
    x=x*scale+border;z=z*scale+border;u=u*scale+border;v=v*scale+border;
    const dx=u-x,dz=v-z,den=dx*dx+dz*dz,r=width*scale*.5,rr=r*r,code=packRoadMaterial(id,wear);
    const loX=Math.max(0,Math.ceil(Math.min(x,u)-r-.5)),hiX=Math.min(side-1,Math.floor(Math.max(x,u)+r-.5));
    const loZ=Math.max(0,Math.ceil(Math.min(z,v)-r-.5)),hiZ=Math.min(side-1,Math.floor(Math.max(z,v)+r-.5));
    for(let j=loZ;j<=hiZ;j++)for(let i=loX;i<=hiX;i++){
      const a=i+.5-x,b=j+.5-z,t=den?Math.max(0,Math.min(1,(a*dx+b*dz)/den)):0;
      if((a-t*dx)**2+(b-t*dz)**2<=rr&&(id===L.asphalt||ids[j*side+i]%40!==L.asphalt+1))ids[j*side+i]=code;
    }
  }
  polygon(rings,id,wear=0){
    const {side,scale,border,ids}=this,code=packRoadMaterial(id,wear);
    let ymin=Infinity,ymax=-Infinity;
    const polys=rings.map(r=>r.map(([x,z])=>{const a=x*scale+border,b=z*scale+border;ymin=Math.min(ymin,b);ymax=Math.max(ymax,b);return [a,b];}));
    for(let j=Math.max(0,Math.ceil(ymin-.5));j<=Math.min(side-1,Math.floor(ymax-.5));j++){
      const y=j+.5,xs=[];
      for(const ring of polys)for(let k=0;k<ring.length;k++){
        const [ax,ay]=ring[k],[bx,by]=ring[(k+1)%ring.length];
        if((ay>y)===(by>y))continue;
        xs.push(ax+(y-ay)*(bx-ax)/(by-ay));
      }
      xs.sort((a,b)=>a-b);
      for(let k=0;k+1<xs.length;k+=2){
        const a=Math.max(0,Math.ceil(xs[k]-.5)),b=Math.min(side-1,Math.floor(xs[k+1]-.5));
        if(b>=a){if(id===L.asphalt)ids.fill(code,j*side+a,j*side+b+1);else for(let i=j*side+a;i<=j*side+b;i++)if(ids[i]%40!==L.asphalt+1)ids[i]=code;}
      }
    }
  }
  // Fill the small antialiased fringe with an actual neighbouring material,
  // never a fabricated ID from the colour of the blended coverage canvas.
  resolve(mask,target=new Uint8Array(this.ids.length)){
    const {ids,side}=this;target.set(ids);
    for(let i=0;i<ids.length;i++){
      if(ids[i]||!mask[4*i+3])continue;
      const x=i%side,y=Math.floor(i/side);
      let value=0,distance=Infinity;
      for(let dz=-2;dz<=2;dz++)for(let dx=-2;dx<=2;dx++){
        const u=x+dx,v=y+dz,d=dx*dx+dz*dz;
        if(d>=distance||u<0||u>=side||v<0||v>=side)continue;
        const candidate=ids[v*side+u];
        if(candidate){value=candidate;distance=d;}
      }
      // Concrete and pedestrian paving both have grey/blue palette codes.
      // A sub-pixel island without a centre sample must not turn black.
      const a=4*i,r=mask[a],g=mask[a+1],b=mask[a+2];
      target[i]=value||packRoadMaterial(b>180||r>120&&g>120&&Math.abs(r-g)<12&&Math.abs(g-b)<12?L.slabs:L.asphalt);
    }
    return target;
  }
}
