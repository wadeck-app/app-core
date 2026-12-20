import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';
import { entriesGeneratorUrl, restartOnDslUpdate } from './viteRestartOnDslUpdate';
import { providedHostContexts } from './src/hostContexts';
import { HOST_ACTION_KEYS } from './src/actionRequest';

// Phase 1c: wires the real @wadeck-app/dsl-renderer entriesGenerator (the actual
// working precedent is orchestrator/packages/orch-app's vite.config.ts, not
// orch-ui -- orch-ui depends on dsl-renderer/dsl-ui but never calls either).
// entriesGenerator scans dsl-ui's component source (its package.json exports
// raw ./src/*) by default -- no dsl.config.yaml needed, since app-core has no
// custom component package of its own (unlike orch-app's "@orch": "orch-ui").
// Read and removed by scripts/build-info.mjs, which writes its content as `providedContexts` of build-info.json.
const HOST_CONTEXTS_FILE = 'host-contexts.json';
// The `$actions` keys this shell reads itself (src/actionRequest.ts): read and removed by scripts/build-info.mjs the same way, as `hostActionKeys`.
const HOST_ACTION_KEYS_FILE = 'host-action-keys.json';
// The id of the build (see below), read and removed by scripts/build-info.mjs, which writes it as `builtAt` of build-info.json.
const SHELL_BUILD_ID_FILE = 'shell-build-id.json';

export default defineConfig(async ({ command }) => {
  // Imported by a URL that carries the installed version, and so is everything it imports (dslFreshLoader.mjs): Vite's own restart
  // (see restartOnDslUpdate) keeps the modules already imported, so a plain import would keep generating the registry with the
  // generator of the dsl the process started with. Registered once per process (a config reload runs this function again).
  const hooks = globalThis as { __appCoreDslFreshLoader?: boolean };
  if (hooks.__appCoreDslFreshLoader !== true) {
    register(new URL('./dslFreshLoader.mjs', import.meta.url));
    hooks.__appCoreDslFreshLoader = true;
  }
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const { entriesGenerator } = (await import(/* @vite-ignore */ entriesGeneratorUrl(import.meta.resolve('@wadeck-app/dsl-renderer/build/entriesGenerator')))) as typeof import('@wadeck-app/dsl-renderer/build/entriesGenerator');
  // Where the dev server proxies the API: the app-core started on 4850 by default; APP_CORE_API points it at another one
  // (for example an isolated server with sample modules).
  const api = process.env['APP_CORE_API'] ?? 'http://127.0.0.1:4850';
  // The id of this build, embedded in the bundle (__SHELL_BUILD_ID__) and written as `builtAt` of build-info.json by scripts/build-info.mjs: the shell compares it
  // with the served build-info.json (shellFreshness.ts). Empty for the dev server, which then checks nothing.
  const shellBuildId = command === 'build' ? new Date().toISOString() : '';
  return {
    define: { __SHELL_BUILD_ID__: JSON.stringify(shellBuildId) },
    // The root package-lock.json is where `npm install` of a new dsl ends: see restartOnDslUpdate.
    plugins: [
      react(),
      // The host contexts this shell provides (src/hostContexts.ts), next to the build: scripts/build-info.mjs moves them into build-info.json.
      { name: 'app-core-host-contexts', generateBundle() { this.emitFile({ type: 'asset', fileName: HOST_CONTEXTS_FILE, source: JSON.stringify(providedHostContexts()) }); } },
      { name: 'app-core-host-action-keys', generateBundle() { this.emitFile({ type: 'asset', fileName: HOST_ACTION_KEYS_FILE, source: JSON.stringify([...HOST_ACTION_KEYS].sort()) }); } },
      { name: 'app-core-shell-build-id', generateBundle() { this.emitFile({ type: 'asset', fileName: SHELL_BUILD_ID_FILE, source: JSON.stringify(shellBuildId) }); } },
      entriesGenerator(), restartOnDslUpdate({ root, lockfile: fileURLToPath(new URL('../../package-lock.json', import.meta.url)) })],
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      // Fixed filenames so app-core's static server never serves stale hash mismatches.
      rollupOptions: {
        output: {
          entryFileNames: 'assets/index.js',
          chunkFileNames: 'assets/[name].js',
          assetFileNames: 'assets/[name].[ext]',
        },
      },
    },
    base: '/',
    server: {
      proxy: {
        '/api': api,
        // Written by the build next to the served frontend (versions shown in the shell's versions menu).
        '/build-info.json': api,
      },
    },
    optimizeDeps: {
      // Mirrors orch-app's vite.config.ts exactly: dsl-renderer excluded to avoid
      // double-processing its own build plugins; dsl-ui intentionally NOT excluded
      // so Vite pre-bundles it for CJS interop in its transitive deps.
      exclude: ['@wadeck-app/dsl-renderer'],
    },
  };
});
