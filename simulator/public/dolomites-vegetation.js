// The fourth value in a scenery planting record identifies the plant type.
// The renderer inserts terrain elevation before the height at load time.
export const SCRUB=2;
export const MIN_TREE_METRES=8;
export function treeHeight(height){
  return Math.max(MIN_TREE_METRES,height);
}
