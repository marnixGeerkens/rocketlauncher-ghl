#!/usr/bin/env node
import { Command } from 'commander';
import { existsSync, readFileSync, writeFileSync, mkdirSync, openSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
const dir=join(homedir(),'.rlu-ghl','agent'), stateFile=join(dir,'daemon.json');
async function call(path,args,timeout=180000) {
  if(!existsSync(stateFile))throw new Error('Agent is not running. Run: node bin/ghl-agent.mjs start');
  const state=JSON.parse(readFileSync(stateFile,'utf8'));
  const res=await fetch(state.url+path,{method:args===undefined?'GET':'POST',headers:{Authorization:`Bearer ${state.token}`,'Content-Type':'application/json'},body:args===undefined?undefined:JSON.stringify(args),signal:AbortSignal.timeout(timeout)});
  const data=await res.json();if(!res.ok)throw new Error(data.error||`HTTP ${res.status}`);return data;
}
const out=x=>console.log(JSON.stringify(x,null,2));
const p=new Command().name('ghl-agent').description('Personal fast GHL inspector: CLI + persistent browser + optional Cerebras');
p.command('serve').option('--headed').option('--demo').option('--account <name>','saved GHL account','default').option('--location <id>').option('--port <port>','loopback port','4318').option('--cdp <url>').option('--model <id>').action(async o=>{const {serve}=await import('../scripts/ghl-agent/server.mjs');await serve({...o,headed:o.headed||o.demo});});
p.command('start').option('--headed').option('--demo').action(async o=>{
  try {const s=await call('/status',undefined,1000);out(s);return;}catch{}
  mkdirSync(dir,{recursive:true});const log=openSync(join(dir,'daemon.log'),'a');
  const child=spawn(process.execPath,[fileURLToPath(import.meta.url),'serve',...(o.headed?['--headed']:[]),...(o.demo?['--demo']:[])],{cwd:join(dirname(fileURLToPath(import.meta.url)),'..'),detached:true,windowsHide:true,stdio:['ignore',log,log]});child.unref();
  for(let i=0;i<60;i++){try{out(await call('/status',undefined,1000));return;}catch{await new Promise(r=>setTimeout(r,250));}}
  throw new Error('Agent did not start; inspect ~/.rlu-ghl/agent/daemon.log');
});
p.command('status').action(async()=>out(await call('/status')));
p.command('stop').action(async()=>{
  const result=await call('/stop',{});
  for(let i=0;i<40&&existsSync(stateFile);i++)await new Promise(r=>setTimeout(r,100));
  if(existsSync(stateFile))throw new Error('Shutdown still in progress; wait before starting again');
  out(result);
});
p.command('models').action(async()=>out(await call('/models',{})));
p.command('build <file>').option('--dry-run').option('--yes').action(async(file,o)=>out(await call('/workflow/build',{plan:JSON.parse(readFileSync(file,'utf8')),dryRun:!!o.dryRun,yes:!!o.yes})));
p.command('run <task>').option('--mode <mode>','fast or actor','fast').option('--max-steps <n>','actor step limit','10').action(async(task,o)=>out(await call('/agent/run',{task,mode:o.mode,maxSteps:Number(o.maxSteps)})));
p.command('observe').action(async()=>out(await call('/browser/observe',{})));
p.command('screenshot').action(async()=>out(await call('/browser/screenshot',{})));
p.command('visual <mode>').option('--duration <ms>','pointer movement duration','400').action(async(mode,o)=>{if(!['on','off'].includes(mode))throw new Error('Use visual on or visual off');out(await call('/browser/visual',{enabled:mode==='on',duration:Number(o.duration)}));});
p.command('action <json>').action(async json=>out(await call('/browser/action',JSON.parse(json))));
p.command('bench <task>').option('--runs <n>','repeat count','3').option('--mode <mode>','fast or actor','fast').action(async(task,o)=>{
  const runs=[];for(let i=0;i<Math.min(20,Math.max(1,Number(o.runs)));i++){
    const t=performance.now();try{const r=await call('/agent/run',{task,mode:o.mode});runs.push({success:true,...r.metrics,trace:r.trace});}catch(e){runs.push({success:false,total_ms:performance.now()-t,error:e.message});}
  }
  const times=runs.filter(r=>r.success).map(r=>r.total_ms).sort((a,b)=>a-b);
  const report={timestamp:new Date().toISOString(),mode:o.mode,runs,success_rate:runs.filter(r=>r.success).length/runs.length,p50_ms:times[Math.ceil(times.length*.5)-1]??null,p95_ms:times[Math.ceil(times.length*.95)-1]??null};
  const path=join(dir,`benchmark-${Date.now()}.json`);writeFileSync(path,JSON.stringify(report,null,2));out({...report,path});
});
p.parseAsync().catch(e=>{console.error(e.message);process.exitCode=1;});
