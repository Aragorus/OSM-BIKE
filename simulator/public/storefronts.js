import {SKY_BACKDROP_GLSL} from './sky-backdrop.js?v=wrap2';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

// Colours are authored in display space. Signs and merchandise share the
// storefront canvas so a busy street has a few extra colour draws per tile.
const cream='#fff1cc',gold='#e4b774';
const schemes={
 cafe:['#245650','#693f30'],bakery:['#91382a','#73452e'],dining:['#862f29','#334637'],
 pub:['#273d34','#4f2725'],pharmacy:['#106750','#21615a'],bike:['#87331f','#234457'],
 florist:['#40583c','#34564e'],market:['#23513d','#863127'],salon:['#67394a','#303843'],
 books:['#2c4150','#6c302e'],hotel:['#4a2834','#253e51'],bank:['#1b4358','#344e4b'],
 fashion:['#423e3d','#52364a'],optics:['#2f4249','#24394b'],retail:['#304254','#603d33','#41513c']
};
const seedOf=s=>Array.from(s).reduce((h,c)=>Math.imul(h^c.codePointAt(0),16777619)>>>0,2166136261);
const H=144,pad=4,PAGE=1024;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function doorLettering({style,name}){
 return ['salon','fashion','optics'].includes(style)||(style==='retail'&&seedOf(name)%3===0);
}
export function drawShop(c,shop){
 const W=shop.pixelWidth??288,wide=shop.type==='supermarket'||shop.type==='department_store',half=wide?46:26;
 const {name,style}=shop,seed=seedOf(name),swatch=schemes[style]??schemes.retail;
 const frame=swatch[seed%swatch.length],ink=style==='pharmacy'?'#edfff6':cream;
 const sticker=!shop.windowOnly&&doorLettering(shop);
 const cloth=!wide&&['cafe','bakery','dining','florist','market'].includes(style);
 const serif=['cafe','bakery','pub','hotel','books','florist','salon'].includes(style);
 const door=shop.doorU??(seed%2?.15:.85),doorX=shop.windowOnly?-1000:clamp(door*W,half+3,W-half-3);
 const rect=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
 const line=(x,y,u,v,col,w=1)=>{c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();};
 function oval(x,y,rx,ry,col,angle=0,stroke=0){
  c.beginPath();c.ellipse(x,y,rx,ry,angle,0,Math.PI*2);
  if(stroke){c.lineWidth=stroke;c.strokeStyle=col;c.stroke();}else{c.fillStyle=col;c.fill();}
 }
 function label(text,x,y,w,max,colour){
  let size=max;
  c.textAlign='center';c.textBaseline='middle';
  const font=()=>{c.font='bold '+size+'px '+(serif?'Georgia, serif':'Arial, sans-serif');};
  font();while(size>8&&c.measureText(text).width>w){size--;font();}
  c.fillStyle='#150e0999';c.fillText(text,x+1,y+1,w);c.fillStyle=colour;c.fillText(text,x,y,w);
 }
 rect(0,0,W,H,frame);
 const glass='#263234';
 rect(7,32,W-14,92,glass);
 const left=doorX>W/2,l=shop.windowOnly?9:left?9:doorX+half+2,r=shop.windowOnly?W-9:left?doorX-half-2:W-9,x=(l+r)/2;
 let state=seed;
 const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
 const palette=['#ac4e32','#c8ae7b','#7b8a52','#cf8633','#596e77','#ddd0ab'];
 const colour=()=>palette[Math.floor(rand()*palette.length)];
 c.save();c.beginPath();c.rect(8,38,W-16,84);c.clip();
 if(style==='bike'){
  for(const a of [x-27,x+27])oval(a,100,17,17,'#dbd6bc',0,2.4);
  for(const [a,b,u,v] of [[-27,100,-12,80],[-12,80,2,100],[-27,100,2,100],[2,100,18,79],[18,79,-12,80],[27,100,15,71],[15,71,22,70],[-12,80,-15,75],[-21,75,-10,75]])line(x+a,b,x+u,v,'#f2ad52',2.4);
 }else if(['market','books','pharmacy','pub','bakery','retail'].includes(style)){
  for(let y=81;y<=118;y+=18){
   rect(8,y,W-16,3,'#ad8454');rect(8,y+3,W-16,2,'#191812');
   for(let a=10;a<W-10;a+=style==='bakery'?17:style==='market'?8:6){
    const h=7+rand()*9;
    if(style==='bakery'){oval(a,y-6,9,4,rand()<.5?'#e6ac58':'#c48640',-.56);line(a-1,y-9,a+1,y-5,cream);}
    else if(style==='market')oval(a,y-5,4,4,colour());
    else if(style==='pub'){rect(a,y-10,4,10,'#7c7339');rect(a+1,y-14,2,6,gold);rect(a,y-6,4,4,cream);}
    else{rect(a,y-h,5,h,style==='pharmacy'?'#c3d6c6':colour());rect(a,y-h+2,5,2,style==='pharmacy'?'#388076':'#f4e3bf88');}
   }
  }
 }else if(style==='florist'){
  for(let a=14;a<W-8;a+=17){
   rect(a-6,106,12,15,'#af5a3b');
   for(let i=0;i<12;i++){
    const u=a+rand()*22-11,v=75+rand()*34;
    line(a,108,u,v,'#5e853d');oval(u,v,3,5,i%3?rand()<.5?'#91a655':'#44623b':colour(),rand()*3);
   }
  }
 }else if(style==='salon'){
  for(let a=28;a<W-8;a+=55){
   oval(a,80,16,24,gold);oval(a,80,14,22,'#64726d');
   line(a-7,87,a+7,64,'#94a29a',3);rect(a-10,99,20,19,'#432627');rect(a-12,112,24,3,gold);
  }
 }else if(style==='optics'){
  for(let a=20;a<W-8;a+=37)for(const y of [65,106]){
   for(const v of [-7,7])oval(a+v,y,6,5,gold,0,1.8);
   line(a-2,y,a+2,y,cream);rect(a-16,y+7,32,2,'#ac8c68');
  }
 }else if(style==='hotel'||style==='bank'){
  for(let a=25;a<W-8;a+=49){
   rect(a-7,62,14,35,style==='hotel'?'#682c25':'#a2aab0');
   rect(a-9,59,18,3,gold);rect(a-8,96,16,4,gold);
  }
  rect(0,98,W,23,'#54392a');rect(0,97,W,3,gold);
  for(let a=10;a<W-10;a+=35)rect(a,103,30,15,'#72503a');
 }else if(style==='fashion'){
  // Window mannequins with shaped garments, alternating necklines and hems.
  const count=clamp(Math.floor((r-l)/45),1,Math.max(4,Math.floor(W/45)));
  for(let i=0;i<count;i++){
   const a=l+(i+.5)*(r-l)/count,y=66+rand()*5;
   rect(a-1,102,2,17,'#988467');rect(a-10,118,20,2,'#aa8d64');
   rect(a-2,y+5,4,9,'#b69872');oval(a,y,5,7,'#d7c3a2',-.16);
   const fabric=colour(),hem=i%2?108:114;
   c.beginPath();
   for(const [u,v] of [[-5,y+10],[-12,y+14],[-15,y+25],[-10,y+26],[-8,y+19],[-6,y+28],[-12,hem],[12,hem],[6,y+28],[8,y+19],[10,y+26],[15,y+25],[12,y+14],[5,y+10],[0,y+16]])c.lineTo(a+u,v);
   c.closePath();c.fillStyle=fabric;c.fill();
   rect(a-6,y+26,12,2,'#38241d94');line(a-5,y+30,a-8,hem-1,'#ffffff3d',1.8);
  }
 }else{
  for(let a=24;a<W-10;a+=52){
   rect(a,96,3,26,gold);rect(a-18,94,37,4,'#a7804d');rect(a-14,89,8,5,cream);
   rect(a+10,82,5,12,'#8eaa76');oval(a+12,81,5,3,'#9b6845');
   rect(a-20,101,12,20,'#644535');rect(a+14,101,10,20,'#71503a');
  }
 }
 c.restore();
 for(const [a,b] of shop.windowOnly?[[6,W-6]]:[[6,doorX-half+2],[doorX+half-2,W-6]]){
  if(b<=a)continue;
  const n=Math.ceil((b-a)/(wide?100:68));
  for(let j=1;j<n;j++){const v=a+(b-a)*j/n;rect(v-2,33,5,91,frame);rect(v-2,33,1,91,'#ffffff50');}
  rect(a,122,b-a,3,gold);rect(a,127,b-a,12,'#00000038');
 }
 if(!shop.windowOnly){
  rect(doorX-half,32,half*2,112,frame);rect(doorX-half+6,39,(half-6)*2,97,'#172627');
  rect(doorX-half+9,43,(half-9)*2,65,glass);rect(doorX-half+9,112,(half-9)*2,21,frame);
  if(wide){rect(doorX-2,39,4,94,frame);for(const d of [-1,1])rect(doorX+d*8,84,2,17,gold);}
  else rect(doorX+12,84,2,17,gold);
  if(!sticker){rect(doorX-8,72,16,8,cream);rect(doorX-6,74,12,4,frame);}
 }
 rect(1,0,W-2,3,'#f0d7b866');rect(0,31,W,4,'#100d0b77');rect(3,34,W-6,9,'#0000003a');
 // Wide supermarkets have bright display racks, a larger double-door
 // opening and broad fascia. Continuation bays retain their identity.
 if(wide){rect(5,5,W-10,23,'#eee8d7');rect(5,25,W-10,4,frame);}
 if(sticker){
  // Reserve a small high-resolution patch below this cell for door lettering.
  // The ordinary display glass stays completely clear of text.
  rect(0,H+pad,136,52,'#39423e');
  line(21,H+13,115,H+13,gold,1.3);line(21,H+47,115,H+47,gold,1.3);
  const split=name.length>13?name.split(' '):[];
  if(split.length>1){
   const cut=Math.ceil(split.length/2);
   label(split.slice(0,cut).join(' '),68,H+23,118,13,ink);
   label(split.slice(cut).join(' '),68,H+38,118,13,ink);
  }else label(name,68,H+31,118,21,ink);
  rect(5,6,W-10,22,'#00000023');
  line(6,5,W-6,5,'#ffffff38');line(6,28,W-6,28,'#0e11104d');
  if(style==='salon'){
    c.save();c.translate(W/2-144,0);
    rect(122,5,45,24,frame);
    for(const dir of [-1,1]){
     oval(134,17+dir*6,4,4,gold,0,1.8);line(137,17+dir*4,160,17-dir*8,gold,2);
    }
    c.restore();
  }
 }else{
  const cross=style==='pharmacy'&&W>=150;
  const fascia=write=>{
   rect(0,0,W,32,frame);
   if(wide){rect(5,5,W-10,23,'#eee8d7');rect(5,25,W-10,4,frame);}
   if(cross){rect(11,5,22,22,cream);rect(18,7,8,18,'#138448');rect(13,12,18,8,'#138448');}
   line(6,4,W-6,4,gold);line(6,30,W-6,30,gold);
   if(write&&!shop.windowOnly)label(name,cross?W/2+13:W/2,18,W-(cross?60:24),wide?27:23,wide?frame:ink);
  };
  fascia(!shop.signWidth);
  // Double-resolution lettering on its own patch, sharing the same page
  // and draw call. Merchandise and other retro details stay low-resolution.
  if(shop.signWidth){
   c.save();c.translate(0,H+pad);c.scale(shop.signWidth/W,2);fascia(true);c.restore();
  }
 }
 rect(0,140,W,4,'#24221d');
 return {frame,cloth,doorX,sticker,wide};
}

// Pack widths proportionally to their real facade dimensions, retaining a
// set of bounded atlas pages per streamed tile. Address plates share those pages.
export function storefrontBatch(root,panels,building,skyUniforms,plaques=[]){
 if(!panels.length&&!plaques.length||typeof document==='undefined')return;
 const items=[];
 panels.forEach(s=>{
  const pixelWidth=Math.min(PAGE-2*pad,Math.max(106,Math.round(H*s.width/s.tall)));
  const sticker=!s.windowOnly&&doorLettering(s);
  const signWidth=!s.windowOnly&&!sticker?Math.min(PAGE-2*pad,Math.max(256,pixelWidth*2)):0;
  const tw=Math.max(pixelWidth,sticker?136:0,signWidth)+2*pad;
  items.push({s,pixelWidth,signWidth,w:tw,h:H+2*pad+(sticker?56:signWidth?68:0)});
 });
 const numbers=[...new Set(plaques.map(p=>String(p.number)))];
 const labels=new Map();
 for(const number of numbers){
  const item={number,w:Math.min(160,Math.max(60,number.length*18))+2*pad,h:44+2*pad};
  items.push(item);labels.set(number,item);
 }
 // Preserve native pixels even in dense cities. Additional pages are
 // batched per tile, never per shop. A page is sized to its occupied pixels.
 const pages=packStorefrontAtlases(items);
 for(const page of pages)buildStorefrontPage(root,page,building,skyUniforms,plaques,labels);
}

export function packStorefrontAtlases(items){
 const pages=[];
 for(const item of items.slice().sort((a,b)=>b.h-a.h||b.w-a.w)){
  let page,shelf;
  for(const candidate of pages){
   shelf=candidate.shelves.find(r=>r.x+item.w<=PAGE&&r.h>=item.h);
   if(shelf){page=candidate;break;}
   if(candidate.height+item.h<=PAGE){page=candidate;break;}
  }
  if(!page){page={items:[],shelves:[],width:0,height:0};pages.push(page);}
  if(!shelf){shelf={x:0,y:page.height,h:item.h};page.shelves.push(shelf);page.height+=item.h;}
  item.left=shelf.x+pad;item.top=shelf.y+pad;shelf.x+=item.w;
  page.width=Math.max(page.width,shelf.x);page.items.push(item);
 }
 return pages;
}
function buildStorefrontPage(root,page,building,skyUniforms,plaques,labels){
 const {items,width:tw,height:th}=page;
 const canvas=document.createElement('canvas');canvas.width=tw;canvas.height=th;
 const c=canvas.getContext('2d',{alpha:false}),pos=[],uv=[],panes=[];
 if(!c)return;
 c.fillStyle='#483b30';c.fillRect(0,0,tw,th);
 const triangles=[[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]];
 function vertex(p,U,V,glass=[0,0,0,0]){
  pos.push(p[0],p[2],p[1]);uv.push(U/tw,1-V/th);panes.push(...glass);
 }
 for(const item of items){
  const {s,left,top,pixelWidth:W,signWidth}=item;
  c.save();c.translate(left,top);
  if(!s){
   const w=item.w-2*pad;
   c.fillStyle='#eeeadb';c.fillRect(0,0,w,44);c.strokeStyle='#4b4d48';c.lineWidth=2;c.strokeRect(2,2,w-4,40);
   c.font='bold 30px Arial, sans-serif';c.textBaseline='middle';c.textAlign='center';c.fillStyle='#252b2e';c.fillText(item.number,w/2,23,w-8);
   c.restore();continue;
  }
  const {frame,cloth,doorX,sticker,wide}=drawShop(c,{...s,pixelWidth:W,signWidth});c.restore();
  const at=(u,v,d=.126)=>s.point(s.x+s.sign*(.5-u)*s.width,s.bottom+s.tall*v,d);
  for(const [u,v] of triangles){
   const f=signWidth?v*(1-32/H):v;
   vertex(at(u,f),left+.5+u*(W-1),top+.5+(1-f)*(H-1),[u*W,(1-f)*H,doorX,wide?-W:W]);
  }
  if(signWidth)for(const [u,v] of triangles)
   vertex(at(u,1-32*(1-v)/H),left+.5+u*(signWidth-1),top+H+pad+.5+(1-v)*63);
  if(sticker)for(const [u,v] of triangles)vertex(at((doorX-14+28*u)/W,1-(79-14*v)/H,.14),left+5+126*u,top+H+7+46*(1-v));
  building.beam(at(0,.99,.14),at(1,.99,.14),.29,.07,frame);
  building.beam(at(0,0,.14),at(1,0,.14),.28,.055,'#968574');
  if(cloth&&s.tall>=2.78){
   const n=Math.round(s.width/.38)|1;
   for(let k=0;k<n;k++){
    const u=k/n,v=(k+1)/n,tint=k%2?cream:frame;
    building.quad(at(u,.78),at(v,.78),at(v,.736,.79),at(u,.736,.79),tint);
    building.quad(at(u,.736,.79),at(v,.736,.79),at(v,.704,.79),at(u,.704,.79),tint);
   }
  }
 }
 for(const p of plaques){
  const item=labels.get(String(p.number));if(!items.includes(item))continue;
  const w=item.w-2*pad;
  for(const [u,v] of triangles)vertex(p.point(p.x+p.sign*(.5-u)*p.width,p.y+v*.19,p.offset??.15),item.left+.5+u*(w-1),item.top+.5+(1-v)*43);
 }
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
 map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.anisotropy=4;
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.computeVertexNormals();
 geo.setAttribute('shopPane',new T.Float32BufferAttribute(panes,4));
 const material=shopGlassMaterial(map,skyUniforms);
 const mesh=new T.Mesh(geo,material);mesh.name='OSM local storefronts and address plates';mesh.receiveShadow=true;
 mesh.userData.tileAtlas=true;mesh.userData.shops=items.filter(i=>i.s).length;root.add(mesh);
}

// Reuse the live backdrop sampled by the water. The regular store atlas
// remains the transmitted interior. No environment capture or extra pass.
export function shopGlassMaterial(map,sky={}){
 const material=new T.MeshLambertMaterial({map});
 const uniform=(name,value)=>sky[name]??{value};
 const horizon=uniform('uHorizon',new T.Color('#b8d3dd'));
 const uniforms={
  uHorizon:horizon,uBands:uniform('uBands',['#467da9','#76a8c9','#94bed7','#a9ccdd','#b8d3dd'].map(v=>new T.Color(v))),
  uHasClouds:uniform('uHasClouds',false),uClouds:uniform('uClouds',null),
  uCloudTint:sky.uCloudTint??horizon,uCloudShade:sky.uCloudShade??horizon,
  uCloudDensity:uniform('uCloudDensity',0),uRegionalWeight:uniform('uRegionalWeight',0),
  uTextureVisibility:uniform('uTextureVisibility',new T.Vector4()),
  uShopClock:uniform('uTime',0),uShopSun:uniform('uSunDirection',new T.Vector3(-40,70,44).normalize()),
  uShopSunTint:uniform('uSunTint',new T.Color('#fff1d6')),uShopDay:uniform('uSunVisibility',1)
 };
 material.customProgramCacheKey=()=>'storefront-glass-v2';
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader='attribute vec4 shopPane; varying vec4 vShopPane;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>','#include <begin_vertex>\n vShopPane=shopPane;');
  shader.fragmentShader=SKY_BACKDROP_GLSL+`
   varying vec4 vShopPane;
   uniform vec3 uShopSun, uShopSunTint;
   uniform float uShopDay, uShopClock;
   // Match the exact pane layout in drawShop, excluding rails, handles and trim.
   float shopGlass(vec4 p){
    float W=abs(p.w),halfDoor=p.w<0.?46.:26.;
    if(W<1.)return 0.;
    float x=p.x,y=p.y,door=p.z,dx=x-door;
    if(abs(dx)<halfDoor){
     if(abs(dx)>=halfDoor-9.||y<43.||y>108.)return 0.;
     if(p.w<0. ? abs(dx)<2.||abs(abs(dx)-8.)<2.&&y>83.&&y<102. : dx>11.&&y>83.&&y<102.)return 0.;
     if(abs(dx)<8.&&y>72.&&y<80.)return 0.;
     return 1.;
    }
    if(x<7.||x>W-7.||y<35.||y>122.)return 0.;
    float a=door<0.?6.:x<door?6.:door+halfDoor-2.,b=door<0.?W-6.:x<door?door-halfDoor+2.:W-6.;
    float pitch=max(1.,(b-a)/max(1.,ceil((b-a)/(p.w<0.?100.:68.))));
    float edge=mod(x-a,pitch);
    return step(3.,edge)*step(edge,pitch-2.);
   }
  `+shader.fragmentShader.replace('#include <opaque_fragment>',`
   float pane=shopGlass(vShopPane);
   if(pane>0.){
    vec3 eye=normalize(vViewPosition);
    vec3 ray=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
    float elevation=asin(clamp(ray.y,0.,1.));
    vec3 skyColour=skyGradient(degrees(elevation));
    vec4 clouds=skyCloud(ray,elevation,uShopClock);
    skyColour=mix(skyColour,clouds.rgb,clouds.a);
    // Below eye level the glass faces the darker street instead of open sky.
    vec3 reflected=mix(uHorizon*vec3(.17,.16,.15),skyColour,smoothstep(-.045,.055,ray.y));
    float fresnel=.073+.49*pow(1.-clamp(dot(eye,normal),0.,1.),5.);
    float sun=pow(max(0.,dot(ray,uShopSun)),480.)*uShopDay;
    outgoingLight=mix(outgoingLight,reflected,fresnel)+uShopSunTint*(sun*.27);
   }
   #include <opaque_fragment>
  `);
 };
 return material;
}
