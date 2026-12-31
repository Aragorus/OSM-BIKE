import {speciesCatalog,grassPresets,nativeCountries} from '../.local/proctree-kit/package/src/index.js';
import {writeFileSync} from 'node:fs';
const grass=speciesCatalog.filter(s=>s.kind==='grass').map(({name,botanicalName,height,regions,habitats,tags,traits})=>({name,botanicalName,height,regions,habitats,tags,traits,nativeCountries:nativeCountries(botanicalName)}));
writeFileSync(new URL('../public/proctree-grass-catalog.js',import.meta.url),'// Generated from ProcThreeTree, MIT; see assets/proctree/LICENSE.\nexport const grassCatalog='+JSON.stringify(grass)+';\nexport const grassPresets='+JSON.stringify(grassPresets)+';\n');
const woody=Object.fromEntries(speciesCatalog.filter(s=>['tree','shrub','scrub'].includes(s.kind)).map(({name,botanicalName,height,kind,traits})=>[name,{height,kind,traits,nativeCountries:nativeCountries(botanicalName)}]));
writeFileSync(new URL('../public/proctree-species-metadata.js',import.meta.url),'// ProcThreeTree catalog metadata, MIT; see assets/proctree/LICENSE.\nexport const woodyMetadata='+JSON.stringify(woody)+';\n');
console.log(grass.length+' grass species; '+Object.keys(grassPresets).length+' ground presets');
