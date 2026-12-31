import {configureNativeBlend} from './native-blending.js?v=0.1.0-alpha.3-outland';
// Native M2/SKIN/BLP creature reader. Shared templates are compacted to visible
// visible vertices; each spawned actor gets an independent skeleton and mixer.
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {decodeAsset} from './asset-decode.js?v=ride-balance1';
import {sections} from './object-formats.js?v=0.1.0-alpha.3-outland';
import {SPECTATOR_EMOTES} from './road-spectators.js?v=ride-balance1';
const cv=(v,s=.9144)=>[-v[1]*s,v[2]*s,-v[0]*s];
const basis=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0,0,-1),new THREE.Vector3(-1,0,0),new THREE.Vector3(0,1,0))),inverseBasis=basis.clone().invert();
async function raw(id,signal){if(!Number.isInteger(Number(id))||!id)throw Error('Missing creature dependency');const r=await fetchAsset('/api/creature/'+id,signal);if(!r.ok)throw Error(`Creature file ${id}: HTTP ${r.status}`);return r.arrayBuffer();}
export function nativeCreatureHeading(orientation){return Math.PI+orientation;}
// A positive server scale overrides the display scale; zero means use the client.
export function nativeCreatureScale(template,appearance){return template.scale>0?template.scale:appearance.scale||1;}
export function visibleCreatureGeoset(id,appearance){if(!appearance.extra)return true;if(appearance.visibleGeosets)return appearance.visibleGeosets.includes(id);const group=Math.floor(id/100),value=id%100,selected=new Map(appearance.geosets||[]);if(group===0)return id===0||selected.get(0)===id;return value===(selected.get(group)??1);}
function f3(v,p){return[v.getFloat32(p,true),v.getFloat32(p+4,true),v.getFloat32(p+8,true)];}
export function creatureGeometry(buffer,skinBuffer,appearance){
 const md=sections(buffer,0,buffer.byteLength,false).find(c=>c.tag==='MD21');if(!md)throw Error('Missing creature MD21');const m=new DataView(buffer,md.at,md.size),skin=new DataView(skinBuffer);
 if(skin.getUint32(0,true)!==0x4e494b53)throw Error('Invalid creature SKIN');
 const parts=[],indices=[],units=[];
 for(let i=0;i<skin.getUint32(36,true);i++){const p=skin.getUint32(40,true)+i*24,section=skin.getUint16(p+4,true),s=skin.getUint32(32,true)+section*48,id=skin.getUint16(s,true);if(!visibleCreatureGeoset(id,appearance)||units.includes(section))continue;units.push(section);const first=indices.length,start=skin.getUint16(s+8,true)+(skin.getUint16(s+2,true)<<16),count=skin.getUint16(s+10,true);for(let j=0;j<count;j++){const lookup=skin.getUint16(skin.getUint32(16,true)+(start+j)*2,true);indices.push(skin.getUint16(skin.getUint32(8,true)+lookup*2,true));}const combo=skin.getUint16(p+16,true);parts.push({first,count,material:skin.getUint16(p+10,true),texture:m.getUint16(m.getUint32(132,true)+combo*2,true)});}
 if(!indices.length)throw Error('Empty creature geometry');const used=[...new Set(indices)],remap=new Map(used.map((v,i)=>[v,i])),position=new Float32Array(used.length*3),normal=new Float32Array(used.length*3),uv=new Float32Array(used.length*2),uv1=appearance.secondaryUV?new Float32Array(used.length*2):null,joints=new Uint16Array(used.length*4),weights=new Float32Array(used.length*4);
 for(const[i,id]of used.entries()){if(id>=m.getUint32(60,true))throw Error('Invalid creature vertex');const p=m.getUint32(64,true)+id*48;position.set(cv(f3(m,p)),i*3);normal.set(cv(f3(m,p+20),1),i*3);uv.set([m.getFloat32(p+32,true),m.getFloat32(p+36,true)],i*2);if(uv1)uv1.set([m.getFloat32(p+40,true),m.getFloat32(p+44,true)],i*2);let sum=0;for(let c=0;c<4;c++)sum+=m.getUint8(p+12+c);for(let c=0;c<4;c++){joints[i*4+c]=m.getUint8(p+16+c);weights[i*4+c]=sum?m.getUint8(p+12+c)/sum:c===0?1:0;}}
 const geometry=new THREE.BufferGeometry();for(const[name,array,size]of[['position',position,3],['normal',normal,3],['uv',uv,2],['skinIndex',joints,4],['skinWeight',weights,4]])geometry.setAttribute(name,new THREE.BufferAttribute(array,size));if(uv1)geometry.setAttribute("uv1",new THREE.BufferAttribute(uv1,2));geometry.setIndex(indices.map(i=>remap.get(i)));geometry.computeBoundingSphere();return{geometry,m,parts};
}
export function creatureSkeleton(m){const count=m.getUint32(44,true),offset=m.getUint32(48,true);if(!count||count>512)throw Error('Unsupported creature skeleton');const pivots=[],bones=[];
 for(let i=0;i<count;i++){pivots.push(cv(f3(m,offset+i*88+76)));const bone=new THREE.Bone();bone.name='nativeBone_'+i;bone.userData.sourceBoneIndex=i;bones.push(bone);}
 const root=new THREE.Group();for(let i=0;i<count;i++){const parent=m.getInt16(offset+i*88+8,true);if(parent>=count||parent===i)throw Error('Invalid creature bone parent');bones[i].position.fromArray(pivots[i].map((v,c)=>v-(parent>=0?pivots[parent][c]:0)));(parent>=0?bones[parent]:root).add(bones[i]);}root.updateMatrixWorld(true);return{root,bones,skeleton:new THREE.Skeleton(bones)};
}
export function creatureClips(m,bones,animations,{variations=false}={}){const sequences=[];for(let i=0;i<m.getUint32(28,true);i++){const p=m.getUint32(32,true)+i*64,id=m.getUint16(p,true);if(Object.hasOwn(animations,id)&&(variations||m.getUint16(p+2,true)===0)&&(m.getUint32(p+12,true)&32))sequences.push({i,id,variation:m.getUint16(p+2,true),duration:m.getUint32(p+4,true)/1000,speed:m.getFloat32(p+8,true)*.9144});}
 const clips={};for(const seq of sequences){const tracks=[];for(let i=0;i<bones.length;i++)for(let d=0;d<3;d++){const p=m.getUint32(48,true)+i*88+16+d*20,global=m.getUint16(p+2,true),index=global===65535?seq.i:0;if(index>=m.getUint32(p+4,true)||index>=m.getUint32(p+12,true))continue;const ts=m.getUint32(p+8,true)+index*8,vs=m.getUint32(p+16,true)+index*8,count=Math.min(m.getUint32(ts,true),m.getUint32(vs,true));if(!count)continue;const to=m.getUint32(ts+4,true),vo=m.getUint32(vs+4,true),times=new Float32Array(count),values=new Float32Array(count*(d===1?4:3));let previous;
  for(let k=0;k<count;k++){times[k]=m.getUint32(to+k*4,true)/1000;if(d===1){const q=new THREE.Quaternion(...Array.from({length:4},(_,c)=>(m.getUint16(vo+k*8+c*2,true)-32767)/32768)).normalize().premultiply(basis).multiply(inverseBasis);if(previous&&previous.dot(q)<0)q.set(-q.x,-q.y,-q.z,-q.w);values.set(q.toArray(),k*4);previous=q;}else{const v=f3(m,vo+k*12);values.set(d===0?cv(v).map((n,c)=>n+bones[i].position.getComponent(c)):[v[1],v[2],v[0]],k*3);}}
  // Sample global loops into the gait duration, avoiding held feet at loop ends.
  const Type=d===1?THREE.QuaternionKeyframeTrack:THREE.VectorKeyframeTrack,type=['position','quaternion','scale'][d],interpolation=m.getUint16(p,true)===0?THREE.InterpolateDiscrete:THREE.InterpolateLinear,source=new Type('value',times,values,interpolation),interpolant=source.createInterpolant(),period=global!==65535&&global<m.getUint32(20,true)?m.getUint32(m.getUint32(24,true)+global*4,true)/1000:0,keys=new Set([0,seq.duration]);
  if(period>0){for(let cycle=0;cycle*period<seq.duration;cycle++)for(const t of times){const at=cycle*period+t;if(at>0&&at<seq.duration)keys.add(at);}}else for(const t of times)if(t>0&&t<seq.duration)keys.add(t);
  const input=Float32Array.from([...keys].sort((a,b)=>a-b)),output=new Float32Array(input.length*(d===1?4:3));for(let k=0;k<input.length;k++)output.set(interpolant.evaluate(period?input[k]%period:input[k]),k*(d===1?4:3));tracks.push(new Type(bones[i].name+'.'+type,input,output,interpolation));
 }const name=variations?animations[seq.id]+'-'+seq.variation:animations[seq.id];clips[name]=new THREE.AnimationClip(variations?name:seq.id===0?'Stand':seq.id===4?'Walk':animations[seq.id],seq.duration,tracks);if(seq.id===4)clips.speed=seq.speed;if(seq.id===5)clips.runSpeed=seq.speed;}
 return clips;
}
function attachmentPoint(m,id,bones){
 const count=m.getUint32(240,true),offset=m.getUint32(244,true);
 for(let i=0;i<count;i++){
  const p=offset+i*40;
  if(m.getUint32(p,true)!==id)continue;
  const index=m.getUint16(p+4,true);
  if(!bones[index])break;
  const pivot=f3(m,m.getUint32(48,true)+index*88+76);
  const position=cv(f3(m,p+8).map((component,axis)=>component-pivot[axis]));
  return{bone:bones[index],position};
 }
 throw Error('Missing creature attachment '+id);
}
export async function loadNativeCreature(appearance,definition,signal,readFile=id=>raw(id,signal)){
 // Use the first SKIN profile with the model's primary vertex buffer.
 const textures=new Map(),materials=[],geometries=[];
 let rig;
 async function loadMesh(modelId,skinId,visual,materialDefinitions,textureDefinitions){
  const [model,skin]=await Promise.all([readFile(modelId),readFile(skinId)]);
  const {geometry,m,parts}=creatureGeometry(model,skin,visual),meshMaterials=[];
  geometries.push(geometry);
  for(const part of parts){const at=m.getUint32(84,true)+part.texture*16,type=m.getUint32(at,true),file=type===0?textureDefinitions[part.texture]:type===1?(visual.bakeTexture||visual.textures?.[0]):type===2?visual.objectTexture:type===6?visual.hairTexture:type===8?visual.furTexture:type>=11&&type<=13?visual.textures?.[type-11]:0;
   let map=textures.get(file);if(file&&!map){const bytes=await readFile(file),image=await decodeAsset('blp',[bytes,{maxSize:256}],{signal});map=new THREE.DataTexture(image.data,image.width,image.height,THREE.RGBAFormat);map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;textures.set(file,map);}
   const desc=materialDefinitions?.[part.material]??{flags:m.getUint16(m.getUint32(116,true)+part.material*4,true),blend:m.getUint16(m.getUint32(116,true)+part.material*4+2,true)};
   const material=new THREE.MeshStandardMaterial({map:map||null,color:map?0xffffff:0x8d8069,roughness:1,metalness:0,side:THREE.DoubleSide,alphaTest:0});
   configureNativeBlend(material,desc);
   geometry.addGroup(part.first,part.count,meshMaterials.length);meshMaterials.push(material);materials.push(material);
  }
  return{geometry,m,materials:meshMaterials};
 }
 try{
  const {geometry,m,materials}=await loadMesh(appearance.model,definition.skins[0],appearance,definition.materials,definition.textures);
  rig=creatureSkeleton(m);
  const mesh=new THREE.SkinnedMesh(geometry,materials);mesh.frustumCulled=false;rig.root.add(mesh);rig.root.updateMatrixWorld(true);mesh.bind(rig.skeleton);
  for(const {slot,model,skin,texture,textures:equipmentTextures,optionalAttachment} of appearance.equipment||[]){
   let attachment;
   try{attachment=attachmentPoint(m,slot,rig.bones);}catch(error){if(optionalAttachment)continue;throw error;}
   const {bone,position}=attachment;
   const part=await loadMesh(model,skin,{objectTexture:texture,textures:[texture,texture,texture]},null,equipmentTextures??[]);
   const item=new THREE.Mesh(part.geometry,part.materials);
   item.position.fromArray(position);
   bone.add(item);
  }
  if(appearance.seat){
   const {bone,position}=attachmentPoint(m,0,rig.bones);
   const seat=new THREE.Object3D();seat.name='Saddle';seat.position.fromArray(position);bone.add(seat);
  }
  const animations=appearance.animations||{0:'clip',4:'walk'};
  const clips=creatureClips(m,rig.bones,appearance.spectatorEmotes||appearance.model===119159?{...animations,...SPECTATOR_EMOTES}:animations);
  signal?.throwIfAborted();return{scene:rig.root,...clips,speed:clips.speed||.7};
 }catch(error){for(const geometry of geometries)geometry.dispose();for(const material of materials)material.dispose();for(const texture of textures.values())texture.dispose();rig?.skeleton.dispose();throw error;}
}
