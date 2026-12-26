import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const root='C:/Users/Moddy/immersive-g-clone';
const msgs=[
  {jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'v13-check',version:'1'}}},
  {jsonrpc:'2.0',method:'notifications/initialized'},
  {jsonrpc:'2.0',id:2,method:'tools/list'},
  {jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'studio_overview',arguments:{}}},
  {jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'inspirations_list',arguments:{status:'studio'}}},
  {jsonrpc:'2.0',id:5,method:'tools/call',params:{name:'inspirations_list',arguments:{id:'shader-lab-live'}}},
  {jsonrpc:'2.0',id:6,method:'tools/call',params:{name:'shader_list',arguments:{id:'silk-worm'}}},
  {jsonrpc:'2.0',id:7,method:'tools/call',params:{name:'fluid_presets',arguments:{}}},
  {jsonrpc:'2.0',id:8,method:'resources/list'},
  {jsonrpc:'2.0',id:9,method:'tools/call',params:{name:'inspirations_list',arguments:{q:'cursor recap'}}},
];
const r=spawnSync(process.execPath,[root+'/plugin/server.mjs'],{input:msgs.map(m=>JSON.stringify(m)).join('\n')+'\n',encoding:'utf8',maxBuffer:50*1024*1024});
if(r.status!==0) console.error('exit',r.status,r.stderr.slice(-1000));
const lines=(r.stdout||'').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l));
for(const m of lines){ if(m.id===2){ console.log('tools',m.result.tools.length,m.result.tools.map(t=>t.name).join(',')); } else if(m.id===8){ console.log('resources',m.result.resources.length,m.result.resources.filter(r=>/inspir|shader|fluid/.test(r.uri)).map(r=>r.uri).join(',')); } else if(m.result?.content){ const c=m.result.content[0]?.text||''; if(m.id===3){const o=JSON.parse(c);console.log('overview',o.version,JSON.stringify(o.counts));} else if(m.id===4){const o=JSON.parse(c);console.log('insp studio',o.total,o.shown,o.patterns[0].id);} else if(m.id===5){const o=JSON.parse(c);console.log('insp detail',o.title,o.evidence?.length,o.evidence?.[0]?.kind);} else if(m.id===6){const o=JSON.parse(c);console.log('shader',o.id,o.code?.startsWith('#version 300 es'),o.code?.length);} else if(m.id===7){const o=JSON.parse(c);console.log('fluid',o.presets.length,o.palettes.length,o.presets[0].settings);} else if(m.id===9){const o=JSON.parse(c);console.log('search',o.shown,o.patterns.map(p=>p.id));} } else if(m.error) console.log('ERR',m.id,m.error); }
if(lines.some(m=>m.id>=3&&m.result?.isError)) console.log('TOOL_IS_ERROR_PRESENT');