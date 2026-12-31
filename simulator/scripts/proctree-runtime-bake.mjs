import {usesLeafClusters} from './proctree-leaf-clusters.mjs';
import {TREE_VARIANTS} from '../public/tree-variation.js';
import {createProcBaker} from './proctree-bake-core.mjs';
import {rules} from '../.local/proctree-kit/package/src/rules.js';
import {ThreeJSTreeGen} from '../.local/proctree-kit/package/src/tree.js';
import {createMeshLOD} from '../.local/proctree-kit/package/src/lod.js';
import {speciesCatalog,assetCatalog} from '../.local/proctree-kit/package/src/catalog.js';
const baker=createProcBaker({rules,ThreeJSTreeGen,createMeshLOD});
const all=new Map(assetCatalog.map(s=>[s.name,s]));
const species=new Map(speciesCatalog.filter(s=>['tree','shrub','scrub'].includes(s.kind)).map(s=>[s.name,s]));
// Bump whenever the generator, seed, texture dimensions or bake settings change.
export const BAKE_VERSION='proctree-2.24.0-bake-2';
export const treeLeafClusterRevision=name=>species.get(name)?.kind==='tree'&&usesLeafClusters(name,rules({species:name}));
// Original starter assets used slightly higher geometry budgets. Preserve those
// recipes; subsequent catalog species used the full-catalog budgets.
const starterNames=new Set('Norway Spruce|European Silver Fir|Douglas Fir|White Spruce|English Oak|European Beech|Golden Ash|White Oak|Red Maple|Japanese Maple|Red Beech|Common Hazel|Common Heather|Rosemary|Mediterranean Olive|Canary Island Date Palm|Date Palm|Italian Stone Pine|Italian Cypress|Holm Oak|Flat-top Acacia|River Red Gum|Indian Banyan|Kapok|African Baobab|Scots Pine|Mountain Pine|Japanese Black Pine|Red Pine|Creeping Juniper|Mountain Birch|Silver Birch|California Fan Palm|Coconut Palm|Lombardy|White Poplar|White Willow|Weeping Willow|Black Willow|Apple Tree|Almond Tree|Pear Tree|Peach Tree|Lemon Tree|European Larch|Japanese Larch'.split('|'));
export function bakeSpecies(name,variant=0,atlasSize=128,detail=false){
  const s=species.get(name);if(!s)throw Error('Unknown ProcThreeTree species: '+name);
  if(!Number.isInteger(variant)||variant<0||variant>=TREE_VARIANTS)throw Error('Invalid tree variant');
  if(![128,256,512].includes(atlasSize))throw Error('Invalid impostor resolution');
  return baker.generate(name,{atlasSize,shrub:s.kind!=='tree',starter:starterNames.has(name),fullShape:s.kind!=='tree'||name==='Mountain Birch',seed:variant+1,singleLOD:true,shadowDepth:true,detail});
}

// Upgrade only the geometry pack; preserve the cached 512px atlas, seed and depth.
export function bakeSpeciesMeshes(name,variant=0){
  const s=species.get(name);if(!s||!Number.isInteger(variant)||variant<0||variant>=TREE_VARIANTS)throw Error('Invalid tree mesh recipe');
  return baker.generateMeshes(name,variant+1,s.kind!=='tree'||name==='Mountain Birch',starterNames.has(name),s.kind!=='tree');
}
// Upgrade only the missing 128px depth channel of existing cached trees.
// Same seed and normalized bounds; do not regenerate their colour or mesh.
export function bakeSpeciesDepth(name,variant=0){
  const s=species.get(name);if(!s||!Number.isInteger(variant)||variant<0||variant>=TREE_VARIANTS)throw Error('Invalid tree depth recipe');
  return baker.generateShadowDepth(name,variant+1,s.kind!=='tree'||name==='Mountain Birch');
}

// Compact the previous 3-LOD entry without re-baking its identical base seed.
export function compactTreeAsset(asset){
  if(!asset||!Array.isArray(asset.triangles))return null;
  if(asset.triangles.length<=1)return asset;
  if(asset.triangles.length!==3||!(asset.model instanceof ArrayBuffer)||asset.model.byteLength<28)return null;
  const old=new DataView(asset.model),n=old.getUint32(4,true),indices=old.getUint32(8,true);
  const bytes=n*36+indices*4;
  if(old.getUint32(0,true)!==3||!n||!indices||indices/3!==asset.triangles[0]||28+bytes>asset.model.byteLength)return null;
  const model=new ArrayBuffer(12+bytes),view=new DataView(model);
  view.setUint32(0,1,true);view.setUint32(4,n,true);view.setUint32(8,indices,true);
  new Uint8Array(model,12).set(new Uint8Array(asset.model,28,bytes));
  return {...asset,model,triangles:[asset.triangles[0]]};
}

// The extra recipes share the same deterministic generator and CPU rasterizer.
export function bakeExtra(name,mode='panel'){
  const s=all.get(name);if(!s)throw Error('Unknown ProcThreeTree asset: '+name);
  if(!['panel','crop','crop-plant','crop-bundle','prop'].includes(mode))throw Error('Invalid asset mode');
  const tree=baker.make(name,1,true);
  try{
    const shape=baker.shape(tree),N=128;
    if(mode==='prop'){
      const lod=createMeshLOD(tree,.001);
      try{
        const model=baker.packGeometry(lod,shape);
        // Keep only one simplified mesh and its bark/leaf layers for nearby
        // small solid objects; large recipes can fall back to a card.
        if(model.triangles<=6000){
          const rgba=new Uint8Array(N*N*4*2);
          tree.children.slice(0,2).forEach((m,i)=>rgba.set(baker.fromTexture(m),i*N*N*4));
          return {rgba:rgba.buffer,model:baker.packModels([model]),radius:shape.radius,width:shape.width,triangles:[model.triangles],mode:'prop'};
        }
      }finally{lod.dispose();}
    }
    const aspect=Math.max(.15,Math.min(5,shape.width/1.05)),rgba=baker.bake(tree,shape,0,0,N,{w:aspect*1.05,h:1.05});
    if(mode==='crop-bundle'){
      // Short clump with open ends, never wrap a plant across the texture
      // border. Several genuine angular views break up the cutout silhouette.
      const narrow=/wheat|barley|oats|rye|millet|rice|flax|sorghum/i.test(name),count=narrow?7:3;
      const panel=new Uint8Array(rgba.length);
      for(let i=0;i<count;i++){
        const img=baker.bake(tree,shape,(i+1)*2.399963,0,N,{w:aspect*1.05,h:1.05});
        const w=Math.min(N-12,Math.max(9,Math.round(N/count*(narrow?1.5:1.2)))),h=Math.round(N*(.87+.12*Math.cos((i+1)*17)));
        const ox=Math.round(6+(i+.5)*(N-12)/count-w/2+2*Math.sin(i*19));
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
          const px=ox+x;if(px<4||px>=N-4)continue;
          const from=4*(Math.floor(y*N/h)*N+Math.floor(x*N/w));if(!img[from+3])continue;
          panel.set(img.subarray(from,from+4),4*(y*N+px));
        }
      }
      return {rgba:panel.buffer,model:null,radius:shape.radius,width:aspect,triangles:[],mode};
    }
    if(mode==='crop'){
      // An entire repeating row strip, with individually offset plants.
      const narrow=/wheat|barley|oats|rye|millet|rice|flax|sorghum/i.test(name),count=narrow?7:/maize|sugarcane/i.test(name)?3:2;
      const panel=new Uint8Array(rgba.length);
      for(let i=0;i<count;i++){
        const img=baker.bake(tree,shape,(i+1)*2.399963,0,N,{w:aspect*1.05,h:1.05});
        const w=Math.min(N,Math.max(9,Math.round(N/count*(narrow?1.8:1.2)))),h=Math.round(N*(.92+.08*Math.cos(i*17))),ox=Math.round((i+.5)*N/count-w/2);
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
          const from=4*(Math.floor(y*N/h)*N+Math.floor(x*N/w));if(!img[from+3])continue;
          panel.set(img.subarray(from,from+4),4*(y*N+(ox+x+N)%N));
        }
      }
      return {rgba:panel.buffer,model:null,radius:shape.radius,width:aspect,triangles:[],mode:'crop'};
    }
    if(mode==='crop-plant')return {rgba:rgba.buffer,model:null,radius:shape.radius,width:aspect,triangles:[],mode};
    // Existing flora's texture array convention uses top-down image rows.
    const flip=new Uint8Array(rgba.length);
    for(let y=0;y<N;y++)flip.set(rgba.subarray(y*N*4,(y+1)*N*4),(N-1-y)*N*4);
    return {rgba:flip.buffer,model:null,radius:shape.radius,width:aspect,triangles:[],mode:'panel'};
  }finally{tree.dispose();}
}
