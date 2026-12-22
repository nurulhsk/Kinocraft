import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateComposition} from './contract.mjs';
const [input,output]=process.argv.slice(2);
if(!input||!output||!output.toLowerCase().endsWith('.mp4'))throw Error('Usage: npm run render:graphics -- input.json output.mp4');
const spec=validateComposition(JSON.parse(await readFile(input,'utf8')));
const {bundle}=await import('@remotion/bundler');
const {selectComposition,renderMedia}=await import('@remotion/renderer');
const outDir=await mkdtemp(join(tmpdir(),'kinocraft-remotion-'));
try{const serveUrl=await bundle({entryPoint:fileURLToPath(new URL('./Root.tsx',import.meta.url)),outDir});const inputProps={spec};const composition=await selectComposition({serveUrl,id:'KinocraftGraphics',inputProps});await renderMedia({composition,serveUrl,inputProps,codec:'h264',outputLocation:resolve(output),concurrency:1});}finally{await rm(outDir,{recursive:true,force:true});}
