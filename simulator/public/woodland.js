import {treeBand,plantBand,treeRanges,refreshStep,treeFadeVertex,treeDither} from './tree-lod.js';
import {treeSprite,spriteMaterial} from './tree-sprite.js?v=tree-distance-rock1';
import {isPalm} from './tree-species.js';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';
import {treeClimate,treeForm,canopyTint} from './tree-habitat.js?v=regional-landscape1';
import {forestTreeSite} from './forest-stands.js?v=building-gen1';
import {treeVariation} from './tree-variation.js';
import {grassTint} from './ground-grass.js?v=ground-parallax-safe1';
import {palmGeometry} from './palms.js?v=regional-landscape1';
import {splitGrass} from './grass-assets.js';
import {applyNvidiaBark} from './nvidia-tree-sprays.js?v=bark1';

export const treeHalf={original:{value:0},legacy:{value:0}};
const V=T.Vector3,turn=2.39996323;
const rng=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const names=['Fir','Broadleaf','Shrub','Olive','Palm','Vine','Umbrella pine','Cypress','Reeds',
  'Evergreen oak','Acacia','Rainforest canopy','Mountain pine','Wind scrub','Birch','Fan palm','Coconut palm','Poplar','Willow','Eucalyptus','Fruit tree','Larch'];
// First fork, crown radius, branch rise, foliage colour. The same scaffold
// drives both distances. Keep the low spreading forms rooted on slopes.
const crowns={
  1:[.28,.34,.26,[.149,.267,.065]],
  3:[.17,.48,.28,[.226,.306,.196]],
  6:[.55,.40,.15,[.103,.205,.064]],
  9:[.15,.42,.31,[.106,.198,.069]],
  10:[.46,.55,.18,[.224,.265,.074]],
  11:[.42,.34,.23,[.068,.235,.079]],
  13:[.06,.53,.26,[.117,.203,.093]],
  14:[.29,.22,.33,[.197,.313,.081]],
  17:[.15,.135,.38,[.137,.254,.067]],
  18:[.24,.39,.255,[.183,.272,.096]],
  19:[.47,.26,.245,[.139,.232,.129]],
  20:[.19,.385,.30,[.149,.264,.063]]
};
const polar=(a,r,h)=>new V(Math.cos(a)*r,h,Math.sin(a)*r);

// Four columns, two rows. RGB is a linear multiplier on the colour of the
// branch. Leave colour in empty texels so filtering cannot add a dark rim.
export function foliageAtlas(style='bark'){
  const hybrid=style!=='procedural';
  const data=new Uint8ClampedArray(1024*512*4),rand=rng(754109);
  for(let i=0;i<data.length;i+=4){data[i]=156;data[i+1]=172;data[i+2]=123;}
  for(let tile=0;tile<7;tile++){
    const ox=(tile%4)*256,oy=(tile>>2)*256;
    const conifer=tile===2||tile===6,shrub=tile===3,olive=tile===4,distant=tile>=5;
    // A pointed lamina with a small bend, a midrib and two differently
    // lit sides. Stems taper along the same local coordinate system.
    function draw(x,y,dx,dy,w,leaf=false){
      const len=Math.hypot(dx,dy)||1,c=dx/len,s=dy/len;
      const kink=leaf?(rand()-.5)*w:0,bright=leaf?.66+.33*rand():.54;
      const rim=w+Math.abs(kink)+1;
      const x0=Math.max(3,Math.floor(Math.min(x,x+dx)-rim)),x1=Math.min(252,x+dx+rim+Math.max(0,-dx));
      const y0=Math.max(2,Math.floor(Math.min(y,y+dy)-rim)),y1=Math.min(252,y+dy+rim+Math.max(0,-dy));
      for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
        const f=((i-x)*c+(j-y)*s)/len;
        if(f<0||f>1)continue;
        const arc=4*f*(1-f),q=(j-y)*c-(i-x)*s-kink*arc;
        const half=leaf?w*arc*(1.16-.37*f):w*(1-.62*f);
        const alpha=Math.min(1,half+.56-Math.abs(q));
        if(alpha<=0)continue;
        const k=4*((oy+j)*1024+ox+i);
        const lum=bright*(leaf?(.73+.24*f+(q>0?.11:0)+(Math.abs(q)<.4?.12:0)):1);
        data[k]=lum*(leaf?230:251);data[k+1]=lum*(leaf?255:154);
        data[k+2]=lum*(leaf?(olive?222:174):93);data[k+3]=Math.max(data[k+3],255*alpha);
      }
    }
    const stalk=(x,y,dx,dy,length,width,n)=>{
      const a=Math.atan2(dy,dx);
      draw(x,y,dx,dy,conifer?1.3:1.75);
      for(let i=0;i<n;i++){
        const f=(i+.3)/n,angle=a+(i%2?-1:1)*(.51+rand()*.63)*(1.2-.45*f);
        const size=length*(.69+.55*rand())*(1-.24*f);
        draw(x+dx*f,y+dy*f,size*Math.cos(angle),size*Math.sin(angle),width*(.72+rand()*.5),true);
      }
      draw(x+dx,y+dy,length*.72*Math.cos(a),length*.72*Math.sin(a),width*.77,true);
    };
    const lean=(rand()-.5)*32;
    draw(128,0,lean,213,3.3);
    const count=conifer?20:shrub?9:distant?17:13;
    for(let i=0;i<count;i++){
      const f=(i+1)/(count+1),x=128+f*lean,y=213*f;
      const dx=(i%2?-1:1)*(conifer?105:88)*(.68+.39*rand())*(1-.64*f*f);
      const dy=Math.min(220-y,(conifer?20:29)+rand()*46);
      if(conifer)stalk(x,y,dx,dy,25,distant?4:2.1,19);
      else if(shrub)stalk(x,y,dx,dy,39,7.2,6);
      else{
        const len=olive?23:distant?25:18,width=olive?3:tile===1?4.6:distant?8:5.7;
        stalk(x,y,dx,dy,len,width,11);
        for(let k=0;k<2;k++){
          const t=.32+.32*k;
          stalk(x+t*dx,y+t*dy,dx*(.18+.26*rand()),(k?1:-1)*(20+20*rand()),len,width,6);
        }
      }
    }
    stalk(128+lean*.84,179,lean*.16,40,26,shrub?7:4,9);
  }
  if(!hybrid)for(let x=0;x<256;x++){
    let shade=.64+.29*rand();
    for(let y=0;y<256;y++){
      const k=4*((256+y)*1024+768+x);
      const tone=shade*(.85+.22*rand()+.085*Math.cos(x*.38+Math.sin(y*.049)));
      data[k]=241*tone;data[k+1]=218*tone;data[k+2]=193*tone;data[k+3]=255;
    }
  }
  if(hybrid)applyNvidiaBark(data);
  const map=new T.DataTexture(new Uint8Array(data.buffer),1024,512);
  map.name=hybrid?'Procedural leaf sprays and NVIDIA-derived bark':'Procedural leaf sprays and bark';map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}

export function woodlandGeometry(kind,near=true,tropical=false){
  if(isPalm(kind)){
    const palm=palmGeometry(kind===16||kind===4&&tropical,kind===15,near);
    palm.computeBoundingBox();palm.scale(1,1/palm.boundingBox.max.y,1);
    palm.computeBoundingSphere();return palm;
  }
  const shrub=kind===2||kind===5||kind===8,fir=kind===0||kind===7||kind===12||kind===21,olive=kind===3,stonePine=kind===6;
  const rand=rng(121408+kind*3481),pos=[],uv=[],col=[],norm=[],ids=[];
  function vertex(p,n,tile,x,y,tone){
    pos.push(p.x,p.y,p.z);norm.push(n.x,n.y,n.z);
    uv.push((tile%4+.012+.976*x)*.25,((tile>>2)+.012+.976*y)*.5);
    col.push(...tone);
  }
  const bark=kind===14?[.56,.52,.45]:[.226,.145,.09];
  const [fork,radius,lift,leaf]=crowns[kind]??[0,0,0,shrub?[.16,.272,.058]:
    kind===21?[.156,.264,.074]:kind===12?[.091,.191,.092]:[.079,.176,.072]];
  const foot=kind===12?.34:kind===7?.09:.16,span=kind===7?.099:kind===12?.30:.23;
  function wood(base,end,r1,r2,sides=4){
    const direction=end.clone().sub(base).normalize();
    const u=direction.clone().cross(Math.abs(direction.x)<.85?new V(1,0,0):new V(0,0,1)).normalize();
    const v=direction.clone().cross(u);
    for(let i=0;i<=sides;i++){
      const a=i*Math.PI*2/sides,n=u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v,Math.sin(a));
      const k=pos.length/3;
      vertex(base.clone().addScaledVector(n,r1),n,7,i/sides,0,bark);
      vertex(end.clone().addScaledVector(n,r2),n,7,i/sides,1,bark);
      if(i)ids.push(k-2,k,k+1,k-2,k+1,k-1);
    }
  }
  // Each card starts exactly at its branch joint. A lifted normal on both
  // sides approximates light scattered through small leaves.
  function spray(base,a,r,h,width,tilt,tile,brightness){
    const end=base.clone().add(polar(a,r,h));
    const across=polar(a+Math.PI/2,Math.cos(tilt),Math.sin(tilt));
    const k=pos.length/3;
    for(let row=0;row<2;row++)for(const side of [-1,1]){
      const p=(row?end:base).clone().addScaledVector(across,width*.5*side);
      if(row&&near)p.y+=side*.08*width*Math.sin(5.2*a);
      const n=polar(a+side*.83,.68,.75).normalize();
      const f=brightness*(row?1.16:.60)*(side===1?1.05:.95);
      vertex(p,n,tile,side===1?1:0,row,leaf.map(c=>c*f));
    }
    ids.push(k,k+1,k+2,k+2,k+1,k+3);
  }
  const origin=new V(0,-.045,0);
  if(!near&&shrub){
    for(let i=0;i<6;i++)spray(new V(),i*turn,.58*(.79+.31*rand()),.8,.82,(i%2?1:-1)*.52,5,.9+.25*i/6);
  }else if(!near&&fir){
    wood(origin,new V(0,1,0),.022,.003,4);
    for(let i=0;i<19;i++){
      const f=i/19,r=span*(1-.92*f**1.4)*(.84+.32*rand());
      spray(new V(0,foot+f*(.98-foot),0),i*turn,r,.055-.32*r,r*1.65,(i%2?1:-1)*.78,6,.86+.34*f);
    }
  }else if(!near){
    // Visible forks carry separate lobes. Downward outer sprays break up
    // the skyline, especially on flat-topped and low branching trees.
    const base=new V(-.005,fork,.01),top=new V(.018,.83,-.008);
    wood(origin,base,olive?.067:.031,olive?.043:.020,4);wood(base,top,olive?.033:.020,.006,3);
    const panel=stonePine||kind===13?6:5;
    for(let i=0;i<5;i++){
      const f=i/5,a=i*turn+.31*rand(),at=base.clone().lerp(top,f*.86);
      const r=radius*(.54+.22*rand())*(1-.65*f*f);
      const elbow=at.clone().add(polar(a,r,lift*(.49+.32*rand())*(1-.55*f)));
      wood(at,elbow,(olive?.022:.014)*(1-.55*f),.004,3);
      const size=(.98-.26*f)*(.21+radius*.52);
      spray(elbow,a-.54,size*.57,kind===18?-.34:-.09,size,.76,panel,.81+.25*f);
      spray(elbow,a+.74,size*.61,lift*.47,size,-.66,panel,.93+.23*f);
      spray(elbow,a+2.7,size*.47,lift*.83,size*.96,.14,panel,.98+.21*f);
    }
    for(let i=0;i<3;i++)spray(top,i*turn,radius*.45,.17,.27,(i-1)*.47,panel,1.16);
  }else if(shrub){
    const reeds=kind===8;
    for(let i=0;i<(reeds?13:11);i++){
      const a=turn*i+.57*rand(),f=i/11,r=(reeds?.28:.65)*Math.sqrt(f);
      const h=(.99-.47*f)*(.76+.41*rand());
      const joint=polar(a,r*.43,h*.32);
      wood(origin,joint,.012,.005,3);
      if(!reeds&&i%2===0)spray(joint.clone().lerp(origin,.63),a-.84,.46,.24,.36,-.67,3,.65+.21*rand());
      for(let j=-1;j<=(i%2);j++){
        const at=j===0?joint:joint.clone().lerp(origin,.35);
        spray(at,a+.82*j,r*(j?.59:.72),h*(j?.63:.80),reeds?.20:.32+.16*rand(),
          (rand()-.5)*1.45,reeds?4:3,.72+.37*rand());
      }
    }
  }else if(fir){
    wood(origin,new V(0,1,0),.021,.0013,7);
    for(let i=0;i<55;i++){
      const f=i/55,a=i*turn+.35*rand(),r=span*(1-.93*f**1.4)*(.83+.29*rand());
      const at=new V(0,foot+f*(.99-foot),0);
      if(kind===7){
        const w=.103*(1-.79*f**3);
        spray(at,a,w*.81,Math.min(.24,1.05-at.y),w*1.35,(i%2?1:-1)*.52,2,.77+.28*f);
      }
      if(i<32)wood(at,at.clone().add(polar(a,r*.68,-.13*r)),.0032,.0009,3);
      for(const sign of [-1,1])spray(at,a+sign*.16,r,-.24*r+.024,r*.87,sign*.71,2,.77+.38*f);
    }
  }else{
    const knee=new V(.012,fork*.52,-.009),base=new V(-.005,fork,.01),top=new V(.018,.83,-.008);
    if(olive){
      // A low fluted bole, flaring roots and several twisting scaffold limbs.
      knee.set(.038,.081,-.016);
      wood(origin,knee,.077,.046,10);wood(knee,base,.049,.043,9);
      for(let j=0;j<6;j++){
        const a=j*turn;
        wood(polar(a,.106,-.027),knee.clone().add(polar(a+.54,.032,0)),.033,.016,5);
      }
    }else{
      wood(origin,knee,.031,.023,8);wood(knee,base,.023,.019,7);
    }
    wood(base,top,olive?.035:.019,.003,6);
    for(let i=0;i<11;i++){
      const f=i/11,a=i*turn+.38*rand(),at=base.clone().lerp(top,f*.92);
      const reach=radius*(.68+.55*rand())*(1-.81*f*f);
      const rise=lift*(.72+.38*rand())*(1-.6*f);
      const elbow=at.clone().add(polar(a+.43*(rand()-.5),reach*.42,rise*(.21+.53*rand())));
      wood(at,elbow,(olive?.023:.012)*(1-.62*f),olive?.009:.005,5);
      for(let j=-1;j<=1;j++){
        const b=a+j*(.54+.33*rand()),end=elbow.clone().add(polar(b,reach*(.27+.24*rand()),rise*(.27+.44*rand())));
        wood(elbow,end,olive?.009:.005,.0015,4);
        const width=.17+.074*rand(),panel=olive?4:stonePine||kind===13?2:(i+j+1)%2;
        for(const sign of [-1,1]){
          spray(end,b+sign*.71,(.08+.132*rand())*(1-.63*f),(.053+.15*rand())*lift*4,
            width,sign*(.19+.78*rand()),panel,.70+.28*f+.34*rand());
        }
        if(olive||kind===9){
          spray(end,b-.4,.12,.19,.235,-.3,olive?4:1,.96);
          spray(end,b+.34,.15,-.078,.225,.7,olive?4:0,.74);
        }
        if(kind===18)spray(end,b,.085,-.19-.24*rand(),.144,.41,4,.86);
        if(j===0){
          spray(elbow,b+.36,.082,.173,width,-.64,panel,.78+.23*f);
          spray(elbow,b-.52,.11,-.041,width,.73,panel,.66+.26*f);
        }
      }
    }
  }
  const g=new T.BufferGeometry();
  for(const [name,values,n] of [['position',pos,3],['normal',norm,3],['uv',uv,2],['color',col,3]])
    g.setAttribute(name,new T.Float32BufferAttribute(values,n));
  g.setIndex(ids);g.computeBoundingBox();g.scale(1,1/g.boundingBox.max.y,1);
  g.computeBoundingSphere();g.name=names[kind]+(near?' branches':' distant');
  return g;
}

// The same compact instanced batches serve every tile of a given species.
// Both LODs use the same screen-space threshold so they never double up.
const bands=names.map((_,k)=>plantBand(k));
function canopyMaterial(kind,near,atlas,range){
  const palm=isPalm(kind);
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,shadowSide:T.DoubleSide,
    map:palm?null:atlas,alphaTest:palm?0:near?.46:.39});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uFoliageBand=range;
    shader.vertexShader='uniform vec4 uFoliageBand; varying vec2 vLeaves;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+treeFadeVertex);
    // The last atlas cell is bark. Keep its vertex colour independent
    // of the satellite tint carried by instanceColor.
    if(!palm)shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>',
      '#include <color_vertex>\nif(uv.x>.75 && uv.y>.5)vColor.xyz=color.xyz;');
    else shader.vertexShader='attribute float woody;\n'+shader.vertexShader.replace('#include <color_vertex>',
      '#include <color_vertex>\nif(woody>.5)vColor.xyz=color.xyz;');
    shader.fragmentShader='varying vec2 vLeaves;\n'+shader.fragmentShader
      .replace('#include <alphatest_fragment>',treeDither(near)).replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal*=faceDirection;');
    if(!palm)shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      // Preserve holes in the branch silhouette when the footprint spans
      // several leaves, without mixing unrelated atlas panels.
      vec2 px=vMapUv*vec2(1024.,512.);
      vec2 dx=dFdx(px),dy=dFdy(px);
      float lod=clamp(.5*log2(max(1.,max(dot(dx,dx),dot(dy,dy))))-.65,0.,4.);
      vec2 pad=vec2(8.)/vec2(1024.,512.);
      vec2 cell=vec2(.25,.5),base=floor(vMapUv/cell)*cell;
      diffuseColor*=textureLod(map,clamp(vMapUv,base+pad,base+cell-pad),lod);
    `);
  };
  mat.customProgramCacheKey=()=>palm?'woodland-palm-'+near:near?'woodland-near':'woodland-far';
  splitGrass(mat,treeHalf.original);
  return mat;
}

export function woodlandLibrary(island=false,{sprays='bark'}={}){
  const assets=new Map();
  let atlas,rangeRevision=0;
  const adjustable=k=>bands[k]===treeBand||k===2||k===13;
  const ranges=bands.map(b=>({value:new T.Vector4(...b)}));
  function setMeshDistance(value){
    const d=Math.max(25,Math.min(500,Number(value)||150));
    if(ranges[0].value.y===d&&rangeRevision)return;
    for(let k=0;k<ranges.length;k++)if(adjustable(k)){
      const far=bands[k];ranges[k].value.set(d*.9,d,Math.max(far[2],d+25),Math.max(far[3],d+140));
    }
    rangeRevision++;
  }
  setMeshDistance(150);
  function batch(root,kind,near,count,sprite=false,only=false){
    const key=kind*3+(sprite?2:Number(near))+(only?1000:0);
    if(!assets.has(key)){
      atlas??=foliageAtlas(sprays);
      if(sprite){
        const model=assets.get(kind*3+1)?.[0];
        const source=model??woodlandGeometry(kind);
        const [geometry,map]=treeSprite(source,atlas);
        if(!model)source.dispose();
        const material=spriteMaterial(map,bands[kind],only,ranges[kind]);
        splitGrass(material,treeHalf.original);
        assets.set(key,[geometry,material]);
      }else assets.set(key,[woodlandGeometry(kind,near),canopyMaterial(kind,near,atlas,ranges[kind])]);
    }
    const mesh=new T.InstancedMesh(...assets.get(key),count);
    mesh.name=names[kind]+(near?' · branches':' · distant');
    if(sprite){mesh.name=names[kind]+' sprite';mesh.userData.treeSprite=true;}
    mesh.userData.woodland=true;mesh.userData.shadowCategory='tree';
    mesh.userData.woodlandNear=near;mesh.receiveShadow=near||sprite;
    // During the overlap only one representation owns each shadow.
    if(bands[kind]===treeBand)mesh.userData.treeCasters=new Uint8Array(count);
    mesh.count=0;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(mesh);return mesh;
  }
  function populate(root,points,grid,spriteOnly=false,shrubsAsSprites=false,impostorsOnly=false){
    const groups=new Map(),obj=new T.Object3D();
    const climate=treeClimate(grid,island);
    for(const point of points){
      const [x,z]=point;
      const u=(grid.east-x/M)/TILE_SIZE,v=(grid.north-z/M)/TILE_SIZE;
      const cover=grid.cover?.[Math.floor(v*256)*256+Math.floor(u*256)]??grid.land?.[Math.floor(v*64)*64+Math.floor(u*64)];
      const [,,y,height,source=0,inferred,exposed,meta]=forestTreeSite(point,grid,cover);
      if(!bands[source]||spriteOnly&&bands[source]!==treeBand)continue;
      if(cover===C.farm&&inferred!==false&&!meta)continue;
      const form=treeForm(climate,x,z,y,height,source,inferred,exposed,meta,cover===C.wood);
      if(!form)continue;
      const {kind}=form,variation=treeVariation(x,z,meta,kind===2||kind===13),h=kind===5||kind===8?form.h:form.h*variation.heightFactor;
      if(spriteOnly&&bands[kind]!==treeBand)continue;
      let group=groups.get(kind);
      if(!group)groups.set(kind,group={kind,sites:[],ranges:treeRanges(ranges[kind].value.toArray())});
      const diameter=crowns[kind]?.[1]*2.35||(isPalm(kind)?.65:kind===7?.2:.53);
      const width=h*(meta?.crown>0?T.MathUtils.clamp(meta.crown/(h*diameter),.24,2.5):1);
      obj.position.set(x,y,z);obj.rotation.y=kind===5?(meta?.yaw??0):variation.yaw;
      // Vary lean and crown spread without moving the root, changing
      // measured height or creating separate batches for variants.
      const spread=width*form.spread*variation.widthFactor;
      obj.scale.set(spread*(1+.11*Math.sin(z)),h,spread);obj.updateMatrix();
      if(kind!==5){
        obj.matrix.elements[4]+=h*.047*Math.sin(z*1.72+x);
        obj.matrix.elements[6]+=h*.041*Math.cos(x*1.31-z);
      }
      group.sites.push({x,z,matrix:obj.matrix.clone(),zone:-1,tint:new T.Color(),exposed});
    }
    for(const group of groups.values()){
      const {kind,sites}=group;
      group.onlyShrub=impostorsOnly||shrubsAsSprites&&(kind===2||kind===13);
      if(!spriteOnly&&!group.onlyShrub)group.near=batch(root,kind,true,sites.length);
      group.far=batch(root,kind,false,sites.length,adjustable(kind)||group.onlyShrub,group.onlyShrub);
    }
    let lastX=Infinity,lastZ=Infinity,previousPhoto,previousRange=-1;
    const push=(mesh,site,casts)=>{
      if(mesh.userData.treeCasters)mesh.userData.treeCasters[mesh.count]=Number(casts);
      mesh.setMatrixAt(mesh.count,site.matrix);mesh.setColorAt(mesh.count++,site.tint);
    };
    return (x,z)=>{
      const photo=grid.satellite?.rgb,retint=lastX===Infinity||previousPhoto!==photo;
      const rangeChanged=previousRange!==rangeRevision;previousRange=rangeRevision;
      if(!retint&&!rangeChanged&&(spriteOnly||(x-lastX)**2+(z-lastZ)**2<refreshStep**2))return;
      if(rangeChanged)for(const g of groups.values())g.ranges=treeRanges(ranges[g.kind].value.toArray());
      lastX=x;lastZ=z;previousPhoto=photo;
      for(const {kind,sites,near,far,ranges,onlyShrub} of groups.values()){
        let dirty=retint;
        for(const site of sites){
          const d2=(site.x-x)**2+(site.z-z)**2;
          // Bits 0/1 select geometry and sprite. Bit 2 assigns the
          // overlap shadow to the sprite past the fade midpoint.
          const zone=spriteOnly?2:d2>ranges.limit?0:onlyShrub?2:d2<ranges.nearOnly?1:d2>=ranges.farOnly?2:d2<ranges.shadowSplit?3:7;
          if(site.zone!==zone){dirty=true;site.zone=zone;}
          if(retint){
            const colour=site.tint.setRGB(.94+.12*Math.cos(site.x),.96+.09*Math.sin(site.z),.96+.10*Math.cos(site.z));
            if(site.exposed)colour.multiplyScalar(.91);
            if(kind===2)colour.multiplyScalar(.72+.18*Math.sin(site.z*3.47+site.x));
            const tint=kind===2||kind===5||kind===8?grassTint:canopyTint;
            tint(colour,photo,(grid.east-site.x/M)/TILE_SIZE,(grid.north-site.z/M)/TILE_SIZE);
          }
        }
        if(!dirty)continue;
        if(near)near.count=0;
        far.count=0;
        for(const site of sites){
          if(site.zone&1)push(near,site,site.zone!==7);
          if(site.zone&2)push(far,site,site.zone!==3);
        }
        for(const m of [near,far])if(m){
          m.visible=m.count>0;
          if(!m.visible)continue;
          m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true;
          m.computeBoundingSphere();
        }
      }
    };
  }
  return {populate,setMeshDistance,dispose(){for(const [g,m] of assets.values()){g.dispose();if(m.map&&m.map!==atlas)m.map.dispose();m.dispose();}atlas?.dispose();assets.clear();}};
}

