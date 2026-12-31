/** Stable per-tree variation, independent of tile, LOD and asset readiness. */
export const TREE_VARIANTS=3;
export function treeHash(x,z,salt=0){
  let n=Math.imul(Math.round(x*13),73856093)^Math.imul(Math.round(z*13),19349663)^Math.imul(salt+1,0x85ebca6b);
  n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/4294967296;
}
export function treeVariation(x,z,meta={},shrub=false){
  const heightKnown=meta?.heightKnown??(meta?.mapped&&!meta?.individual&&!meta?.orchard);
  return {
    variant:shrub?0:Math.min(TREE_VARIANTS-1,Math.floor(treeHash(x,z,11)*TREE_VARIANTS)),
    yaw:treeHash(x,z,23)*Math.PI*2,
    heightFactor:heightKnown?1:1+(treeHash(x,z,37)-.5)*(meta?.orchard ? .24 : .42),
    widthFactor:meta?.crown>0?1:.80+.40*treeHash(x,z,53)
  };
}
// Inferred rows only: slightly irregular spacing and a small cross-row
// offset, seeded at the original surveyed way station / parcel grid site.
export function jitterTreeRow(x,z,angle,spacing,across=spacing,salt=0){
  const along=(treeHash(x,z,101+salt)-.5)*Math.min(2.4,spacing*.28);
  const lateral=(treeHash(x,z,251+salt)-.5)*Math.min(1.0,across*.13);
  const c=Math.cos(angle),s=Math.sin(angle);
  return [x+c*along-s*lateral,z+s*along+c*lateral];
}
