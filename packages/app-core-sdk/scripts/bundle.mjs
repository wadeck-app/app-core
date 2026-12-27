/**
 * Bundles app-core-sdk's types/schemas entry into a self-contained ESM file +
 * flattened .d.ts. Inlines every internal @wadeck-app/app-core-server import so
 * the published package has zero runtime dependency on that (never-published)
 * package -- only genuine third-party registry packages (zod, fastify) stay
 * external, listed as real dependencies in package.json.
 * Usage: node scripts/bundle.mjs
 */
import { build } from 'esbuild';
import { rollup } from 'rollup';
import dts from 'rollup-plugin-dts';
import path from 'node:path';
import fs from 'node:fs';
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const external = ['zod', 'fastify'];

// Three published entries: the main one (types and schemas, importable from browser code), the node-only `register`
// subpath (a daemon telling app-core about its module) and the node-only `violations` subpath (a rule for the violations
// runner that checks manifest.json with the same schemas).
// The `indicators` subpath is browser code (components of a page): React stays the shell's, it is external.
// The `shell` subpath is browser code too (the PIN-aware fetcher and dialog of the shell): it imports nothing.
// The `scenarios` subpath is browser code too (the mock backends of a module's pages): it imports nothing.
// The `alerts` subpath is browser code too (the floating alerts of the shell): React stays the shell's, it is external.
// The `host-types` subpath is browser code too (the typed http source and action types, for the shell and for a host without it): it imports nothing at run time (dsl-renderer is `import type` only).
const browserEntries = ['indicators', 'alerts', 'shell', 'scenarios', 'host-types'];
// Entry name -> path of its tsc output under dist, without extension (a folder per subpath once sources move).
const entrySource = {
  index: 'index',
  register: 'register/register',
  violations: 'violations/violations',
  indicators: 'indicators/indicators',
  alerts: 'alerts/alerts',
  shell: 'shell/shell',
  scenarios: 'scenarios/scenarios',
  'host-types': 'hostTypes/host-types',
};
for (const entry of Object.keys(entrySource)) {
  await build({
    entryPoints: [path.join(root, `dist/${entrySource[entry]}.js`)],
    bundle: true,
    platform: browserEntries.includes(entry) ? 'browser' : 'node',
    target: browserEntries.includes(entry) ? 'es2022' : 'node24',
    format: 'esm',
    outfile: path.join(root, `dist/${entry}.bundle.js`),
    external: entry === 'indicators' || entry === 'alerts' ? ['react'] : entry === 'shell' || entry === 'scenarios' || entry === 'host-types' ? [] : external,
    logLevel: 'warning',
  });
  console.log(`Bundled dist/${entry}.bundle.js`);
}

// tsc's own dist/index.d.ts re-exports by path from '@wadeck-app/app-core-server/...',
// which resolves fine inside the monorepo (a real workspace package) but is a dangling
// reference once published, since app-core-server is never published. rollup-plugin-dts
// inlines the ACTUAL type definitions from app-core-server's own .d.ts output (resolved
// locally at build time, not hand-copied, so there's no drift to keep in sync manually),
// producing a single flattened declaration file with zero external
// @wadeck-app/app-core-server references.
//
// `@wadeck-app/app-core-server/<subpath>` is found through the "types" condition of that package's own `exports`. This replaces
// @rollup/plugin-node-resolve, whose dependency (deepmerge) has an advisory with no fixed version. Relative imports are rollup's,
// registry packages (zod, fastify) stay external.
const serverDir = path.join(root, '..', 'server');
const serverExports = JSON.parse(fs.readFileSync(path.join(serverDir, 'package.json'), 'utf-8')).exports;
const serverTypes = {
  name: 'app-core-server-types',
  resolveId(source) {
    const match = /^@wadeck-app\/app-core-server(\/.+)?$/.exec(source);
    if (match === null) {
      return null;
    }
    const key = match[1] === undefined ? '.' : `.${match[1]}`;
    const target = serverExports[key]?.types;
    if (typeof target !== 'string') {
      throw new Error(`"${source}" has no "types" entry in the exports of packages/server/package.json: add one, or the SDK declarations cannot inline it.`);
    }
    return path.join(serverDir, target);
  },
};

async function bundleTypes(entry) {
  const bundle = await rollup({
    input: path.join(root, `dist/${entrySource[entry]}.d.ts`),
    plugins: [serverTypes, dts()],
  });
  await bundle.write({ file: path.join(root, `dist/${entry}.bundle.d.ts`), format: 'es' });
  await bundle.close();
  console.log(`Bundled dist/${entry}.bundle.d.ts`);
}

await bundleTypes('index');
await bundleTypes('register');
await bundleTypes('violations');
await bundleTypes('indicators');
await bundleTypes('alerts');
await bundleTypes('shell');
await bundleTypes('scenarios');
await bundleTypes('host-types');

// app-core-sdk is the "base" package every app-module depends on -- it must have
// ZERO internal cross-package references in what actually gets published, runtime
// or type-only. The package.json "dependencies" field is covered by a violations
// rule (app-core-sdk/no-internal-dependencies), but that rule can't see this
// package's *built output* -- dist/** is globally excluded from violations
// scanning by design (lints source, not build artifacts). So the dist-output half
// of this invariant is asserted here instead, right after the files that matter
// are produced, failing the build (and therefore CI's publish job) loudly instead
// of silently shipping a dangling reference like the two bugs this replaces.
function assertNoInternalReferences() {
  const packagesDir = path.join(root, '..');
  const siblingNames = fs
    .readdirSync(packagesDir)
    .filter((dir) => dir !== 'app-core-sdk')
    .map((dir) => {
      const pkgPath = path.join(packagesDir, dir, 'package.json');
      if (!fs.existsSync(pkgPath)) return null;
      return JSON.parse(fs.readFileSync(pkgPath, 'utf-8')).name;
    })
    .filter(Boolean);

  const publishedFiles = [
    'dist/index.bundle.js',
    'dist/index.bundle.d.ts',
    'dist/register.bundle.js',
    'dist/register.bundle.d.ts',
    'dist/violations.bundle.js',
    'dist/violations.bundle.d.ts',
    'dist/indicators.bundle.js',
    'dist/indicators.bundle.d.ts',
    'dist/alerts.bundle.js',
    'dist/alerts.bundle.d.ts',
    'dist/shell.bundle.js',
    'dist/shell.bundle.d.ts',
    'dist/scenarios.bundle.js',
    'dist/scenarios.bundle.d.ts',
    'dist/host-types.bundle.js',
    'dist/host-types.bundle.d.ts',
  ].map((f) => path.join(root, f));

  for (const file of publishedFiles) {
    const content = fs.readFileSync(file, 'utf-8');
    for (const name of siblingNames) {
      if (content.includes(name)) {
        throw new Error(
          `${path.relative(root, file)} contains a reference to "${name}" -- app-core-sdk's published ` +
            `output must have zero internal cross-package references (runtime or type-only). This is ` +
            `exactly the class of bug that caused the original dangling @wadeck-app/app-core-server ` +
            `.d.ts reference -- fix the bundling step, do not ship this.`,
        );
      }
    }
  }
  console.log('Verified: zero internal cross-package references in published output.');
}

assertNoInternalReferences();

// Module specifiers a bundle imports or requires, as written in its code.
function importedSpecifiers(file) {
  const content = fs.readFileSync(path.join(root, file), 'utf-8');
  return [...content.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)["']([^"']+)["']/g)].map((m) => m[1]);
}

const isNodeBuiltin = (specifier) => specifier.startsWith('node:') || builtinModules.includes(specifier);

// The main entry is what browser code (the shell, tooling) imports for types and schemas: it must
// never pull in a node builtin, or a bundler targeting the browser breaks on it.
function assertMainEntryIsBrowserClean() {
  const offending = importedSpecifiers('dist/index.bundle.js').filter(isNodeBuiltin);
  if (offending.length > 0) {
    throw new Error(
      `dist/index.bundle.js imports node builtins (${[...new Set(offending)].join(', ')}). Node-only code belongs in ` +
        `the "./register" subpath (src/register.ts), never in the main entry.`,
    );
  }
  console.log('Verified: main entry imports no node builtin.');
}

// The register entry is node-only and must stay self-contained: node builtins and nothing else, so
// a daemon that installs the SDK gets no extra runtime dependency from it.
function assertRegisterEntryIsSelfContained() {
  const offending = importedSpecifiers('dist/register.bundle.js').filter((specifier) => !isNodeBuiltin(specifier));
  if (offending.length > 0) {
    throw new Error(
      `dist/register.bundle.js imports ${[...new Set(offending)].join(', ')}: it may only import node builtins. ` +
        `Inline the code from the server package instead of adding a runtime dependency.`,
    );
  }
  console.log('Verified: register entry imports only node builtins.');
}

assertMainEntryIsBrowserClean();
assertRegisterEntryIsSelfContained();
