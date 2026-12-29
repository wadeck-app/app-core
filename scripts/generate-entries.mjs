// Generates the component registry of the shell when it is out of date, before Vite starts (scripts/dev-frontend.mjs).
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entriesGenerator } from '@wadeck-app/dsl-renderer/build/entriesGenerator';
import { cachedEntriesGenerator } from '../packages/frontend-shell/viteEntriesCache.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const plugin = cachedEntriesGenerator(entriesGenerator(), { repoRoot: root });
plugin.configResolved({ root: resolve(root, 'packages/frontend-shell') });
plugin.buildStart();
