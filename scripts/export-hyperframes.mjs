import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {createRequire} from 'node:module';import {join,resolve} from 'node:path';import {toHyperframes} from '../engines/hyperframesExport.mjs';
const [input,output]=process.argv.slice(2);if(!input||!output)throw Error('Usage: npm run export:hyperframes -- input.json new-directory');
const html=toHyperframes(JSON.parse(await readFile(input,'utf8')));const gsap=createRequire(import.meta.url).resolve('gsap/dist/gsap.min.js');const dir=resolve(output);await mkdir(dir);await copyFile(gsap,join(dir,'gsap.min.js'));await writeFile(join(dir,'index.html'),html,{flag:'wx'});console.log(`HyperFrames project exported to ${dir}. Run HyperFrames CLI in that directory.`);
