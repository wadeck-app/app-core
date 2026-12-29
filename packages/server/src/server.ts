import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { modulesRoutes } from './routes/modules.js';
import { slotsRoutes } from './routes/slots.js';
import { modulesEventsRoutes } from './routes/modulesEvents.js';
import { allowedHostSet, allowedHostsFrom, registerRequestGuard } from './http/requestGuard.js';
import { jitterMaxFrom, registerRequestJitter } from './http/requestJitter.js';
import { ensureCliToken } from './config/cliToken.js';
import { createRegisterGuard, resolveRegisterProtection } from './auth/registerGuard.js';
import { layerLegacySheet, libContentType, resolveLibRequest, warnLegacySheet, sharedVersionsFromBuildInfo, type SharedVersions } from './dsl/dslLib.js';
import { ModuleManager } from './modules/loader.js';
import { resolveConfigDir, resolveModulesDir } from './config/configDir.js';
import { readInstance } from './config/instance.js';
import { readRegistryEntries } from './modules/registry.js';
import { getErrorMessage } from './util/errors.js';
import { orderByRequires, readRequiredIds } from './manifest/loadOrder.js';
import { etagHook } from './http/conditionalGet.js';
import { registerCsp, resolveCspMode, type CspMode } from './http/csp.js';
import { inventoryAbTests } from './dsl/abTestScan.js';
import { authRoutes } from './auth/routes.js';
import { refuseUnlessElevated } from './auth/guard.js';
import { appUpdateRoutes, resolveUpdateOptions, type AppUpdateOptions } from './update/appUpdate.js';
import { clientLogRoutes } from './http/clientLog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

import { reloadRefusal } from './modules/reloadGate.js';
import { MODULE_BUILD_HEADER } from './modules/moduleBuild.js';

export interface BuildServerOptions {
  // How long a request to a module that is reloading waits for the reload to end (ms); default RELOAD_WAIT_MS (reloadGate.ts).
  reloadWaitMs?: number;
  configDir?: string;
  publicDir?: string;
  // Turns the A/B test dock on in the served shell (it is off outside development). `app-core-cli serve --ab-tests`.
  abTests?: boolean;
  // Turns the scenarios (mock backends of the modules, run in the browser) on in the served shell (they are off outside development). `app-core-cli serve --scenarios`.
  scenarios?: boolean;
  // An application made of one module: the shell shows no dashboard and opens on the first page of that module (`app-core-cli serve --module`).
  standalone?: { moduleId: string };
  // Host names (without port) the server may be addressed by besides 127.0.0.1, localhost and [::1]; APP_CORE_ALLOWED_HOSTS adds more.
  allowedHosts?: string[];
  // The Content-Security-Policy of the HTML pages: `enforce` (default), `report-only` or `off`; else APP_CORE_CSP. See csp.ts.
  csp?: CspMode;
  // Refuse register / update / unregister without the machine token or a PIN access token (true), or only warn (false); else
  // APP_CORE_REQUIRE_CLI_TOKEN=1 decides, and the default is to warn. See auth/registerGuard.ts.
  requireCliToken?: boolean;
  // Clock (epoch ms) of the PIN lockout and of the tokens; tests only.
  authClock?: () => number;
  // What GET /api/app-update and POST /api/app-update/restart need: given by `app-core-cli serve`; absent from a run from sources.
  update?: AppUpdateOptions;
  // Refuse register / update of a manifest not checked by an app-core-cli at least this version (checkerGate.ts). `startServer` enforces MIN_CHECKER_CLI unless
  // this says `false`; `buildServer` alone enforces nothing when absent (tests).
  minChecker?: string | false;
}

export interface AppCoreServer {
  server: FastifyInstance;
  manager: ModuleManager;
  modulesDir: string;
}

// On startup, app-core loads every file found in the module registry
// directory -- this covers both modules that pushed successfully earlier and
// modules a daemon dropped via the fallback-file path while app-core was
// unreachable. No separate reconciliation step.
// Versions of the shared singletons the served frontend was built with, from the
// build-info.json written next to it. Undefined (with an explicit stderr line) when unreadable.
interface SharedInfo {
  versions: SharedVersions;
  origin: string;
}

// The versions of the shared packages installed in the checkout next to the served frontend (<repo>/node_modules), when
// there is one: what a rebuild of the frontend would put in build-info.json.
function installedVersions(publicDir: string): SharedVersions {
  const installed: SharedVersions = {};
  for (const pkg of ['react', 'react-dom', 'react-router-dom', '@wadeck-app/dsl-ui', '@wadeck-app/dsl-renderer']) {
    try {
      const version = (JSON.parse(fs.readFileSync(path.resolve(publicDir, '..', 'node_modules', pkg, 'package.json'), 'utf8')) as { version?: unknown }).version;
      if (typeof version === 'string') {
        installed[pkg] = version;
      }
    } catch {
      // Not installed there (a served folder that is not inside a checkout): nothing to compare with.
    }
  }
  return installed;
}

// build-info.json read again only when the file changed (size or modification time): checking a module costs one stat, there is no
// polling, and a rebuilt frontend counts for the next module checked without restarting the server.
export function sharedVersionsSource(publicDir: string): () => SharedInfo | undefined {
  const file = path.join(publicDir, 'build-info.json');
  let key: string | undefined;
  let cached: SharedInfo | undefined;
  return () => {
    let next: string;
    try {
      const { mtimeMs, size } = fs.statSync(file);
      next = `${mtimeMs}:${size}`;
    } catch {
      next = 'missing';
    }
    if (next !== key) {
      key = next;
      cached = readSharedVersions(publicDir);
    }
    return cached;
  };
}

function readSharedVersions(publicDir: string): SharedInfo | undefined {
  const file = path.join(publicDir, 'build-info.json');
  if (!fs.existsSync(file)) {
    process.stderr.write(`[app-core] ${file} not found: dslLib.shared ranges of modules cannot be verified (run "npm run build:full").\n`);
    return undefined;
  }
  try {
    const info = JSON.parse(fs.readFileSync(file, 'utf8')) as { builtAt?: unknown; commit?: unknown };
    const versions = sharedVersionsFromBuildInfo(info);
    const built = typeof info.builtAt === 'string' ? `built ${info.builtAt}` : 'build time unknown';
    const commit = typeof info.commit === 'string' ? `, commit ${info.commit}` : '';
    let origin = `${file}, ${built}${commit}`;
    // A frontend built before the packages were updated: the file describes what is served, but it is older than the install.
    const installed = installedVersions(publicDir);
    const differing = Object.entries(installed).filter(([pkg, version]) => versions[pkg] !== undefined && versions[pkg] !== version);
    if (differing.length > 0) {
      const detail = differing.map(([pkg, version]) => `${pkg} ${version} installed, ${versions[pkg]} in the served shell`).join('; ');
      origin += `; the served shell looks stale (${detail}): run "npm run build:full" to rebuild it`;
      process.stderr.write(`[app-core] ${file} is older than the installed packages (${detail}). Modules are checked against the served shell, not the installed packages: run "npm run build:full".\n`);
    }
    return { versions, origin };
  } catch (err) {
    process.stderr.write(`[app-core] ${file} is unreadable (${getErrorMessage(err)}): dslLib.shared ranges of modules cannot be verified.\n`);
    return undefined;
  }
}

export async function buildServer(opts: BuildServerOptions = {}): Promise<AppCoreServer> {
  const modulesDir = resolveModulesDir(opts.configDir);
  // app-core serves its own frontend shell (built from packages/frontend-shell,
  // copied into the repo root's public/ by scripts/copy-app.mjs) -- same
  // static-serving + SPA-fallback pattern as orch-server. __dirname here is
  // packages/server/dist at runtime, so public/ at the repo root is 3 levels up.
  const publicDir = opts.publicDir ?? path.resolve(__dirname, '../../../public');
  const hasPublic = fs.existsSync(publicDir);
  // Throws here, at startup, when APP_CORE_HOOK_TIMEOUT_MS is not a positive integer.
  const sharedSource = hasPublic ? sharedVersionsSource(publicDir) : undefined;
  // First read now, so a missing or unreadable file is said at startup (stderr), as before.
  sharedSource?.();
  const manager = new ModuleManager({
    configDir: opts.configDir ?? resolveConfigDir(),
    ...(sharedSource === undefined ? {} : { sharedSource }),
    ...(opts.reloadWaitMs === undefined ? {} : { reloadWaitMs: opts.reloadWaitMs }),
  });

  // forceCloseConnections: close() also ends the connections still open, the event streams (/api/events/modules) of the pages left open in a browser
  // included. Without it stop() waited for them forever: a restart (update, tray, "Restart now") closed the port and never started the next server.
  const server = Fastify({ logger: false, forceCloseConnections: true });
  // A random 0-500 ms wait before every backend request, /api only (see requestJitter.ts); registered first, so it covers the guard's answers too. Throws here when its variable is not a number.
  registerRequestJitter(server, { maxMs: jitterMaxFrom() });
  // Before every route, the modules' included (see requestGuard.ts).
  registerRequestGuard(server, allowedHostsFrom(opts.allowedHosts));
  // The policy of the HTML pages, and the route the browser reports what it blocked to. Throws here when APP_CORE_CSP is not a mode.
  registerCsp(server, opts.csp ?? resolveCspMode());
  // Any way of closing the server (stop(), dev, tests) runs the modules' teardown first; idempotent.
  server.addHook('onClose', async () => {
    await manager.shutdown();
  });
  const configDir = opts.configDir ?? resolveConfigDir();
  // The machine token that register / update / unregister need, created now when missing; throws on a file that is not a token.
  const cliToken = ensureCliToken(configDir);
  // Throws here when APP_CORE_REQUIRE_CLI_TOKEN is not 0 or 1.
  const registerProtection = resolveRegisterProtection(opts.requireCliToken);
  // The PIN, the refresh cookie and the access token that unlock the routes modules declare `sensitive` (see auth/).
  await server.register(authRoutes, { configDir, allowedHosts: allowedHostSet(allowedHostsFrom(opts.allowedHosts)), registerProtection, ...(opts.authClock === undefined ? {} : { now: opts.authClock }) });
  // The update indicator of the top bar: what the updater recorded, and the restart that starts the installed version.
  await server.register(appUpdateRoutes, { update: resolveUpdateOptions(opts.update ?? {}), configDir, ...(opts.authClock === undefined ? {} : { now: opts.authClock }) });
  await server.register(modulesRoutes, { modulesDir, manager, registerGuard: createRegisterGuard({ configDir, token: cliToken, mode: registerProtection, now: opts.authClock }), ...(typeof opts.minChecker === 'string' ? { minChecker: opts.minChecker } : {}) });
  await server.register(slotsRoutes, { manager });
  // Says when the list of modules changed (the shell then refetches at once instead of waiting for its next poll).
  await server.register(modulesEventsRoutes, { manager });
  // What the shell tells about itself (a lib that did not load, a component that failed to render): written to the log of this process.
  await server.register(clientLogRoutes);
  // What the shell cannot know from its build: settings of this server process, read once per page load.
  server.get('/api/shell-settings', { onSend: etagHook }, async () => ({ abTests: opts.abTests === true, scenarios: opts.scenarios === true, ...(opts.standalone === undefined ? {} : { standalone: { moduleId: opts.standalone.moduleId } }) }));
  // What tells this app-core from another (dev from prod): <configDir>/instance.json, read on every request. A bad file is answered 422 and logged once (until the message changes).
  let lastInstanceError: string | undefined;
  server.get('/api/instance', async (_req, reply) => {
    const result = readInstance(configDir);
    if (result.ok) {
      lastInstanceError = undefined;
      return reply.header('Cache-Control', 'no-cache').send(result.instance);
    }
    if (result.error !== lastInstanceError) {
      lastInstanceError = result.error;
      process.stderr.write(`[app-core] instance file refused: ${result.error}\n`);
    }
    return reply.code(422).header('Cache-Control', 'no-cache').send({ error: 'invalid-instance', message: result.error });
  });
  // The A/B tests the installed modules declare, over all their pages (see abTestScan.ts for what is exact and what is estimated).
  server.get('/api/ab-tests', { onSend: etagHook }, async () => {
    const inventory = await inventoryAbTests(manager.list());
    return { exact: inventory.views.length, estimated: inventory.components.length, total: inventory.views.length + inventory.components.length, ...inventory };
  });

  // Files of a module's dsl-lib folder (runtime-loaded components). Registered before the
  // catch-all below, and `_lib` is reserved so a module cannot register a route under it.
  server.get('/api/modules/:id/_lib/*', async (req, reply) => {
    const params = req.params as Record<string, string>;
    // A module being reloaded: wait for the new version (503 naming the reason when it did not start).
    const outcome = await manager.awaitReload(params['id'] ?? '');
    const refusal = reloadRefusal(params['id'] ?? '', outcome);
    if (refusal !== undefined) {
      // Only a wait that ran out is worth asking again (see frontend-shell/src/http/fetchRetry.ts); a version that did not start is shown.
      if (outcome.status === 'timeout') {
        reply.header('x-app-core-unavailable', '1');
      }
      return reply.code(503).send(refusal);
    }
    const mod = manager.get(params['id'] ?? '');
    const file = mod?.dslLib === undefined && mod?.scenariosUrl === undefined && mod?.fonts === undefined ? undefined : resolveLibRequest(mod.manifestDir, params['*'] ?? '');
    if (file === undefined) {
      return reply.code(404).send({ error: 'not-found' });
    }
    if (path.extname(file).toLowerCase() === '.css') {
      const css = await fs.promises.readFile(file, 'utf8');
      const layered = layerLegacySheet(css);
      if (layered !== undefined) {
        const moduleId = params['id'] ?? '';
        if ('problem' in layered) {
          warnLegacySheet(server.log, moduleId, `its stylesheet is not in the shell layers and ${layered.problem}: its plain utilities (.hidden, .block) can override the shell's state classes (a checked Checkbox shows its empty box). Rebuild the module with a current app-core-cli.`);
        } else {
          warnLegacySheet(server.log, moduleId, 'its stylesheet was built before the shell layers (no @layer): served inside tw-base so the shell state classes win. Rebuild the module with a current app-core-cli (app-core-cli package).');
          return reply.header('Cache-Control', 'no-cache').type(libContentType(file)).send(layered.css);
        }
      }
      return reply.header('Cache-Control', 'no-cache').type(libContentType(file)).send(css);
    }
    return reply.header('Cache-Control', 'no-cache').type(libContentType(file)).send(fs.createReadStream(file));
  });

  // A module's own registerRoute()-registered routes are dispatched through a
  // single catch-all, since Fastify/find-my-way has no API to remove a route
  // from a running instance (see moduleRoutes.ts). This route requires at
  // least one path segment after :id, so it never collides with the static
  // /api/modules, /api/modules/register, /api/modules/update routes above.
  // `etagHook`: a GET answer that is text gets an ETag and becomes a 304 when the client already has it (see conditionalGet.ts).
  server.all<{ Params: Record<string, string> }>('/api/modules/:id/*', { onSend: etagHook }, async (req, reply) => {
    const { id } = req.params;
    const wildcard = req.params['*'] ?? '';
    // A module being reloaded: wait for the new version (503 naming the reason when it did not start); a module that is not
    // registered at all is still a 404 below.
    const outcome = await manager.awaitReload(id);
    const refusal = reloadRefusal(id, outcome);
    if (refusal !== undefined) {
      if (outcome.status === 'timeout') {
        reply.header('x-app-core-unavailable', '1');
      }
      return reply.code(503).send(refusal);
    }
    const found = manager.routeRegistry.find(id, req.method, `/${wildcard}`);
    if (!found) {
      return reply.code(404).send({ error: 'not-found' });
    }
    // The build that answers (absent while a previous version is being put back), and the refusal of a write made for another one.
    // A client that does not send the header is not concerned.
    const build = manager.get(id)?.build;
    if (build !== undefined) {
      reply.header(MODULE_BUILD_HEADER, build);
      const sent = req.headers[MODULE_BUILD_HEADER];
      if (sent !== undefined && sent !== build && found.effect !== 'read' && req.method !== 'GET' && req.method !== 'HEAD') {
        return reply.code(409).send({
          error: 'module-stale',
          message: `Nothing was done: module "${id}" was updated (now ${build}) after this page loaded it. Reload the view, check your input, then do it again.`,
          module: id,
          build,
        });
      }
    }
    // A route declared `sensitive` is dispatched only with the access token the PIN unlocks (auth/guard.ts).
    if (found.effect === 'sensitive') {
      const refusal = refuseUnlessElevated(configDir, req.headers.authorization, opts.authClock);
      if (refusal !== undefined) {
        return reply.code(refusal.status).send(refusal.body);
      }
    }
    manager.routeRegistry.trackResponse(id, reply.raw);
    // The handler sees only its own `:name` segments, never the catch-all's `id` (module id) and `*`.
    delete req.params['id'];
    delete req.params['*'];
    Object.assign(req.params, found.params);
    return found.handler(req, reply);
  });

  if (hasPublic) {
    await server.register(fastifyStatic, { root: publicDir });
  }
  server.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) {
      return reply.code(404).send({ error: 'not-found' });
    }
    if (hasPublic) {
      return reply.sendFile('index.html');
    }
    return reply.code(404).send({ error: 'shell-not-built' });
  });

  // Required modules load first (decision 82); members of a require cycle cannot load at all.
  const { ordered, cycles } = orderByRequires(readRegistryEntries(modulesDir), (entry) => readRequiredIds(entry.source.path));
  for (const entry of readRegistryEntries(modulesDir)) {
    const cycle = cycles.get(entry.id);
    if (cycle === undefined) {
      continue;
    }
    const error = `module "${entry.id}" is part of a require cycle (${cycle}), so none of its members can load. Fix: remove one of the "requires" in the cycle (extract what they share into a third module), then re-register the modules.`;
    manager.recordFailure(entry, error, 'requirement');
    process.stderr.write(`[app-core] ${error}\n`);
  }
  manager.deferOptionalWarnings = true;
  for (const entry of ordered) {
    try {
      await manager.loadFromEntry(entry);
    } catch (err) {
      // A single bad registry entry must not block startup for every other
      // module -- app-core has no isolation guarantee, but startup itself
      // should still succeed. Written to stderr explicitly: the Fastify logger is off.
      process.stderr.write(
        `[app-core] module "${entry.id}" failed to load from ${entry.source.path}: ${getErrorMessage(err)}. ` +
          `Fix the manifest, re-register it, or remove it with POST /api/modules/unregister {"id":"${entry.id}"}.\n`,
      );
    }
  }

  // Anything that failed on a requirement and can load now (the order above makes it rare, but it is cheap and cannot loop).
  await manager.recoverFailed();
  // What an optional provider is still missing, now that every module of the registry had its turn.
  manager.reportOptionalWarnings();

  return { server, manager, modulesDir };
}
