import {mediterranean} from './mallorca-sea.js';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {batch} from './vigo.js?v=ground-parallax-safe1';
import {roadIndex} from './vigo-road.js';
import {mapCarriageway} from './dolomites-textures.js?v=ground-height2';

export function islandTour(map,params){
 const {points}=map.route;
 const requested=Number(params.get('stop'));
 const index=Number.isInteger(requested)&&requested>=0&&requested<points.length-1?requested:0;
 const stops=map.stops.some(s=>s.index===index)?map.stops:
   [...map.stops,{index,label:'Route point'}].sort((a,b)=>a.index-b.index);
 const route={...map.route,startIndex:index};
 const spawn=points[index].slice();
 // Face down the road instead of staring into the wall on the first tight bend.
 if(!index)spawn[4]=Math.atan2(spawn[1]-points[3][1],spawn[3]-points[3][3]);
 return {...map,spawn,route,course:{island:true,points,stops}};
}

// The road below shares XY coordinates with the OSM layer 2 bridge. Keep
// its terrain separate from the upper contact surface, including approaches.
export function crossing(deck){
 const nearest=roadIndex(deck);
 const [cx,cz]=deck[6];
 const depth=s=>8.7*(1-Math.min(1,Math.max(0,(Math.abs(s)-9)/22)));
 function sculpt(grid){
  if(Math.abs(grid.east*M-243.84-cx)>330||Math.abs(grid.north*M-243.84-cz)>330)return;
  grid.values.forEach((v,i)=>{
   const x=(grid.east-i%65* (7.62/M))*M,z=grid.north*M-Math.floor(i/65)*7.62;
   const hit=nearest(x,z);
   if(!hit||hit.distance>14)return;
   const weight=Math.min(1,(14-hit.distance)/5);
   const target=hit.height-depth(hit.s)-.17;
   if(Math.abs(hit.s)<31){
    if(v*M>target)grid.values[i]=v+(target/M-v)*weight;
   }else{
    // Match the abutments to the road grade beyond each end of the deck.
    const j=hit.s<0?0:deck.length-2,a=deck[j],b=deck[j+1];
    const dx=b[0]-a[0],dz=b[1]-a[1];
    const station=((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz);
    const y=a[2]+(b[2]-a[2])*station;
    grid.values[i]=v+((y-.06)/M-v)*weight;
   }
  });
 }
 function at(x,z,reference,terrain){
  const hit=nearest(x*M,z*M);
  if(!hit||hit.distance>3.1||Math.abs(hit.s)>35.8||reference*M<hit.height-2.2)return null;
  if(terrain!=null)hit.height+=(terrain*M-hit.height)*Math.max(0,(Math.abs(hit.s)-29)/6.8);
  return hit;
 }
 return {sculpt,at};
}

export function islandStructures(deck,origin,textures,ocean){
 const root=new T.Group();
 root.name='Nus de sa Corbata and Mediterranean';
 root.scale.setScalar(1/M);root.position.set(-origin.x,0,-origin.z);
 const road=batch(root,'Nus de sa Corbata'),stone=batch(root,'Limestone arch and parapets');
 const frame=deck.map(([x,z,y,s],i)=>{
  const a=deck[Math.max(0,i-1)],b=deck[Math.min(i+1,deck.length-1)];
  const dx=b[0]-a[0],dz=b[1]-a[1],d=Math.hypot(dx,dz);
  return (w,h)=>[x-w*dz/d,z+w*dx/d,y+h];
 });
 for(let i=1;i<frame.length;i++){
  const a=frame[i-1],b=frame[i],mid=(deck[i-1][3]+deck[i][3])/2;
  road.quad(a(-2.87,0),b(-2.87,0),b(2.87,0),a(2.87,0),'#ffffff');
  for(const sign of [-1,1]){
   const w=2.98*sign;
   stone.beam(a(w,-.48),b(w,-.48),.43,1.14,'#b29975');
   stone.beam(a(w,.66),b(w,.66),.51,.13,'#ddc9a6');
   if(Math.abs(mid)>7)stone.quad(a(w,-.47),b(w,-.47),b(w,-11),a(w,-11),'#9d876e');
  }
  stone.beam(a(0,-.55),b(0,-.55),5.95,.49,'#827460');
 }
 // A stone arch across the road opening, with pale voussoirs on both sides.
 const a=frame[6],b=frame[7];
 function arch(t,w,h){const p=a(w,h),q=b(w,h);return p.map((v,j)=>v+(q[j]-v)*t);}
 for(let i=0;i<18;i++){
  const l=i/18,r=(i+1)/18,h=t=>-3.1+2.55*Math.sqrt(Math.max(0,1-(2*t-1)**2));
  stone.quad(arch(l,-3,h(l)),arch(r,-3,h(r)),arch(r,3,h(r)),arch(l,3,h(l)),'#786952');
  for(const w of [-3,3])stone.quad(arch(l,w,h(l)),arch(r,w,h(r)),arch(r,w,-.48),arch(l,w,-.48),i%2?'#b9a17c':'#af9673');
 }
 const asphalt=road.finish();
 mapCarriageway(asphalt,deck,2.87,textures);
 if(textures)asphalt.material.color.setRGB(6.48,6.21,5.8);
 stone.finish();
 const sea=mediterranean(ocean);
 root.add(sea.mesh);
 return {root,sea,dispose(){
  root.removeFromParent();
  for(const mesh of root.children){
   mesh.geometry.dispose();
   if(mesh.material!==ocean)mesh.material.dispose();
  }
 }};
}
