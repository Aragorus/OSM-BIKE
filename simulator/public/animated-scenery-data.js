import {creatureGeometry,creatureSkeleton,creatureClips} from './native-creature.js?v=ride-balance1';
import {AnimationClip} from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
// Runs in an asset worker. Rendering instances keep native authored bones/tracks.
export function prepareAnimatedScenery(model,skin,{secondaryUV=false}={}){
 const {geometry,m,parts}=creatureGeometry(model,skin,{secondaryUV});if(!m.getUint32(44,true)||!m.getUint32(28,true)){geometry.dispose();return null;}const rig=creatureSkeleton(m),clips=Object.values(creatureClips(m,rig.bones,{0:'idle'},{variations:true})).filter(c=>c.isAnimationClip||c.tracks);
 const moving=clips.some(clip=>clip.tracks.some(track=>{const width=track.getValueSize();return track.values.some((value,i)=>i>=width&&Math.abs(value-track.values[i%width])>1e-5);}));
 if(!moving){geometry.dispose();rig.skeleton.dispose();return null;}
 if(secondaryUV){geometry.setAttribute('nativeFallUv2',geometry.attributes.uv1);geometry.deleteAttribute('uv1');}
 const result={attributes:Object.fromEntries(Object.entries(geometry.attributes).map(([name,a])=>[name,{array:a.array,size:a.itemSize}])),indices:geometry.index.array,parts:parts.map((p,i)=>({...p,materialSlot:i})),bones:rig.bones.map((b,i)=>({name:b.name,position:b.position.toArray(),parent:m.getInt16(m.getUint32(48,true)+i*88+8,true)})),clip:AnimationClip.toJSON(clips[0]),clips:clips.map(c=>AnimationClip.toJSON(c))};
 geometry.dispose();rig.skeleton.dispose();return result;
}
