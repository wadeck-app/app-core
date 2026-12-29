#!/usr/bin/env node
// Runs the server watcher and the frontend dev server together (one command, one Orchestrator job).
// Children are spawned as plain `node <bin>` (no npm/cmd.exe layer) and stopped by killing their whole tree.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installedCliEnv } from '../packages/server/dev/installedCli.mjs';
import { serverWatchExcludes } from '../packages/server/dev/watchExcludes.mjs';
import { createRestartPolicy } from '../packages/server/dev/restartPolicy.mjs';
import { createFront } from './front/front.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// tsx watch holds a handle on the folder of every file the server loads, and Windows refuses to rename a folder that is watched: the
// modules installed by `<cli> cli update` (global npm packages, swapped in by rename) and the ones registered from a build folder must
// stay out of the watch, or every such update fails with EPERM while dev:all runs. A module registered after this start is not covered:
// restart dev:all if its update fails with EPERM.
function readGlobalNodeModules() {
  const npmRoot = spawnSync('npm root -g', { encoding: 'utf8', shell: true });
  const globalNodeModules = npmRoot.status === 0 ? npmRoot.stdout.trim() : undefined;
  if (globalNodeModules === undefined) {
    console.warn(`[dev-all] WARNING: "npm root -g" failed (${(npmRoot.stderr || npmRoot.error?.message || 'no output').trim()}): the installed CLIs are not kept out of the server watch, so "<cli> cli update" may fail with EPERM on Windows while dev:all runs.`);
  }
  return globalNodeModules;
}
const globalNodeModules = readGlobalNodeModules();

// APP_CORE_PROFILE=dev: the dev app-core (its own config dir, PIN, auth, logs and modules; front on 4860), apart from the prod one (profile.ts of the server).
const PROFILE = process.env.APP_CORE_PROFILE ?? 'dev';
if (PROFILE !== 'prod' && PROFILE !== 'dev') {
  fail(`APP_CORE_PROFILE "${PROFILE}" is not valid: use "prod" or "dev" (unset means dev).`);
}

// The server runs from sources, but the machine has an installed app-core-cli that updates itself: the update indicator follows it.
const installedCli = installedCliEnv({ globalNodeModules, isReadable: existsSync });
console.log(installedCli.message);

function watchExcludes() {
  const modulesDir = join(process.env.APP_CORE_CONFIG_DIR ?? join(homedir(), '.config', PROFILE === 'dev' ? 'app-core-dev' : 'app-core'), 'modules');
  const registryEntries = [];
  if (existsSync(modulesDir)) {
    for (const file of readdirSync(modulesDir).filter((f) => f.endsWith('.json'))) {
      try {
        registryEntries.push(JSON.parse(readFileSync(join(modulesDir, file), 'utf8')));
      } catch (err) {
        console.warn(`[dev-all] WARNING: ${join(modulesDir, file)} is not readable JSON (${err.message}); its module is not kept out of the server watch.`);
      }
    }
  }
  const globs = serverWatchExcludes({ globalNodeModules, registryEntries, configRoot: join(homedir(), '.config'), workspaceRoot: dirname(root) });
  console.log(`[dev-all] server watch excludes ${globs.length} installed folder(s)${globs.length > 0 ? `: ${globs.join(', ')}` : ''}`);
  return globs.flatMap((glob) => ['--exclude', glob]);
}

// The address of dev:all is a stable front (scripts/front): 4850 is the front, the app server restarted by `tsx watch` listens on an
// internal port, so a restart of the server is a short wait for the browser and the modules, not an error.
const FRONT_PORT = PROFILE === 'dev' ? 4860 : 4850;
const serverPort = Number(process.env.APP_CORE_UPSTREAM_PORT ?? FRONT_PORT + 1);
if (!Number.isInteger(serverPort) || serverPort <= 0 || serverPort > 65535 || serverPort === FRONT_PORT) {
  fail(`APP_CORE_UPSTREAM_PORT "${process.env.APP_CORE_UPSTREAM_PORT}" is not a usable port: give an integer between 1 and 65535 other than ${FRONT_PORT} (default ${FRONT_PORT + 1}).`);
}

const services = [
  {
    name: 'server',
    port: serverPort,
    cwd: resolve(root, 'packages/server'),
    bin: resolve(root, 'node_modules/tsx/dist/cli.mjs'),
    args: ['watch', ...watchExcludes(), 'src/index.ts'],
    // The A/B dock and the scenarios are on for the server of dev:all (the one the user looks at): a variant or a data scenario shows on the real page, in the real shell.
    env: { ...installedCli.env, APP_CORE_AB_TESTS: '1', APP_CORE_SCENARIOS: '1', APP_CORE_PORT: String(serverPort), APP_CORE_PUBLIC_PORT: String(FRONT_PORT) },
  },
  {
    name: 'frontend',
    port: 5173,
    cwd: resolve(root, 'packages/frontend-shell'),
    // Holds the port with a "starting" page while the component registry is prepared, then runs Vite.
    bin: resolve(root, 'scripts/dev-frontend.mjs'),
    // strictPort: fail instead of silently moving to 5174 (the API proxy and docs assume 5173).
    // force: Vite reused a stale pre-bundled dsl-ui after a dependency upgrade and the page broke;
    // re-optimizing on every start trades a few seconds for never serving outdated dependencies.
    args: ['--strictPort', '--force'],
    // The proxy of the API goes to the front of this profile (4850 prod, 4860 dev) unless APP_CORE_API says otherwise.
    env: { APP_CORE_API: process.env.APP_CORE_API ?? `http://127.0.0.1:${FRONT_PORT}` },
  },
];

function fail(message) {
  console.error(`[dev-all] ERROR: ${message}`);
  process.exit(1);
}

function isPortInUse(port) {
  const probe = (host) =>
    new Promise((done) => {
      const socket = net.connect({ port, host });
      socket.once('connect', () => { socket.destroy(); done(true); });
      socket.once('error', () => done(false));
    });
  return Promise.all([probe('127.0.0.1'), probe('::1')]).then((r) => r.some(Boolean));
}

function killTree(child) {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

function pipeWithPrefix(stream, target, prefix) {
  let pending = '';
  stream.on('data', (buf) => {
    const lines = (pending + buf.toString()).split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines) target.write(`${prefix}${line}\n`);
  });
  stream.on('end', () => { if (pending) target.write(`${prefix}${pending}\n`); });
}

for (const s of services) {
  if (!existsSync(s.bin)) {
    fail(`${s.bin} not found. Run "npm install" at the repo root first.`);
  }
  if (await isPortInUse(s.port)) {
    fail(`port ${s.port} (${s.name}) is already in use. A previous dev server is probably still running -- stop it, then retry.`);
  }
}

if (await isPortInUse(FRONT_PORT)) {
  fail(`port ${FRONT_PORT} (front) is already in use. A previous dev server is probably still running -- stop it, then retry.`);
}
let front;
try {
  front = await createFront({ port: FRONT_PORT, upstreamPort: serverPort, log: (line) => console.log(line) });
} catch (err) {
  fail(err.message);
}
console.log(`[dev-all] front on 127.0.0.1:${FRONT_PORT} -> server on 127.0.0.1:${serverPort}`);

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  // The front is in this process: closing it answers the held requests, then the process ends once the children are gone.
  void front.close();
  for (const { child } of running) killTree(child);
}

// The output goes to a log file and a web log page that do not interpret ANSI codes. Vite colors it
// anyway on Windows even when piped (picocolors only checks the platform there), and the codes cut its
// URL in pieces ("http://localhost:" + bold port), so the link is unusable. NO_COLOR is honored by Vite
// and tsx; FORCE_COLOR is removed because some libraries give it priority over NO_COLOR.
const { FORCE_COLOR: _forceColor, ...inheritedEnv } = process.env;
const childEnv = { ...inheritedEnv, NO_COLOR: '1' };

// Names of the services being restarted on purpose: their exit must not stop the others.
const restarting = new Set();

function startService(s) {
  const child = spawn(process.execPath, [s.bin, ...s.args], { cwd: s.cwd, env: { ...childEnv, ...s.env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = `[${s.name}] `;
  pipeWithPrefix(child.stdout, process.stdout, prefix);
  pipeWithPrefix(child.stderr, process.stderr, prefix);
  child.on('error', (err) => { console.error(`[dev-all] ERROR: failed to start "${s.name}": ${err.message}`); shutdown(); process.exitCode = 1; });
  child.on('exit', (code) => {
    if (restarting.has(s.name)) return;
    if (!shuttingDown) console.error(`[dev-all] "${s.name}" exited with code ${code} -- stopping the other process.`);
    process.exitCode ||= code ?? 1;
    shutdown();
  });
  return { name: s.name, child };
}

const running = services.map(startService);

// The tray icon (blue: a dev server) lives and dies with this script. It is optional: without the CLI build or the
// tray binary the servers still run, and the reason is printed. "Quit" in its menu (exit 0) stops everything.
const cliBundle = resolve(root, 'packages/app-core-cli/dist/cli.bundle.js');
if (!existsSync(cliBundle)) {
  console.warn(`[dev-all] WARNING: no tray icon: ${cliBundle} not found. Build it with: npm run build --workspace=packages/app-core-cli`);
} else {
  const tray = spawn(process.execPath, [cliBundle, 'tray', '--url', `http://localhost:${services.find((s) => s.name === 'frontend').port}/`, '--api-port', String(FRONT_PORT)], {
    cwd: root,
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  pipeWithPrefix(tray.stdout, process.stdout, '[tray] ');
  pipeWithPrefix(tray.stderr, process.stderr, '[tray] ');
  tray.on('error', (err) => console.warn(`[dev-all] WARNING: no tray icon: ${err.message}`));
  tray.on('exit', (code) => {
    if (shuttingDown) return;
    if (code === 0) {
      console.log('[dev-all] "Quit" chosen in the tray menu -- stopping.');
      shutdown();
    } else {
      console.warn(`[dev-all] WARNING: the tray exited with code ${code} (see the [tray] lines above); the servers keep running.`);
    }
  });
  running.push({ name: 'tray', child: tray });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// One plain line with both URLs once the services answer: the server only logs {"type":"ready"} (no URL)
// and Vite needs a while (--force re-optimizes dependencies, ~25 s was measured).
const READY_TIMEOUT_MS = 120_000;
const deadline = Date.now() + READY_TIMEOUT_MS;
const pending = new Set(services.map((s) => s.name));
while (pending.size > 0 && !shuttingDown && Date.now() < deadline) {
  for (const s of services) {
    if (pending.has(s.name) && (await isPortInUse(s.port))) pending.delete(s.name);
  }
  if (pending.size > 0) await new Promise((done) => setTimeout(done, 500));
}
// `tsx watch` stays alive when the server it runs crashes (it waits for a file change), so no child exits and the port is the only signal.
// The server is restarted (bounded: restartPolicy.mjs, loud: each attempt and the give-up are logged); the frontend restarts itself on a dsl
// change (~55 s, --force re-optimizes) and is only reported when its port stays down.
const WATCHDOG_MS = 5000;
const SERVER_GRACE_MS = 20_000;
const FRONTEND_GRACE_MS = 90_000;
const policies = new Map(
  services.map((s) => [s.name, createRestartPolicy({ graceMs: s.name === 'server' ? SERVER_GRACE_MS : FRONTEND_GRACE_MS, maxAttempts: s.name === 'server' ? 5 : 0, backoffMs: [5000, 10_000, 20_000, 40_000, 60_000] })]),
);
const watchdog = setInterval(async () => {
  if (shuttingDown) {
    clearInterval(watchdog);
    return;
  }
  for (const s of services) {
    if (pending.has(s.name) || restarting.has(s.name)) continue;
    const decision = policies.get(s.name).check({ listening: await isPortInUse(s.port), now: Date.now() });
    if (decision.action === 'recovered') {
      console.log(`[dev-all] "${s.name}" listens again on port ${s.port}.`);
    } else if (decision.action === 'restart' && s.name === 'server') {
      console.error(`[dev-all] ERROR: "server" has not listened on port ${s.port} for ${SERVER_GRACE_MS / 1000} s while its watcher is still alive (it crashed: the cause is in the [server] lines above). Restarting it, attempt ${decision.attempt} of ${decision.of}.`);
      restarting.add('server');
      const entry = running.find((r) => r.name === 'server');
      killTree(entry.child);
      entry.child = startService(s).child;
      setTimeout(() => restarting.delete('server'), 2000);
    } else if (s.name !== 'server' && decision.action === 'give-up') {
      console.error(`[dev-all] ERROR: "${s.name}" has not listened on port ${s.port} for ${s.name === 'server' ? SERVER_GRACE_MS / 1000 : FRONTEND_GRACE_MS / 1000} s but its process is still running (it crashed or is stuck). The cause is in the [${s.name}] lines above; fix it, or restart this job: orch restart-job app-core-dev.`);
    }
    if (decision.action === 'give-up' && s.name === 'server') {
      console.error(`[dev-all] ERROR: "server" is still down after ${decision.of} restarts: not trying again. Fix the cause shown in the [server] lines above, then restart this job: orch restart-job app-core-dev.`);
    }
  }
}, WATCHDOG_MS);

if (!shuttingDown) {
  if (pending.size > 0) {
    console.error(`[dev-all] WARNING: ${[...pending].join(', ')} not listening after ${READY_TIMEOUT_MS / 1000} s; check the [${[...pending][0]}] lines above.`);
  } else {
    const portOf = (name) => services.find((s) => s.name === name).port;
    console.log(`[dev-all] ready: app http://localhost:${portOf('frontend')}/ (a "starting" page until Vite is up)  api http://127.0.0.1:${FRONT_PORT}/ (server behind the front: ${portOf('server')})`);
  }
}
