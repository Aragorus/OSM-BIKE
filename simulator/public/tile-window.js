export function worldTile(x,z,tileSize=1600/3){return{x:Math.floor(32-x/tileSize),y:Math.floor(32-z/tileSize)};}
export function tileWindow(index,center,radius=1){const out=[];for(let dx=-radius;dx<=radius;dx++)for(let dy=-radius;dy<=radius;dy++){const tile=index.get(`${center.x+dx}/${center.y+dy}`);if(tile)out.push(tile);}return out.sort((a,b)=>((a.x-center.x)**2+(a.y-center.y)**2)-((b.x-center.x)**2+(b.y-center.y)**2));}

export const MAX_TERRAIN_RADIUS=4;
export const TERRAIN_CAMERA_FAR=6400;
// Textured terrain reaches 9x9; nearby scenery keeps its existing 5x5 cap.
// Smaller settings retain a geometry buffer around their textured window.
export function streamWindows(index,center,radius=MAX_TERRAIN_RADIUS){
 return {ground:tileWindow(index,center,Math.min(MAX_TERRAIN_RADIUS,radius+1)),textures:tileWindow(index,center,radius),scenery:tileWindow(index,center,Math.min(2,radius))};
}
export const worldStreamRadius=drawDistance=>drawDistance===4?4*(1600/3)-10:460*drawDistance;
export function sceneryGroundReady(file,index,loaded,requireTexture=false){
  if(requireTexture&&file.texture&&!loaded.get(file.x+'/'+file.y)?.surface)return false;
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
    const key=(file.x+dx)+'/'+(file.y+dy);if(!index.has(key))continue;
    const tile=loaded.get(key);if(!tile||tile.fade.uniform.value<1)return false;
  }
  return true;
}
