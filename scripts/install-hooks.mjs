#!/usr/bin/env node
// Points git at the versioned hooks (.githooks): the pre-push check of scripts/prepush-check.mjs. Runs at "npm install" (prepare) and by hand: npm run hooks:install.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!existsSync(join(root, '.git'))) {
  console.log('[hooks] not a git checkout: no pre-push hook installed.');
  process.exit(0);
}
const result = spawnSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: root, encoding: 'utf8' });
if (result.status !== 0) {
  console.error(`[hooks] ERROR: "git config core.hooksPath .githooks" failed: ${(result.stderr || result.error?.message || 'no output').trim()}. The pre-push check is not active.`);
  process.exit(1);
}
console.log('[hooks] pre-push check active (core.hooksPath = .githooks). Skip on purpose with APP_CORE_SKIP_PREPUSH=1.');
