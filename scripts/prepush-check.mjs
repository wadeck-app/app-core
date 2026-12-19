#!/usr/bin/env node
// What must hold before a push: the CLI package typechecks and its tests pass. A push of a HEAD that does not compile (an import of a deleted file)
// reached origin once; this stops it. Skip deliberately with APP_CORE_SKIP_PREPUSH=1 (it says so).
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.APP_CORE_SKIP_PREPUSH === '1') {
  console.warn('[pre-push] APP_CORE_SKIP_PREPUSH=1: typecheck and CLI tests skipped.');
  process.exit(0);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'packages', 'app-core-cli');
const steps = [
  { name: 'typecheck of app-core-cli', command: process.execPath, args: [join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '--noEmit', '-p', '.'] },
  { name: 'tests of app-core-cli', command: process.execPath, args: [join(root, 'node_modules', 'vitest', 'vitest.mjs'), 'run'] },
];

for (const step of steps) {
  console.log(`[pre-push] ${step.name}...`);
  const result = spawnSync(step.command, step.args, { cwd: cli, encoding: 'utf8' });
  if (result.status !== 0) {
    process.stderr.write(`${result.stdout ?? ''}${result.stderr ?? ''}`);
    console.error(`[pre-push] FAILED: ${step.name}. The push is refused: fix it (output above), or skip on purpose with APP_CORE_SKIP_PREPUSH=1.`);
    process.exit(1);
  }
}
console.log('[pre-push] ok');
