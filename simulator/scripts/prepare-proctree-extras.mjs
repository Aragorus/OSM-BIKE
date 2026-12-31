import {assetCatalog,nativeCountries} from '../.local/proctree-kit/package/src/index.js';
import {writeFileSync} from 'node:fs';
const extra=assetCatalog.filter(s=>!['tree','shrub','scrub','grass'].includes(s.kind)).map(({id,name,botanicalName,height,kind,regions,habitats,tags,traits})=>({id,name,botanicalName,height,kind,regions,habitats,tags,traits,nativeCountries:nativeCountries(botanicalName)}));
writeFileSync(new URL('../public/proctree-extra-catalog.js',import.meta.url),'// Generated from ProcThreeTree, MIT; assets/proctree/LICENSE\nexport const extraCatalog='+JSON.stringify(extra)+';\n');
console.log(extra.length+' extra species and scenery recipes');
