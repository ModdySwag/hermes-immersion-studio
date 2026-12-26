// Regression: deploy_build default is an asset-driven one-shot loader; demo must be explicit.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE=path.dirname(fileURLToPath(import.meta.url)); const ROOT=path.resolve(HERE,'../..');
const msgs=[
 {jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'loader-regression',version:'1'}}},
 {jsonrpc:'2.0',method:'notifications/initialized'},
 {jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'deploy_build',arguments:{out:'_rig/loader-regression-default',title:'Loader default test',effects:['relief-wall','bloom-split','loader-bar']}}},
 {jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'deploy_build',arguments:{out:'_rig/loader-regression-demo',title:'Loader demo test',effects:['relief-wall','bloom-split','loader-bar'],loader:'demo'}}},
];
const r=spawnSync(process.execPath,[path.join(ROOT,'plugin/server.mjs')],{input:msgs.map(m=>JSON.stringify(m)).join('\n')+'\n',encoding:'utf8',maxBuffer:16*1024*1024,timeout:120000});
let pass=0,fail=0; const check=(n,ok,d='')=>{ok?pass++:fail++;console.log((ok?'PASS ':'FAIL ')+n+' — '+d);};
if(r.status!==0){ console.error('server exited',r.status,r.stderr.slice(-600)); process.exit(1); }
const responses=(r.stdout||'').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l));
for(const id of [2,3]){ const m=responses.find(x=>x.id===id); check('deploy_build response '+id,!!m&&!m.error&&!m.result?.isError,m?.result?.content?.[0]?.text?.split('\n')[0]||m?.error?.message||'missing'); }
const srcDefault=fs.readFileSync(path.join(ROOT,'_rig/loader-regression-default/src/scene.js'),'utf8');
const srcDemo=fs.readFileSync(path.join(ROOT,'_rig/loader-regression-demo/src/scene.js'),'utf8');
check('deploy_build default wires asset-driven loader',srcDefault.includes('DefaultLoadingManager.onProgress')&&srcDefault.includes('load.done()')&&!srcDefault.includes('autoplay: true, loop: true'),'asset path');
check('deploy_build explicit demo keeps looping showcase',srcDemo.includes('autoplay: true, loop: true')&&!srcDemo.includes('DefaultLoadingManager.onProgress'),'demo path');
console.log('SUMMARY',pass,'/',pass+fail); process.exit(fail?1:0);