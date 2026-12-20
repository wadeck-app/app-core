// Writes <destDir>/build-info.json: asset filenames are fixed (no content hash), so this file is how
// anyone can tell from outside which app-core / dsl-ui / dsl-renderer / react the served frontend was
// built with. The server also reads it to verify the `dslLib.shared` ranges a module declares, and
// the shell shows it in its versions menu.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function versionOf(file) {
  if (!existsSync(file)) {
    throw new Error(`${file} not found: run "npm install" before building the frontend.`);
  }
  return JSON.parse(readFileSync(file, 'utf8')).version;
}

function installedVersion(repoRoot, pkg) {
  return versionOf(resolve(repoRoot, 'node_modules', pkg, 'package.json'));
}

// Short commit of the checkout the frontend was built from; absent when git or the repository is not
// there (a build from a source archive), never a made-up value.
function currentCommit(repoRoot) {
  try {
    return execFileSync('git', ['rev-parse', '--short=8', 'HEAD'], { cwd: repoRoot, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return undefined;
  }
}

// The host contexts the shell provides, emitted by the frontend build (frontend-shell/src/hostContexts.ts, typed there). A module's check
// gives them to the DSL compiler as `providedContexts`. Moved out of the served folder: build-info.json is the one place they are read.
function takeProvidedContexts(destDir) {
  const file = resolve(destDir, 'host-contexts.json');
  if (!existsSync(file)) {
    throw new Error(`${file} not found: the frontend build did not emit the host contexts of the shell (plugin "app-core-host-contexts" of packages/frontend-shell/vite.config.ts). Rebuild the frontend.`);
  }
  const names = JSON.parse(readFileSync(file, 'utf8'));
  rmSync(file);
  return names;
}

// The `$actions` keys the shell reads itself (frontend-shell/src/actionRequest.ts), emitted by the frontend build: a module's check gives them to the DSL
// compiler as `hostActionKeys`, so a view that uses one is not reported as an unknown key.
function takeHostActionKeys(destDir) {
  const file = resolve(destDir, 'host-action-keys.json');
  if (!existsSync(file)) {
    throw new Error(`${file} not found: the frontend build did not emit the action keys of the shell (plugin "app-core-host-action-keys" of packages/frontend-shell/vite.config.ts). Rebuild the frontend.`);
  }
  const names = JSON.parse(readFileSync(file, 'utf8'));
  rmSync(file);
  return names;
}

// The id embedded in the bundle by the frontend build (vite `define` __SHELL_BUILD_ID__): `builtAt` is that same value, so the shell can tell whether the server serves another build.
function takeShellBuildId(destDir) {
  const file = resolve(destDir, 'shell-build-id.json');
  if (!existsSync(file)) {
    throw new Error(`${file} not found: the frontend build did not emit its build id (plugin "app-core-shell-build-id" of packages/frontend-shell/vite.config.ts). Rebuild the frontend.`);
  }
  const id = JSON.parse(readFileSync(file, 'utf8'));
  rmSync(file);
  return id;
}

// Every name dsl-ui exports: a module's check compares the names its components import with them. Read from the installed package, never a copy.
async function dslUiExports(repoRoot) {
  const entry = resolve(repoRoot, 'node_modules', '@wadeck-app', 'dsl-ui', 'dist', 'index.js');
  if (!existsSync(entry)) {
    throw new Error(`${entry} not found: run "npm install" before building the frontend.`);
  }
  return Object.keys(await import(pathToFileURL(entry).href)).sort();
}

export async function writeBuildInfo(destDir, repoRoot) {
  const buildInfo = {
    builtAt: takeShellBuildId(destDir),
    // The CI injects the published calver into app-core-cli before building; a local build reads 0.0.1.
    appCore: versionOf(resolve(repoRoot, 'packages/app-core-cli/package.json')),
    commit: currentCommit(repoRoot),
    dslUi: installedVersion(repoRoot, '@wadeck-app/dsl-ui'),
    dslRenderer: installedVersion(repoRoot, '@wadeck-app/dsl-renderer'),
    react: installedVersion(repoRoot, 'react'),
    reactDom: installedVersion(repoRoot, 'react-dom'),
    reactRouterDom: installedVersion(repoRoot, 'react-router-dom'),
    // Names of dsl-ui's HOST_CONTEXTS this shell provides to the pages of the modules.
    providedContexts: takeProvidedContexts(destDir),
    // `$actions.<name>` keys this shell reads itself (the request-shaping options of an action): known to a module's check.
    hostActionKeys: takeHostActionKeys(destDir),
    // Names dsl-ui exports (components, hooks): what the components of a module may import from it.
    dslUiExports: await dslUiExports(repoRoot),
  };
  writeFileSync(resolve(destDir, 'build-info.json'), JSON.stringify(buildInfo, null, 2) + '\n');
  return buildInfo;
}
