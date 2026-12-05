import { promote } from './lib.mjs';

const args = process.argv.slice(2);
const index = args.indexOf('--job');
const jobId = index >= 0 ? args[index + 1] : args[0];
const messageIndex = args.indexOf('--message');
const message = messageIndex >= 0 ? args[messageIndex + 1] : '';

if (!jobId) {
  console.error('usage: node tools/dsh-gate/promote.mjs --job <job_id> [--message "text"]');
  process.exit(1);
}

try {
  const result = promote(jobId, message);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(`dsh-gate: ${error.message}`);
  process.exit(1);
}
