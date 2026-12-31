// Voluntary cumulative material migration test. Normal rides are untouched.
export const MATERIAL_STAGES=Object.freeze([
 'Stock lighting + vertex-colour terrain', 'Rider skin and clothing', 'Native sky', 'Height-dependent fog',
 'Single ground atlas sample', 'Land-cover and rock blending', 'Satellite colour and vista blend', 'Road wear and surface materials',
 'Terrain PBR normals and roughness', 'Distant horizon material', 'Grass material (CPU placement)', 'Trees and impostors (CPU placement)',
 'Native water', 'GPU terrain / road geometry', 'GPU grass placement', 'GPU tree placement and culling', 'Full pipeline / shadow verification'
]);
export function materialStageConfig(params=new URLSearchParams()){
 const raw=params.get('materialStage'),stage=raw!==null&&/^\d+$/.test(raw)&&+raw<MATERIAL_STAGES.length?+raw:null;
 return {stage,active:stage!==null,has:step=>stage===null||stage>=step};
}
export const materialLab=materialStageConfig(typeof location==='undefined'?new URLSearchParams():new URLSearchParams(location.search));
