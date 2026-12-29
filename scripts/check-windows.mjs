import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));

function check(label, args, seconds) {
  console.log('Running ' + label);
  const result = spawnSync(process.execPath, args, {
    cwd, stdio: 'inherit', windowsHide: true, timeout: seconds * 1000,
  });
  if (result.error || result.status !== 0) {
    console.error(label + ' failed', result.error?.message ?? result.signal ?? result.status);
    process.exit(result.status || 1);
  }
}

const tests = readdirSync(new URL('../desktop/service/test/', import.meta.url))
  .filter(name => /^(activity|board-[\w-]+|chat-groups|codex-[\w-]+|desktop-auth|gemini-[\w-]+|session-effort|tab-groups)\.test\.mjs$/.test(name))
  .map(name => 'desktop/service/test/' + name);
if (!tests.length) throw new Error('No Windows smoke tests found');

check('TypeScript', ['node_modules/typescript/bin/tsc', '--noEmit'], 90);
check('chat and agent tests', ['--test', '--test-concurrency=2', '--test-timeout=15000', ...tests], 90);
