// The renderer has a small set of shared growth forms. Match the most
// specific available OSM label first. Keep the older placement categories
// for the streamed-model comparison and for non-rendering consumers.
export const speciesName=t=>t?.species||t?.taxon||t?.['species:en']||t?.genus||t?.produce||t?.crop;
// Modern OSM leaf_type, plus the older wood and forest_type encodings.
// Leaf cycle is not leaf shape: larch is a deciduous conifer.
export function forestLeafType(t={}){
  const map={needleleaved:'needleleaved',needleleaf:'needleleaved',conifer:'needleleaved',coniferous:'needleleaved',broadleaved:'broadleaved',broadleaf:'broadleaved',deciduous:'broadleaved',mixed:'mixed',palm:'palm'};
  for(const key of ['leaf_type','wood','forest_type','subclass']){
    const value=String(t?.[key]??'').trim().toLowerCase();
    if(map[value])return map[value];
  }
}
export const coniferForm=k=>[0,6,7,12,13,21].includes(k);
export const broadleafForm=k=>[1,3,9,10,11,14,17,18,19,20].includes(k);

const forms=[
  [/\b(olea|olives?|olivos?|olivera|olivier)\b/,3],
  [/\b(washingtonia|chamaerops|trachycarpus|sabal|livistona|fan palm)\b/,15],
  [/\b(cocos|coconut)\b/,16],
  [/\b(phoenix|arecaceae|palm|palms|palmera|date palm)\b/,4],
  [/\b(cupressus|cypress|cipres)\b/,7],
  [/\b(pinus pinea|stone pine|umbrella pine|pino pinonero|pi pinyer)\b/,6],
  [/\b(pinus|pine|pino|cedrus|cedar)\b/,12],
  [/\b(picea|abies|spruce|fir|pseudotsuga|tsuga|taxus|yew|sequoia|sequoiadendron|metasequoia|cryptomeria|podocarpus|araucaria)\b/,0],
  [/\b(larix|larch)\b/,21],
  [/\b(quercus (ilex|suber|coccifera)|holm oak|cork oak|encina|alzina|evergreen oak)\b/,9],
  [/\b(quercus|platanus|acer|fagus|tilia|ulmus|fraxinus|aesculus|oak|plane|maple|beech|linden|elm|ash)\b/,1],
  [/\b(betula|birch)\b/,14],
  [/\b(acacia|vachellia|senegalia)\b/,10],
  [/\b(populus|poplar)\b/,17],
  [/\b(salix|willow)\b/,18],
  [/\b(eucalyptus|corymbia|eucalypt)\b/,19],
  [/\b(prunus|citrus|malus|pyrus|ficus carica|almonds?|apples?|oranges?|lemons?|cherr(y|ies)|pears?|figs?)\b/,20],
  [/\b(juniperus|juniper)\b/,13]
];
export function speciesForm(label){
  if(!label)return undefined;
  const name=String(label).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('_',' ').toLowerCase();
  return forms.find(([pattern])=>pattern.test(name))?.[1];
}
export const isPalm=k=>k===4||k===15||k===16;
export function sourceKind(form){
  if(form===undefined)return undefined;
  if(isPalm(form))return 4;
  if(form===3||form===7)return form;
  return [0,6,12,13,21].includes(form)?0:1;
}
