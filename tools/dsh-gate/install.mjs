import fs from 'node:fs';
import path from 'node:path';
import { git } from './lib.mjs';

const root = git(process.cwd(), ['rev-parse', '--show-toplevel']);
const hooks = path.join(root, '.githooks');

for (const file of ['commit-msg', 'pre-push']) {
  if (!fs.existsSync(path.join(hooks, file))) {
    console.error(`dsh-gate: missing ${file} in ${hooks}`);
    process.exit(1);
  }
}

const hookPath = hooks.replace(/\\/g, '/');
git(root, ['config', 'core.hooksPath', hookPath]);

let baseline = null;
try {
  baseline = git(root, ['rev-parse', '-q', '--verify', 'refs/dsh-gate/baseline']);
} catch {
  baseline = null;
}
if (!baseline) {
  baseline = git(root, ['rev-parse', 'HEAD']);
  git(root, ['update-ref', 'refs/dsh-gate/baseline', baseline]);
}

console.log(
  JSON.stringify(
    {
      hooks_path: hookPath,
      baseline,
      note: 'Baseline commits are exempt. Every later protected-code commit needs a matching Dsh-Job trailer.'
    },
    null,
    2
  )
);
