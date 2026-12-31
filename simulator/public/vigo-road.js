// Coordinates are simulator X,Z in metres. Chainage is measured along the selected OSM ways.
export const width=3.65;
export function roadIndex(path) {
  const bins=new Map(),cell=x=>Math.floor(x/32);
  for(let i=1;i<path.length;i++){
    const [x,z,h,s]=path[i-1],[u,v,y,end,type]=path[i],a=u-x,b=v-z;
    for(let j=cell(Math.min(x,u)-24);j<=cell(Math.max(x,u)+24);j++)
    for(let k=cell(Math.min(z,v)-24);k<=cell(Math.max(z,v)+24);k++){
      const key=j*10000+k;
      if(!bins.has(key))bins.set(key,[]);
      bins.get(key).push({x,z,h,s,a,b,y,end,type,i});
    }
  }
  return (X,Z)=>{
    let best=null,dist=24**2;
    for(const seg of bins.get(cell(X)*10000+cell(Z))||[]){
      const {x,z,h,s,a,b,y,end,type,i}=seg,dx=X-x,dz=Z-z;
      const t=Math.max(0,Math.min(1,(a*dx+b*dz)/(a*a+b*b)));
      const d=(dx-t*a)**2+(dz-t*b)**2;
      if(d<dist){
        dist=d;
        best={distance:Math.sqrt(d),height:h+(y-h)*t,s:s+(end-s)*t,type,i,t,side:Math.sign(a*dz-b*dx)||1};
      }
    }
    return best;
  };
}

export function earthwork(hit,terrain) {
  if(!hit)return terrain;
  const {distance:d,height:h,type}=hit;
  const weight=Math.max(0,Math.min(1,(20-d)/11));
  // Clear the entire triangle strip under the deck, including the tunnel bore.
  const target=h-(type==='bridge'?4.8:type==='tunnel'?1.2:.78);
  return terrain+(target-terrain)*weight*weight*(3-2*weight);
}
