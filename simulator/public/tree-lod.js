// Distances in metres, measured horizontally from the camera to each root.
// Both draws share the same transition and dither, in opposite directions.
export const treeBand=Object.freeze([138,150,1250,1650]);
export const plantBand=k=>k===5?[68,98,250,400]:k===2||k===8||k===13?[36,58,195,310]:treeBand;
export const forestRange=treeBand[3];
export const refreshStep=4;
const pad=refreshStep+2;

export function treeRanges([start,end,,limit]){
  return {nearOnly:(start-pad)**2,farOnly:(end+pad)**2,shadowSplit:((start+end)/2)**2,limit:(limit+8)**2};
}

export const treeFadeVertex=`
  float treeDistance=length((modelMatrix*instanceMatrix[3]).xz-cameraPosition.xz)*.9144;
  vLeaves.x=smoothstep(uFoliageBand.x,uFoliageBand.y,treeDistance);
  vLeaves.y=1.-smoothstep(uFoliageBand.z,uFoliageBand.w,treeDistance);
`;
export function treeDither(near){
  return `
    #include <alphatest_fragment>
    float pattern=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    if(pattern>=vLeaves.y || pattern ${near?'<':'>='} vLeaves.x)discard;
  `;
}

// Instance X and Z contain perpendicular yaw axes and independent scales.
// Set the local vertex before Three projects it so lighting, fog and shadow
// lookup use the same world point as the visible leaf. A depth pass uses
// the light's view matrix, independent of the rider's viewing direction.
export const faceTree=`
  #include <begin_vertex>
  vec2 treeRight=normalize(vec2(viewMatrix[0].x,viewMatrix[2].x)+vec2(.000001,0.));
  vec2 axisX=instanceMatrix[0].xz,axisZ=instanceMatrix[2].xz;
  float treeWidth=position.x*length(axisX);
  transformed.x=treeWidth*dot(treeRight,axisX)/max(dot(axisX,axisX),.000001);
  transformed.z=treeWidth*dot(treeRight,axisZ)/max(dot(axisZ,axisZ),.000001);
`;
