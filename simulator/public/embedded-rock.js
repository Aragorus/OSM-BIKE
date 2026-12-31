// Bury a scattered rock to the midpoint of its actual vertical bounds.
// Handles off-centre pivots and normalized procedural meshes without changing
// horizontal size, collision behavior or the terrain elevation.
export function embeddedRockBase(terrainY,minY,maxY,scale){
 return terrainY-(minY+(maxY-minY)*.50)*scale;
}
