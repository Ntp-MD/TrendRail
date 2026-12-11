import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const MAX_BUFFER = 512 * 1024 * 1024;
const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RAW = ['--no-renames', '--raw', '-z', '--no-ext-diff', '--full-index'];
const PROTECTED = [
  /^apps\//,
  /^backend\//,
  /^scripts\//,
  /^supabase\//,
  /^tests\//,
  /^tools\//,
  /^e2e\//,
  /^packaging\//,
  /^package(-lock)?\.json$/,
  /^biome\.json$/,
  /^pyproject\.toml$/,
  /^requirements[^/]*\.txt$/,
  /^tsconfig[^/]*\.json$/,
  /^next\.config\.[cm]?[jt]s$/,
  /^\.githooks\//
];
const UX_UI_EXEMPT = [
  /^apps\/web\/.+\.css$/,
  /^apps\/web\/components\/.+\.(tsx|jsx|css)$/,
  /^apps\/web\/app\/(?!api\/).+\.(tsx|jsx|css)$/,
  /^apps\/web\/public\//
];

function assert(ok, message) {
  if (!ok) throw Error(message);
}

export function git(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: MAX_BUFFER,
    stdio: ['ignore', 'pipe', 'pipe']
  }).trim();
}

function gitBuffer(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    windowsHide: true,
    maxBuffer: MAX_BUFFER,
    stdio: ['ignore', 'pipe', 'pipe']
  });
}

export function commonRoot(cwd = process.cwd()) {
  const dir = git(cwd, ['rev-parse', '--git-common-dir']);
  const abs = path.isAbsolute(dir) ? dir : path.resolve(cwd, dir);
  return path.dirname(abs);
}

export function jobsDir(cwd = process.cwd()) {
  return path.join(commonRoot(cwd), '.dsh-worker', 'jobs');
}

export function loadJob(id, cwd = process.cwd()) {
  assert(JOB_ID.test(String(id)), 'Invalid Dsh-Job id');
  const file = path.join(jobsDir(cwd), `${String(id).toLowerCase()}.json`);
  assert(fs.existsSync(file), `dsh job record not found: ${file}`);
  return { job: JSON.parse(fs.readFileSync(file, 'utf8')), file };
}

export function saveJob(job, file) {
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(job), { mode: 0o600 });
  fs.renameSync(temp, file);
}

export function isProtectedPath(file) {
  const normal = String(file).replace(/\\/g, '/').replace(/^\.\//, '');
  if (UX_UI_EXEMPT.some((pattern) => pattern.test(normal))) return false;
  return PROTECTED.some((pattern) => pattern.test(normal));
}

export function stagedPaths(cwd) {
  const out = gitBuffer(cwd, [
    '-c',
    'core.quotepath=false',
    'diff',
    '--cached',
    '--name-only',
    '--no-ext-diff',
    '-z'
  ]);
  return out.toString('utf8').split('\0').filter(Boolean);
}

export function stagedRaw(cwd) {
  return gitBuffer(cwd, ['-c', 'core.quotepath=false', 'diff', '--cached', ...RAW]);
}

export function stagedHash(cwd) {
  return hashBytes(stagedRaw(cwd));
}

export function captureWorktreeHash(worktree) {
  git(worktree, ['add', '-A']);
  return stagedHash(worktree);
}

export function commitParents(cwd, sha) {
  return git(cwd, ['rev-list', '--parents', '-n', '1', sha]).split(/\s+/).slice(1);
}

export function commitPaths(cwd, sha) {
  const parents = commitParents(cwd, sha);
  assert(parents.length === 1, 'Only single-parent commits are content-gated');
  const out = gitBuffer(cwd, [
    '-c',
    'core.quotepath=false',
    'diff',
    '--name-only',
    '--no-ext-diff',
    '--no-renames',
    '-z',
    parents[0],
    sha
  ]);
  return out.toString('utf8').split('\0').filter(Boolean);
}

export function commitRaw(cwd, sha) {
  const parents = commitParents(cwd, sha);
  assert(parents.length === 1, 'Only single-parent commits are content-gated');
  return gitBuffer(cwd, [
    '-c',
    'core.quotepath=false',
    'diff',
    ...RAW,
    parents[0],
    sha
  ]);
}

export function commitHash(cwd, sha) {
  return hashBytes(commitRaw(cwd, sha));
}

export function hasRef(cwd, ref) {
  try {
    git(cwd, ['rev-parse', '-q', '--verify', ref]);
    return true;
  } catch {
    return false;
  }
}

export function baselineSha(cwd = process.cwd()) {
  try {
    return git(cwd, ['rev-parse', '-q', '--verify', 'refs/dsh-gate/baseline']);
  } catch {
    return null;
  }
}

export function trailerId(message) {
  const match = String(message).match(/^Dsh-Job:\s*([0-9a-f-]{36})\s*$/mi);
  return match ? match[1].toLowerCase() : null;
}

export function validateStagedCommit(cwd, message) {
  if (hasRef(cwd, 'MERGE_HEAD')) return { skipped: 'merge commit' };
  const paths = stagedPaths(cwd);
  if (!paths.some(isProtectedPath)) return { skipped: 'no protected paths staged' };

  const id = trailerId(message);
  if (!id) {
    throw Error(
      'protected code needs a dsh job. Use dsh_promote_task (or npm run gate:promote -- --job <id>) and merge the promoted branch. Do not commit code directly.'
    );
  }

  const { job } = loadJob(id, cwd);
  assert(
    job.status === 'done' && job.exit_code === 0,
    `dsh job ${id} is not done (status ${job.status}, exit ${job.exit_code})`
  );
  assert(
    typeof job.content_sha256 === 'string' && /^[0-9a-f]{64}$/.test(job.content_sha256),
    `dsh job ${id} has no recorded content hash; promote it with the current bridge`
  );

  const hash = stagedHash(cwd);
  if (hash !== job.content_sha256) {
    throw Error(
      `staged content does not match dsh job ${id} (staged ${hash.slice(0, 12)}, job ${job.content_sha256.slice(0, 12)}). Merge the promoted dsh branch instead of copying files.`
    );
  }

  return { job_id: id };
}

export function validatePush(cwd, stdin) {
  const baseline = baselineSha(cwd);
  const failures = [];

  for (const line of String(stdin).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [localRef, localSha, , remoteSha] = line.trim().split(/\s+/);
    if (/^0+$/.test(localSha)) continue;

    const exclude = [];
    if (remoteSha && !/^0+$/.test(remoteSha)) exclude.push(remoteSha);
    if (baseline) exclude.push(baseline);
    const args = ['rev-list', '--no-merges', localSha];
    if (exclude.length) args.push('--not', ...exclude);

    for (const sha of git(cwd, args).split(/\s+/).filter(Boolean)) {
      let paths;
      try {
        paths = commitPaths(cwd, sha);
      } catch {
        continue;
      }
      if (!paths.some(isProtectedPath)) continue;

      const message = git(cwd, ['log', '-1', '--format=%B', sha]);
      const id = trailerId(message);
      if (!id) {
        failures.push(`${sha.slice(0, 12)} ${localRef}: protected code without a Dsh-Job trailer`);
        continue;
      }

      try {
        const { job } = loadJob(id, cwd);
        assert(
          job.status === 'done' && job.exit_code === 0,
          `job ${id} is not done (status ${job.status}, exit ${job.exit_code})`
        );
        assert(
          job.commit_sha === sha,
          `commit ${sha.slice(0, 12)} was not created by promotion of job ${id}` +
            (job.commit_sha ? ` (promoted ${String(job.commit_sha).slice(0, 12)})` : '')
        );
        assert(
          job.content_sha256 === commitHash(cwd, sha),
          `commit content does not match job ${id}`
        );
      } catch (error) {
        failures.push(`${sha.slice(0, 12)} ${localRef}: ${error.message}`);
      }
    }
  }

  return failures;
}

export function promote(jobId, message = '') {
  const { job, file } = loadJob(jobId);
  assert(
    job.status === 'done' && job.exit_code === 0,
    `dsh job ${jobId} is not done (status ${job.status}, exit ${job.exit_code})`
  );

  const worktree = path.resolve(job.worktree);
  assert(fs.existsSync(worktree), `dsh worktree is missing: ${worktree}`);
  assert(
    git(worktree, ['branch', '--show-current']) === job.branch,
    `dsh worktree is not on branch ${job.branch}`
  );

  git(worktree, ['add', '-A']);
  const paths = stagedPaths(worktree);
  assert(paths.length > 0, 'nothing to promote: the dsh worktree has no changes');
  const hash = stagedHash(worktree);
  if (job.content_sha256) {
    assert(
      job.content_sha256 === hash,
      'worktree content changed after the job finished; rerun or inspect before promoting'
    );
  }
  job.content_sha256 = hash;
  saveJob(job, file);

  let text = String(message).trim();
  if (!text) {
    const goal = job.spec
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith('#'));
    text = `dsh: ${(goal || jobId).slice(0, 100)}`;
  }
  if (!/^Dsh-Job:/im.test(text)) text += `\n\nDsh-Job: ${jobId}`;
  if (job.session_id && !/^Dsh-Session:/im.test(text)) text += `\nDsh-Session: ${job.session_id}`;

  git(worktree, ['commit', '-m', text]);
  const sha = git(worktree, ['rev-parse', 'HEAD']);
  assert(commitHash(worktree, sha) === hash, 'committed content hash does not match the job');

  job.commit_sha = sha;
  job.promoted_at = new Date().toISOString();
  job.promote_message = text;
  saveJob(job, file);

  return {
    job_id: jobId,
    commit_sha: sha,
    branch: job.branch,
    content_sha256: hash,
    files: paths,
    stat: git(worktree, ['show', '--stat', '--format=', sha])
  };
}

function hashBytes(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}
