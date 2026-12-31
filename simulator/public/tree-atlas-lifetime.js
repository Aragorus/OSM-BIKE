/** Retire every material that references this evicted HD atlas, including
 * native GPU-suffixed cache keys. Dispose materials before the texture. */
export function evictHighTreeAtlas(record){
  if(record.highUsers||!record.fullTexture)return false;
  for(const [key,material] of record.materials){
    if(key.endsWith('/true')||key.endsWith('/true/gpu')){
      material.dispose();record.materials.delete(key);
    }
  }
  record.fullTexture.dispose();record.fullTexture=null;
  return true;
}
