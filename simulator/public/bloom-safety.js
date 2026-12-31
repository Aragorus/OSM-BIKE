// Keep a bad HDR sample from contaminating every progressively blurred mip.
// 64 is well above display white and safely below half-float overflow.
export const BLOOM_SAFETY_GLSL=`
float finiteBloomChannel(float value){
 if(!(value>=0.0))return 0.0;
 return min(value,64.0);
}
vec3 finiteBloomLight(vec3 value){
 return vec3(finiteBloomChannel(value.r),finiteBloomChannel(value.g),finiteBloomChannel(value.b));
}
`;
export function guardBloomPass(pass){
 const extraction=pass.materialHighPassFilter;
 extraction.fragmentShader=BLOOM_SAFETY_GLSL+extraction.fragmentShader.replace(
  'vec4 texel = texture2D( tDiffuse, vUv );',
  'vec4 texel = texture2D( tDiffuse, vUv ); texel.rgb=finiteBloomLight(texel.rgb); texel.a=1.0;'
 );
 for(const material of pass.separableBlurMaterials){
  material.fragmentShader=BLOOM_SAFETY_GLSL+material.fragmentShader.replace(
   /texture2D\( colorTexture, ([^;]+?) \)\.rgb/g,
   'finiteBloomLight(texture2D( colorTexture, $1 ).rgb)'
  );
 }
 pass.compositeMaterial.fragmentShader=BLOOM_SAFETY_GLSL+pass.compositeMaterial.fragmentShader.replace(
  /texture2D\((blurTexture\d), vUv\)/g,
  'vec4(finiteBloomLight(texture2D($1, vUv).rgb),1.0)'
 );
}
