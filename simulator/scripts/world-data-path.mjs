import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
export function regionDataUrl(region){
 const root=process.env.WOW_BIKE_DATA_ROOT;
 return root?pathToFileURL(resolve(root,region)+sep):new URL('../public/data/'+region+'/',import.meta.url);
}
