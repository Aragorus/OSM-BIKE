import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
await build({entryPoints:[resolve(root,'scripts/proctree-worker-entry.mjs')],outfile:resolve(root,'public/proctree-bake-worker.js'),bundle:true,minify:true,format:'esm',platform:'browser',target:'es2022',legalComments:'inline',logLevel:'info'});
