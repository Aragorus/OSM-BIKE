// Metadata only. FileDataIDs from the community listfile, material slots in M2 order.
export const retailBuild="12.1.7.71368";
export const retailModels={
  980743:{"name":"world/expansion06/doodads/aszuna/7az_rock_01.m2","skin":980744,"bounds":[-1.5415,-1.3631,-1.0792,1.5619,1.5504,1.403],"textures":[1098987],"materials":[{"flags":0,"blend":0}]},
  980745:{"name":"world/expansion06/doodads/aszuna/7az_rock_02.m2","skin":980746,"bounds":[-1.2541,-0.9732,-1.4598,1.137,1.4151,1.468],"textures":[1098987],"materials":[{"flags":0,"blend":0}]},
  983876:{"name":"world/expansion06/doodads/aszuna/7az_olivetree_c01.m2","skin":983877,"bounds":[-27.3011,-24.2391,-4.0322,23.6119,34.0793,40.2533],"textures":[1092602,1092601],"materials":[{"flags":68,"blend":1},{"flags":0,"blend":0},{"flags":8452,"blend":1}]},
  1006138:{"name":"world/expansion06/doodads/aszuna/7az_foresttree_c01.m2","skin":1006139,"bounds":[-9.7544,-9.1777,-1.9947,11.5318,11.3417,47.1161],"textures":[1006136,1006137],"materials":[{"flags":0,"blend":0},{"flags":4,"blend":1}]},
  1042640:{"name":"world/expansion06/doodads/aszuna/7az_foresttree_c02.m2","skin":1042720,"bounds":[-9.9556,-10.7633,-3.1122,11.7399,12.1276,48.498],"textures":[1006136,1112968],"materials":[{"flags":0,"blend":0},{"flags":4,"blend":1}]},
  1083619:{"name":"world/expansion06/doodads/aszuna/7az_sagebush_a01.m2","skin":1083646,"bounds":[-1.6822,-1.5878,-0.4004,1.8918,2.0856,2.1727],"textures":[1083645],"materials":[{"flags":4,"blend":1}]},
  1083620:{"name":"world/expansion06/doodads/aszuna/7az_sagebush_a02.m2","skin":1083647,"bounds":[-1.8207,-1.847,-0.3599,1.9423,2.0665,3.1392],"textures":[1083645],"materials":[{"flags":4,"blend":1}]},
  1087459:{"name":"world/expansion06/doodads/aszuna/7az_cypresstree_b01.m2","skin":1087476,"bounds":[-3.3865,-4.2851,-0.7619,4.0205,4.0453,28.7376],"textures":[1087475,1087474],"materials":[{"flags":0,"blend":0},{"flags":4,"blend":1}]},
  1087460:{"name":"world/expansion06/doodads/aszuna/7az_cypresstree_b02.m2","skin":1087477,"bounds":[-5.1613,-6.5177,-0.8335,6.6761,5.411,33.13],"textures":[1087475,1087474],"materials":[{"flags":0,"blend":0},{"flags":4,"blend":1}]},
  1093329:{"name":"world/expansion06/doodads/aszuna/7az_olivetree_b01.m2","skin":1093341,"bounds":[-17.8814,-14.5672,-2.7038,10.8634,12.1383,39.2473],"textures":[1092601,1092602],"materials":[{"flags":0,"blend":0},{"flags":68,"blend":1},{"flags":8452,"blend":1}]},
  1110150:{"name":"world/expansion06/doodads/aszuna/7az_dryshrub_b01.m2","skin":1110163,"bounds":[-2.4951,-2.6632,-0.578,2.5116,2.6498,3.0495],"textures":[1110162],"materials":[{"flags":4,"blend":1}]},
  1110151:{"name":"world/expansion06/doodads/aszuna/7az_dryshrub_b02.m2","skin":1110164,"bounds":[-2.0144,-2.1055,-0.5564,2.0599,2.0121,5.7276],"textures":[1110162],"materials":[{"flags":4,"blend":1}]},
  1119680:{"name":"world/expansion06/doodads/aszuna/7az_overgrownbush_a01.m2","skin":1119684,"bounds":[-2.86,-3.1823,-0.3743,3.8026,2.7483,3.3063],"textures":[1119683],"materials":[{"flags":4,"blend":1}]},
  1119857:{"name":"world/expansion06/doodads/aszuna/7az_forestrock_b02.m2","skin":1119896,"bounds":[-7.0624,-5.898,-0.2098,8.5204,4.9021,7.5387],"textures":[1119892],"materials":[{"flags":0,"blend":0}]},
  1119860:{"name":"world/expansion06/doodads/aszuna/7az_forestrock_b01.m2","skin":1119895,"bounds":[-1.9215,-2.9669,-1.1674,2.4295,4.0821,3.6613],"textures":[1119892],"materials":[{"flags":0,"blend":0}]},
  1120480:{"name":"world/expansion06/doodads/aszuna/7az_coastrock_b01.m2","skin":1120497,"bounds":[-9.0183,-7.2215,-12.9576,8.9607,6.4105,26.7562],"textures":[1089798,1089799],"materials":[{"flags":0,"blend":0}]},
  1120481:{"name":"world/expansion06/doodads/aszuna/7az_coastrock_b02.m2","skin":1120498,"bounds":[-13.3641,-10.573,-16.8986,13.9209,12.8908,25.2911],"textures":[1089798,1089799],"materials":[{"flags":0,"blend":0}]},
  1121470:{"name":"world/expansion06/doodads/aszuna/7az_orchardbush_b01.m2","skin":1121476,"bounds":[-2.3561,-1.9489,-0.6547,2.0356,2.1333,4.3268],"textures":[1121475],"materials":[{"flags":4,"blend":1}]},
};

// Keep retail assets isolated from the terrain build and its Classic cache.
export function registerRetail(manifest){
  for(const [id,model] of Object.entries(retailModels)){
    const rock=model.name.includes('rock');
    manifest.models[id]={...model,type:'m2',vegetation:!rock,rock};
    for(const file of [id,model.skin,...model.textures]){
      manifest.files[file]={retail:true,maxBytes:32*1024*1024};
    }
  }
  return manifest;
}
export function retailURL(id){
  return 'https://wago.tools/api/casc/'+Number(id)+'?version='+retailBuild;
}
