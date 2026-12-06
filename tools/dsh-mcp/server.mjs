import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID, createHash } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { promote, captureWorktreeHash } from '../dsh-gate/lib.mjs';

const self = fileURLToPath(import.meta.url);
const root = fs.realpathSync(process.env.DSH_MCP_ROOT || path.resolve(path.dirname(self), '../..'));
const team = path.join(root, '.dsh-worker');
const jobs = path.join(team, 'jobs');
const win = process.platform === 'win32';
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], {
  encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore','pipe','pipe']
}).trim();
function assert(ok, message) { if (!ok) throw Error(message); }
function filename(id) {
  assert(/^[0-9a-f-]{36}$/.test(id), 'Invalid job ID');
  return path.join(jobs, id + '.json');
}
function save(job) {
  const dest = filename(job.job_id);
  const temp = dest + '.' + randomUUID();
  fs.writeFileSync(temp, JSON.stringify(job), {mode: 0o600});
  fs.renameSync(temp, dest);
}
function read(id) { return JSON.parse(fs.readFileSync(filename(id), 'utf8')); }
function cli() {
  if (process.env.DSH_EXECUTABLE) {
    const exe = fs.realpathSync(process.env.DSH_EXECUTABLE);
    return /\.m?js$/i.test(exe) ? [process.execPath, exe] : [exe];
  }
  if (win && process.env.LOCALAPPDATA) {
    const dir = path.join(process.env.LOCALAPPDATA,'Programs','DeepSeek Harness');
    const exe = path.join(dir,'DeepSeek Harness.exe');
    if (fs.existsSync(exe)) return [exe,'--expose-internals',path.join(dir,'resources','app.asar','dsh','node_modules','@deepseek-ai','dsh-desktop-host','lib','cli.js')];
  }
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    const exe = path.join(dir, win ? 'dsh.exe' : 'dsh');
    if (fs.existsSync(exe)) return [exe];
  }
  throw Error('dsh CLI unavailable; configure DSH_EXECUTABLE with an absolute executable path');
}
function workerEnv() {
  const env = {...process.env};
  if (!env.OPENCODE_GO_API_KEY) {
    const data = env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
    const store = path.join(data, 'opencode', 'auth.json');
    if (fs.existsSync(store)) {
      const entry = JSON.parse(fs.readFileSync(store, 'utf8'))['opencode-go'];
      if (entry?.type === 'api' && typeof entry.key === 'string') env.OPENCODE_GO_API_KEY = entry.key;
    }
  }
  return env;
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function supervise(id) {
  const job = read(id);
  let timer, child, aborted = false;
  const log = fs.openSync(job.log,'a',0o600);
  try {
    assert(git(job.worktree,'branch','--show-current') === job.branch, 'Unexpected worker branch');
    const [exe,...prefix] = cli();
    const args = [...prefix,'--profile','headless','--patch',path.join(path.dirname(self),'opencode-go.yml'),'--json','--permission-mode','workspace-write'];
    if (job.session_id) args.push('--session-id',job.session_id);
    child = spawn(exe,[...args,'-'],{cwd:job.worktree,windowsHide:true,detached:!win,
      env:{...workerEnv(),...(prefix.includes('--expose-internals') ? {ELECTRON_RUN_AS_NODE:'1'} : {})},stdio:['pipe','pipe',log]});
    const finished = once(child,'close');
    await once(child,'spawn');
    job.pid = child.pid;
    save(job);
    process.send({pid:child.pid});
    process.disconnect();
    const parsed = createInterface({input:child.stdout});
    parsed.on('line',line=>{
      fs.writeSync(log,line+'\n');
      try {
        const event = JSON.parse(line);
        const session = event.session_id ?? event.sessionId ?? event.session?.id;
        if (typeof session === 'string' && !job.session_id) { job.session_id=session; save(job); }
      } catch {}
    });
    child.stdin.on('error',()=>{});
    child.stdin.end(job.spec);
    timer = setInterval(()=>{
      if (!fs.existsSync(filename(id)+'.abort') || child.exitCode !== null || aborted) return;
      try {
        if (win) execFileSync('taskkill',['/T','/F','/PID',String(child.pid)],{windowsHide:true,stdio:'ignore'});
        else process.kill(-child.pid,'SIGKILL');
        aborted=true;
      } catch {}
    },100);
    const [code] = await finished;
    job.exit_code = code;
    job.status = aborted ? 'aborted' : code === 0 ? 'done' : 'failed';
  } catch (error) {
    job.status='failed';
    fs.writeSync(log,String(error.message)+'\n');
    if (process.connected) process.send({error:error.message});
  } finally {
    clearInterval(timer);
    if (job.status==='done') {
      try { job.content_sha256=captureWorktreeHash(job.worktree); }
      catch (error) { fs.writeSync(log,'content hash failed: '+error.message+'\n'); }
    }
    job.ended_at=new Date().toISOString();
    save(job);
    fs.closeSync(log);
    fs.rmSync(job.lock,{force:true});
  }
}
async function start({task_file,cwd,branch_name:branch,session_id=null}) {
  assert(fs.realpathSync(cwd) === root,'cwd must be the configured repository root');
  assert(typeof branch === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_./-]*$/.test(branch) && !/^(main|master)$/i.test(branch),'Invalid or protected branch');
  git(root,'check-ref-format','--branch',branch);
  const specPath=fs.realpathSync(path.resolve(root,task_file));
  const rel=path.relative(path.join(team,'specs'),specPath);
  assert(rel && !rel.startsWith('..') && !path.isAbsolute(rel) && rel.endsWith('.md'),'Use .dsh-worker/specs/*.md');
  const spec=fs.readFileSync(specPath,'utf8').trim();
  assert(spec && spec.split(/\r?\n/).length<=30 && spec.length<=16000,'Spec must be 1–30 lines and at most 16000 characters');
  cli();
  assert(workerEnv().OPENCODE_GO_API_KEY?.trim(),'OpenCode Go credential missing; set OPENCODE_GO_API_KEY or sign in with OpenCode Go (DEEPSEEK_API_KEY is not used)');
  const key=createHash('sha256').update(branch.toLowerCase()).digest('hex').slice(0,24);
  const worktree=path.join(team,'worktrees',key);
  const lock=path.join(jobs,key+'.lock');
  fs.mkdirSync(jobs,{recursive:true});
  fs.mkdirSync(path.join(team,'logs'),{recursive:true});
  fs.writeFileSync(lock,branch,{flag:'wx'});
  try {
    if (!fs.existsSync(worktree)) {
      const existing=git(root,'branch','--list',branch);
      git(root,'worktree','add',...(existing ? [worktree,branch] : ['-b',branch,worktree,'HEAD']));
    }
    assert(git(worktree,'branch','--show-current')===branch,'Worktree branch mismatch');
    const id=randomUUID();
    const job={job_id:id,branch,worktree,lock,log:path.join(team,'logs',id+'.log'),spec,session_id,
      started_at:new Date().toISOString(),exit_code:null,status:'running',pid:null};
    save(job);
    const supervisor=spawn(process.execPath,[self,'--worker',id],{detached:true,windowsHide:true,stdio:['ignore','ignore','ignore','ipc']});
    const reply=await new Promise((resolve,reject)=>{
      supervisor.once('error',reject);
      supervisor.once('exit',()=>reject(Error('Supervisor exited before startup')));
      supervisor.once('message',resolve);
    });
    supervisor.unref();
    assert(!reply.error,reply.error);
    return {job_id:id,pid:reply.pid,branch,status:'running'};
  } catch(error) { fs.rmSync(lock,{force:true}); throw error; }
}
async function check({job_id,tail_lines=40}) {
  let j=read(job_id);
  assert(Number.isInteger(tail_lines) && tail_lines>=0 && tail_lines<=200,'tail_lines must be 0–200');
  let tail='';
  if (tail_lines && fs.existsSync(j.log)) {
    const fd=fs.openSync(j.log,'r');
    try {
      const size=fs.fstatSync(fd).size, buf=Buffer.alloc(Math.min(size,32768));
      fs.readSync(fd,buf,0,buf.length,size-buf.length);
      tail=buf.toString().trimEnd().split('\n').slice(-tail_lines).join('\n');
    } finally { fs.closeSync(fd); }
  }
  let status=j.status;
  if (status==='running' && j.pid) {
    try { process.kill(j.pid,0); } catch(e) {
      if(e.code==='ESRCH') {
        for(let i=0;i<10 && status==='running';i++) {
          await sleep(100);
          j=read(job_id);
          status=j.status;
        }
        if(status==='running') status='failed';
      }
    }
  }
  return {status,exit_code:j.exit_code,duration_sec:Math.max(0,(Date.parse(j.ended_at||new Date().toISOString())-Date.parse(j.started_at))/1000),
    session_id:j.session_id,content_sha256:j.content_sha256??null,commit_sha:j.commit_sha??null,
    log_tail:tail,changed_files_summary:git(j.worktree,'diff','--stat','HEAD','--'),worktree:j.worktree};
}
async function promoteTask({job_id,message}) { return promote(job_id,message??''); }
async function abort({job_id}) {
  const j=read(job_id);
  if(j.status!=='running') return {status:j.status};
  fs.writeFileSync(filename(job_id)+'.abort','');
  for(let i=0;i<100;i++) {
    const {status}=read(job_id);
    if(status!=='running') return {status};
    await sleep(100);
  }
  throw Error('Supervisor did not confirm termination');
}
const str={type:'string'};
const schema=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const tools=[
  ['dsh_start_task',start,schema({task_file:str,cwd:str,branch_name:str,session_id:str},['task_file','cwd','branch_name'])],
  ['dsh_check_task',check,schema({job_id:str,tail_lines:{type:'integer',minimum:0,maximum:200}},['job_id'])],
  ['dsh_abort_task',abort,schema({job_id:str},['job_id'])],
  ['dsh_promote_task',promoteTask,schema({job_id:str,message:str},['job_id'])]
];
async function respond(line) {
  let id=null;
  try {
    const msg=JSON.parse(line);
    if(msg.id===undefined) return;
    id=msg.id;
    let result;
    if(msg.method==='initialize') result={protocolVersion:['2025-11-25','2025-06-18','2025-03-26','2024-11-05'].includes(msg.params.protocolVersion)?msg.params.protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'dsh-worker',version:'1.0.0'}};
    else if(msg.method==='ping') result={};
    else if(msg.method==='tools/list') result={tools:tools.map(([name,,inputSchema])=>({name,inputSchema}))};
    else if(msg.method==='tools/call') {
      const tool=tools.find(([name])=>name===msg.params.name);
      assert(tool,'Unknown tool');
      try { result={content:[{type:'text',text:JSON.stringify(await tool[1](msg.params.arguments))}]}; }
      catch(e) {result={isError:true,content:[{type:'text',text:e.message}]};}
    } else throw Error('Unknown method');
    process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,result})+'\n');
  } catch(e) {process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,error:{code:-32600,message:e.message}})+'\n');}
}
if(process.argv[2]==='--worker') await supervise(process.argv[3]);
else createInterface({input:process.stdin}).on('line',respond);

