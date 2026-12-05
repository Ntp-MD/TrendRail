import fs from 'node:fs';
import { validatePush, validateStagedCommit } from './lib.mjs';

const [phase, ...args] = process.argv.slice(2);

function fail(message) {
  console.error(`\ndsh-gate: ${message}\n`);
  process.exit(1);
}

try {
  if (phase === 'commit-msg') {
    const file = args[0];
    if (!file) fail('commit-msg needs the message file path');
    const result = validateStagedCommit(process.cwd(), fs.readFileSync(file, 'utf8'));
    if (result.job_id) console.error(`dsh-gate: protected code bound to dsh job ${result.job_id}`);
  } else if (phase === 'pre-push') {
    const failures = validatePush(process.cwd(), fs.readFileSync(0, 'utf8'));
    if (failures.length) {
      fail(`push rejected\n  - ${failures.join('\n  - ')}`);
    }
  } else {
    fail(`unknown hook phase: ${phase}`);
  }
} catch (error) {
  fail(error.message);
}
