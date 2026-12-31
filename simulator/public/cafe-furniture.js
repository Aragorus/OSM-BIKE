// Lightweight metal bistro furniture. Small beams and slats stay in the
// existing scenery batch and use the same height sampler as the building.
export function cafeFurniture(b,shop,point,height,clearRoad=()=>true,budget=3){
 const palette=['#427a81','#496e4e','#565b58','#8c4d42','#ded1ac'];
 let count=0;
 const tone=palette[Array.from(shop.name).reduce((a,c)=>a+c.codePointAt(0),0)%palette.length];
 for(const x of (shop.seats??[]).slice(0,budget)){
  const footprint=[point(x-1,0,.4),point(x+1,0,.4),point(x-1,0,1.6),point(x+1,0,1.6)];
  if(footprint.some(p=>!clearRoad(p[0],p[1])))continue;
  const ys=footprint.map(p=>height(p[0],p[1]));
  if(Math.max(...ys)-Math.min(...ys)>.17)continue;
  const y=height(...point(x,0,1).slice(0,2));
  const f=(a,r,h)=>point(x+a,y+h,r);
  // A circular top, slim crossed legs and low foot brace.
  const radius=.34,N=10;
  for(let i=0;i<N;i++){
   const rim=(k,h)=>f(Math.cos(k*2*Math.PI/N)*radius,1+Math.sin(k*2*Math.PI/N)*radius,h);
   b.tri(f(0,1,.75),rim(i,.75),rim(i+1,.75),tone);
   b.quad(rim(i,.72),rim(i+1,.72),rim(i+1,.75),rim(i,.75),tone);
  }
  for(const r of [.8,1.2]){
   b.beam(f(-.24,r,.02),f(.20,r,.72),.035,.035,tone);
   b.beam(f(.24,r,.02),f(-.20,r,.72),.035,.035,tone);
  }
  for(const side of [-1,1]){
   const chair=(a,r,h)=>f(side*(.72+a),1+r,h);
   for(const r of [-.18,.18]){
    b.beam(chair(-.19,r,0),chair(.18,r,.47),.028,.03,tone);
    b.beam(chair(.21,r,0),chair(-.18,r,.47),.028,.03,tone);
    b.beam(chair(.18,r,.45),chair(.28,r,.91),.028,.03,tone);
   }
   for(let j=0;j<5;j++){
    const a=-.17+j*.085;
    b.beam(chair(a,-.2,.46),chair(a,.2,.46),.065,.025,tone);
   }
   for(const h of [.72,.85])b.beam(chair(.24,-.21,h),chair(.24,.21,h),.045,.085,tone);
  }
  count++;
 }
 return count;
}
