// A start pin does not require a recognised road. The streamed world supplies
// the final floor; nearby graph samples only provide an initial height hint.
export function mapStartSelection(graph,x,z,terrainHeight=null){
  if(![x,z].every(Number.isFinite)||Math.abs(x)>=18000||Math.abs(z)>=18000)throw Error('Choose a point on the map.');
  let height=0,heading=0;
  try{const nearest=graph.nearestRoad(x,z,{maxDistance:Infinity}),edge=graph.data.edges[nearest.index],a=edge[2][nearest.i-1],b=edge[2][nearest.i];height=nearest.point[1];heading=Math.atan2(-(b[0]-a[0]),-(b[2]-a[2]));}catch{}
  return{mapId:graph.data.mapId,location:'road-map-'+graph.data.mapId,spawn:[0,x,terrainHeight??height,z,heading]};
}
