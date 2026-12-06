import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync,spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const fixture=process.argv.includes('--fixture');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'dsh-smoke-'));
const git=(...args)=>execFileSync('git',['-C',root,...args],{stdio:'pipe'});
const env={...process.env,DSH_MCP_ROOT:root};
git('init','-b','main');
fs.writeFileSync(path.join(root,'proof.txt'),'before\n');
git('add','proof.txt');
git('-c','user.name=Smoke','-c','user.email=smoke@example.invalid','commit','-m','fixture');
fs.mkdirSync(path.join(root,'.dsh-worker/specs'),{recursive:true});
fs.writeFileSync(path.join(root,'.dsh-worker/specs/test.md'),'Replace proof.txt with a single line: DSH_SMOKE_OK. Do not commit.');
if(fixture) {
  env.OPENCODE_GO_API_KEY='offline-fixture';
  env.DSH_EXECUTABLE=path.join(root,'fixture.mjs');
  fs.writeFileSync(env.DSH_EXECUTABLE,[
    "import fs from 'node:fs';",
    "if (!fs.readFileSync(0,'utf8').includes('DSH_SMOKE_OK')) process.exit(2);",
    "console.log(JSON.stringify({session_id:'smoke-session'}));",
    "if(process.argv.includes('--session-id')) await new Promise(r=>setTimeout(r,30000));",
    "fs.writeFileSync('proof.txt','DSH_SMOKE_OK\\n');"
  ].join('\n'));
}
const server=spawn(process.execPath,[fileURLToPath(new URL('server.mjs',import.meta.url))],{env,stdio:['pipe','pipe','inherit']});
const lines=createInterface({input:server.stdout})[Symbol.asyncIterator]();
let seq=0,active;
async function rpc(method,params) {
  const id=++seq;
  server.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
  const reply=JSON.parse((await lines.next()).value);
  assert.equal(reply.id,id);
  assert.ok(!reply.error);
  return reply.result;
}
async function call(name,args) {
  const result=await rpc('tools/call',{name,arguments:args});
  if(result.isError) throw Error(result.content[0].text);
  return JSON.parse(result.content[0].text);
}
try {
  await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'smoke',version:'1'}});
  server.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  assert.equal((await rpc('tools/list',{})).tools.length,3);
  const args={cwd:root,task_file:'.dsh-worker/specs/test.md',branch_name:'smoke/test'};
  await assert.rejects(call('dsh_start_task',{...args,branch_name:'main'}),/protected branch/);
  const begin=performance.now();
  const job=await call('dsh_start_task',args);
  active=job.job_id;
  const elapsed=Math.round(performance.now()-begin);
  assert.ok(elapsed<2000,'Start took '+elapsed+'ms');
  const limit=Date.now()+120000;
  let state;
  do {
    await new Promise(r=>setTimeout(r,200));
    state=await call('dsh_check_task',{job_id:active});
  } while(state.status==='running' && Date.now()<limit);
  assert.equal(state.status,'done',state.log_tail);
  assert.equal(state.exit_code,0);
  assert.ok(state.log_tail.length);
  assert.match(state.changed_files_summary,/proof\.txt/);
  assert.equal(fs.readFileSync(path.join(state.worktree,'proof.txt'),'utf8').trim(),'DSH_SMOKE_OK');
  assert.equal(fs.readFileSync(path.join(root,'proof.txt'),'utf8').trim(),'before');
  active=null;
  if(fixture) {
    assert.equal(state.session_id,'smoke-session');
    active=(await call('dsh_start_task',{...args,session_id:state.session_id})).job_id;
    assert.equal((await call('dsh_abort_task',{job_id:active})).status,'aborted');
    active=null;
  }
  console.log((fixture?'Offline fixture':'Real dsh')+' passed; start '+elapsed+' ms');
} finally {
  if(active) await call('dsh_abort_task',{job_id:active});
  server.stdin.end();
  fs.rmSync(root,{recursive:true,force:true,maxRetries:4,retryDelay:150});
}

