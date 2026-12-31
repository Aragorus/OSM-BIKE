export function equipmentResolver(tables){
 const indexed=name=>new Map(tables[name].map(r=>[Number(r.ID),r]));
 const items=indexed('Item'),displays=indexed('ItemDisplayInfo'),appearances=indexed('ItemAppearance'),components=indexed('ComponentModelFileData');
 const itemDisplays=new Map(),resources=new Map(),textures=new Map(),outfits=new Map();
 for(const r of tables.ItemModifiedAppearance)if(Number(r.ItemAppearanceModifierID)===0&&!itemDisplays.has(Number(r.ItemID)))itemDisplays.set(Number(r.ItemID),Number(appearances.get(Number(r.ItemAppearanceID))?.ItemDisplayInfoID));
 for(const r of tables.ModelFileData){const id=Number(r.ModelResourcesID),list=resources.get(id)??[];list.push(Number(r.FileDataID));resources.set(id,list);}
 for(const r of tables.TextureFileData)if(Number(r.UsageType)===0&&!textures.has(Number(r.MaterialResourcesID)))textures.set(Number(r.MaterialResourcesID),Number(r.FileDataID));
 for(const r of tables.NpcModelItemSlotDisplayInfo){const slots=outfits.get(Number(r.NpcModelID))??new Map();slots.set(Number(r.ItemSlot),displays.get(Number(r.ItemDisplayInfoID)));outfits.set(Number(r.NpcModelID),slots);}
 const unresolved=new Set();
 function part(item,index,slot,race=0,sex=2,side=-1){
  const resource=Number(item?.['ModelResourcesID_'+index]);if(!resource)return null;
  const candidates=(resources.get(resource)??[]).filter(file=>{
   const c=components.get(file);return !c||((Number(c.RaceID)===0||Number(c.RaceID)===race)&&(Number(c.GenderIndex)===2||Number(c.GenderIndex)===sex)&&(Number(c.PositionIndex)===-1||Number(c.PositionIndex)===side));
  }).sort((a,b)=>a-b);
  const model=candidates[0],texture=textures.get(Number(item['ModelMaterialResourcesID_'+index]))||0;
  if(!model){unresolved.add('resource:'+resource+':'+race+':'+sex+':'+side);return null;}
  return {slot,model,texture,optionalAttachment:true};
 }
 function outfit(extra){
  const slots=outfits.get(Number(extra.ID))??new Map(),equipment=[],race=Number(extra.DisplayRaceID),sex=Number(extra.DisplaySexID);
  const helmet=part(slots.get(0),0,11,race,sex);if(helmet)equipment.push(helmet);
  for(const [index,slot]of [[0,6],[1,5]]){const shoulder=part(slots.get(1),index,slot,race,sex,index);if(shoulder)equipment.push(shoulder);}
  const value=(slot,group)=>Number(slots.get(slot)?.['GeosetGroup_'+group])||0;
  return {equipment,helmet:Boolean(helmet),bodyGeosets:[401+value(8,0),501+value(6,0),702,801+(value(3,0)||value(2,0)),901+value(5,1),1201+value(9,0),1301+(value(3,2)||value(5,2)),1501]};
 }
 function hands(ids){
  const result=[];
  ids.forEach((id,index)=>{
   if(!id||index===2&&(ids[0]||ids[1]))return;
   const item=items.get(id),display=displays.get(itemDisplays.get(id));
   if(!display){unresolved.add('item:'+id);return;}
   const shield=Number(item?.InventoryType)===14;
   const slot=shield?0:index===1?2:index===2&&Number(item?.SubclassID)===2?2:1;
   const mesh=part(display,0,slot);if(mesh)result.push(mesh);
  });return result;
 }
 return {outfit,hands,unresolved};
}
