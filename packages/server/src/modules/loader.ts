import * as fs from 'node:fs';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { collectGarbage } from './collectGarbage.js';
import { getErrorMessage } from '../util/errors.js';
import {
  createModuleContext,
  type ModuleContext,
  type ModuleHookContext,
  type ModuleLifecycleHook,
  type ModuleTeardownContext,
  type ModuleTeardownHook,
  type ModuleTeardownReason,
} from './moduleContext.js';
import { buildId, hashModule, nextBuildRecord, readBuildRecord, writeBuildRecord } from './moduleBuild.js';
import { clearModuleState, readPreviousVersion, resolveDataDir, writeLoadedVersion } from './moduleState.js';
import { resolveHookTimeoutMs, runWithTimeout, StepTimeoutError } from '../util/hookTimeout.js';
import { assertRoomToKeep, discardSnapshot, restoreData, takeSnapshot, whyNotRestorable } from './dataRollback.js';
import { ManifestIdMismatchError, parseManifest, tabContributionsOf, tabGroupsOf, type Manifest } from '../manifest/manifest.js';
import { checkSharedRanges, resolveDslLib, resolveFonts, resolveScenarios, SharedVersionError, type DslLibUrls, type FontUrl, type SharedVersions } from '../dsl/dslLib.js';
import { resolveView, resolveRawYaml } from '../dsl/viewResolver.js';
import type { RegistryEntry } from './registry.js';
import { ModuleRouteRegistry } from './moduleRoutes.js';
import { evaluateOptionalContributions, formatContributionProblems, rootTypeOf, validateContributions, type ContributionProblem, type OptionalOutcome, type ProviderLookup } from '../manifest/contributions.js';
import { orderByRequires, readRequiredIds } from '../manifest/loadOrder.js';
import { isUnloadable, loadCommonJs } from './commonJsBackend.js';
import { fileVersion } from '../http/conditionalGet.js';
import { cachedManifestPath, removeModuleCopy, storeModuleCopy } from './moduleCache.js';

const nodeRequire = createRequire(import.meta.url);

// A module whose requires or slot contributions cannot be honoured; the message lists each problem with its fix.
export class ModuleRequirementError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModuleRequirementError';
  }
}

// The manifest file itself cannot be used (missing, unreadable, not JSON): the request was fine, the path or the file is not.
export class ManifestFileError extends Error {
  // `missing`: the file does not exist (ENOENT); the only case a kept copy of the module may stand in for.
  constructor(
    message: string,
    readonly missing = false,
  ) {
    super(message);
    this.name = 'ManifestFileError';
  }
}

// An error message ending in exactly one period, to be followed by more sentences.
function sentence(err: unknown): string {
  return getErrorMessage(err).replace(/\.?$/, '.');
}

// Where a load got to when it failed. applied: the running instance was torn down. restored: it was put back.
interface LoadProgress {
  applied: boolean;
  restored: boolean;
}

// A migrate or setup that failed: what failed, and what to do about it ('' when the message says it).
class StepError extends Error {
  readonly timedOut: boolean;
  constructor(
    message: string,
    readonly fix: string,
    cause: unknown,
  ) {
    super(message);
    this.timedOut = cause instanceof StepTimeoutError;
  }
}

function describeDefault(value: unknown): string {
  return value === undefined ? 'no default export' : `a ${typeof value}`;
}

function firstLine(text: string): string {
  return text.split('\n')[0] ?? text;
}

export interface BackendEntryExports {
  // A module's backend entry is a plain ESM module. app-core is agnostic about
  // what it does once loaded -- the only contract app-core relies on is this
  // default export, called with the module's own moduleContext. A missing or
  // non-function default fails the load. The lifecycle hook files follow the same rule.
  default?: unknown;
}

type ImportedFunction = (ctx: never) => unknown;

// A backend or hook file once loaded: its function, how to let go of that copy (a CommonJS file only), and what an ES module
// keeps in memory that cannot be let go.
interface ImportedFile {
  fn: ImportedFunction;
  release?: () => void;
  held?: string;
}

export interface LoadedModule {
  id: string;
  manifest: Manifest;
  manifestDir: string;
  // The manifest file registered for this module (may no longer exist when `staleError` is set).
  source: string;
  // "<version>#<n>" (moduleBuild.ts): changes when the loaded files do.
  build: string;
  // Set when the registered manifest is gone and this instance runs from the kept copy (manifestDir is inside it); the missing-file error.
  staleError?: string;
  moduleContext: ModuleContext;
  resolvedViews: Array<{ kind: string; slot: string; label?: string; view: unknown; rawYaml: string; order?: number; path?: string; width?: number; height?: number }>;
  // Cache-busted URLs of the module's runtime-loaded components (served from /api/modules/<id>/_lib/).
  dslLib?: DslLibUrls;
  // Cache-busted URL of the module's scenarios (mock backends for its pages), served like the dsl-lib files; absent when it has none.
  scenariosUrl?: string;
  // The fonts the module ships (manifest.fonts) with the URLs the shell loads them from; absent when it ships none.
  fonts?: FontUrl[];
  // <configDir>/data/<id>/, the module's own persistent data (never deleted by app-core).
  dataDir: string;
  // What migrate receives; its teardown gets the same fields plus the reason and `instance`.
  hookContext: ModuleHookContext;
  // The loaded default export of the backend, kept to set this version up again if an update of it fails.
  setup: ImportedFunction;
  // What the backend's default export (setup) returned, handed to teardown as `instance`.
  instance: unknown;
  teardown?: ModuleTeardownHook;
  // Lets go of the loaded copies of the backend and hooks (CommonJS files), once the instance is torn down.
  release: () => void;
  // What this load keeps in memory for good (ES module files), said in the answer of the update that caused it.
  held: string[];
}

export interface ModuleManagerOptions {
  // Where the per-module data/ and state/ folders live: the same config dir as the registry.
  configDir: string;
  // Timeout for importing a backend and for each of setup, migrate and teardown. Defaults to
  // APP_CORE_HOOK_TIMEOUT_MS, or 30 s; an invalid env value throws when the manager is created.
  hookTimeoutMs?: number;
  // Versions of the shared singletons the served frontend was built with (from build-info.json);
  // undefined when unavailable, in which case dslLib.shared ranges cannot be verified.
  sharedVersions?: SharedVersions;
  // Where those versions come from, for the messages (file, build time, and a note when it looks stale).
  sharedOrigin?: string;
  // Alternative to the two above for a server that outlives a rebuild of its frontend: asked each time a module is checked (it is
  // up to the callback to be cheap), so a new build-info.json counts without a restart. Wins over `sharedVersions`.
  sharedSource?: () => { versions: SharedVersions; origin: string } | undefined;
  // Receives warnings and teardown failures; defaults to a line on stderr.
  onWarning?: (message: string) => void;
}

function writeWarning(message: string): void {
  process.stderr.write(`[app-core] ${message}\n`);
}

// requirement: a module it requires is missing, failed, or does not fit; retried automatically when that changes.
// shared: the module's dslLib.shared asks a version of a shared package (dsl-ui...) the served shell does not provide; retried automatically
// when the shell's build-info.json changes (the shell was updated), see recoverShared.
// error: anything else (invalid manifest, setup or migrate threw, ...); only a new registration retries it.
// stale: not a failure of the module: the registered manifest is gone and the module runs from the copy of its last good load (listed
// under "failed" with `stillRunning`); cleared when a valid path is registered.
export type FailureCause = 'requirement' | 'shared' | 'error' | 'stale';

export interface FailedModule {
  id: string;
  source: string;
  error: string;
  failedAt: string;
  cause: FailureCause;
}

// What a change did to the other modules, filled in even when the change itself throws.
export interface ChangeReport {
  // Modules unloaded because a module they require was unregistered, unloaded, failed or changed incompatibly (in teardown order).
  cascaded: string[];
  // Failed modules that were loaded again because what they require is back.
  recovered: string[];
  // Set when the change itself did not succeed. requirement: a required module is missing or does not fit.
  // rejected: refused by the checks that run before anything is replaced (the running version, if any, keeps serving).
  // rolled-back: the running version was torn down, the new one did not start, and the previous one was put back and runs.
  // failed: the running version was already torn down and nothing runs now.
  failure?: 'requirement' | 'rejected' | 'rolled-back' | 'failed';
}

export function newChangeReport(): ChangeReport {
  return { cascaded: [], recovered: [] };
}

// Why a provider is gone, for the message of the modules that required it.
type ProviderLoss = { kind: 'unregistered' } | { kind: 'unloaded' } | { kind: 'failed'; detail: string };

function lossMessage(providerId: string, loss: ProviderLoss): string {
  const again = 'This module is loaded again automatically once it is back.';
  switch (loss.kind) {
    case 'unregistered':
      return `required module "${providerId}" was unregistered: register "${providerId}" again. ${again}`;
    case 'unloaded':
      return `required module "${providerId}" was unloaded: load "${providerId}" again. ${again}`;
    case 'failed':
      return `required module "${providerId}" failed: ${sentence(loss.detail)} Fix "${providerId}" first (GET /api/modules lists its error under "failed"). ${again}`;
  }
}

import { ReloadGate, RELOAD_WAIT_MS, type ReloadOutcome } from './reloadGate.js';

export class ModuleManager {
  // The modules being reloaded (from the teardown of the running version to the end of the new one's setup), with the version they had:
  // requests to their routes wait here (server.ts) and GET /api/modules keeps listing them (`reloading`).
  private readonly reloads = new ReloadGate<LoadedModule>();
  private loaded = new Map<string, LoadedModule>();
  private failed = new Map<string, FailedModule>();
  // What the shell served when each 'shared' failure was recorded: a failure is retried when this is no longer what the shell serves.
  private sharedAtFailure = new Map<string, unknown>();
  // The modules whose "running from the copy" line was written: it is said once until the module loads from a real path again.
  private staleSaid = new Set<string>();
  private readonly hookTimeoutMs: number;
  // Per-module chain: loads, unloads and forgets of one id never interleave across their awaits. Locks are only
  // ever taken provider first, then the modules that require it, so they cannot deadlock (a require cycle between
  // loaded modules is refused at load).
  private queues = new Map<string, Promise<void>>();
  private shuttingDown = false;
  private gcWarned = false;
  // Shared across all modules so routes stay scoped by moduleId (enforced in
  // ModuleRouteRegistry itself) and so server.ts's single catch-all dispatcher
  // route can look up any module's registered routes.
  readonly routeRegistry = new ModuleRouteRegistry();

  // Told every time what GET /api/modules lists changes (a module loaded, unloaded, failed or recovered): the shell asks for the list at once
  // instead of waiting for its next poll (routes/modulesEvents.ts).
  private readonly changeListeners = new Set<() => void>();

  constructor(private readonly options: ModuleManagerOptions & { reloadWaitMs?: number }) {
    this.hookTimeoutMs = options.hookTimeoutMs ?? resolveHookTimeoutMs();
  }

  // For a request to the routes of `id`: returns at once unless the module is reloading, then when the reload ends (or after
  // `reloadWaitMs`, RELOAD_WAIT_MS by default).
  awaitReload(id: string): Promise<ReloadOutcome> {
    return this.reloads.wait(id, this.options.reloadWaitMs ?? RELOAD_WAIT_MS);
  }

  // The modules being reloaded, as they were before: GET /api/modules lists them so the shell keeps their pages.
  listReloading(): LoadedModule[] {
    return this.reloads.previousVersions().map((r) => r.previous);
  }

  // Returns the function that stops listening. A listener that throws is reported and does not stop the others nor the load.
  onChange(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  private changed(): void {
    for (const listener of this.changeListeners) {
      try {
        listener();
      } catch (err) {
        process.stderr.write(`[app-core] a module-list listener failed: ${getErrorMessage(err)}\n`);
      }
    }
  }

  get(id: string): LoadedModule | undefined {
    return this.loaded.get(id);
  }

  list(): LoadedModule[] {
    return [...this.loaded.values()];
  }

  // Which contributions of a loaded module to its `optionalRequires` providers are used right now, and why the others are not.
  // Worked out from the modules loaded at this moment each time it is asked, so a provider that registers, updates or goes
  // away changes the answer at once, with nothing to keep in step. No cascade: an optional provider leaving unloads nobody.
  private sayOptionalWarnings(mod: LoadedModule): void {
    for (const warning of this.optionalOutcome(mod).warnings) {
      (this.options.onWarning ?? writeWarning)(`module "${mod.id}" ${warning}`);
    }
  }

  // Startup loads the registry in `requires` order, which says nothing about optional providers: a module loaded before its optional
  // provider would be reported as missing it, and a minute later it is not. Defer the warnings during that load, then say what is still
  // missing once, from the final state.
  deferOptionalWarnings = false;

  reportOptionalWarnings(): void {
    this.deferOptionalWarnings = false;
    for (const mod of this.loaded.values()) {
      this.sayOptionalWarnings(mod);
    }
  }

  optionalOutcome(mod: LoadedModule): OptionalOutcome {
    return evaluateOptionalContributions({
      moduleId: mod.id,
      requires: mod.manifest.requires,
      optionalRequires: mod.manifest.optionalRequires,
      contributions: mod.resolvedViews.map((v, index) => ({ index, slot: v.slot, rootType: rootTypeOf(v.view) })),
      tabs: tabContributionsOf(mod.manifest.extensionPoints),
      selfExpose: mod.manifest.expose,
      lookup: (providerId) => this.lookupLoaded(providerId),
      mode: 'load',
    });
  }

  listFailed(): FailedModule[] {
    return [...this.failed.values()];
  }

  hasFailed(id: string): boolean {
    return this.failed.has(id);
  }

  // Forgets the recorded failure of an id (a rejected registration that left nothing behind).
  clearFailure(id: string): void {
    this.failed.delete(id);
    this.changed();
  }

  // Loads (or reloads) a module. A failed load is recorded (and visible via listFailed) until the same id loads
  // successfully or is forgotten; the error is still thrown to the caller. Afterwards the modules that require
  // this one are revalidated (incompatible ones are unloaded), and failed modules whose requirements are now met
  // are loaded; both are listed in `report`.
  async loadFromEntry(entry: RegistryEntry, report: ChangeReport = newChangeReport()): Promise<LoadedModule> {
    let loaded: LoadedModule;
    // A copy of the module is replaced (or torn down by a failed update): its memory can be taken back at the end.
    const replaces = this.loaded.has(entry.id);
    try {
      loaded = await this.serialize(entry.id, () => this.attempt(entry, report));
    } catch (err) {
      // The running instance was torn down and the new one did not start: whoever required it loses it.
      if (report.failure === 'failed' && !this.loaded.has(entry.id)) {
        await this.cascadeUnload(entry.id, { kind: 'failed', detail: firstLine(this.failed.get(entry.id)?.error ?? getErrorMessage(err)) }, report);
      }
      if (replaces) {
        this.collectReleased();
      }
      throw err;
    }
    await this.revalidateDependents(entry.id, report);
    await this.recoverFailed(report);
    if (replaces) {
      this.collectReleased();
    }
    return loaded;
  }

  // One load attempt, inside the id's lock; records or clears the failure.
  private async attempt(entry: RegistryEntry, report: ChangeReport): Promise<LoadedModule> {
    const progress: LoadProgress = { applied: false, restored: false };
    try {
      const loaded = await this.load(entry, progress);
      this.failed.delete(entry.id);
      if (loaded.staleError !== undefined) {
        this.failed.set(entry.id, { id: entry.id, source: entry.source.path, error: loaded.staleError, failedAt: new Date().toISOString(), cause: 'stale' });
      } else {
        this.staleSaid.delete(entry.id);
      }
      this.reloads.end(entry.id);
      this.changed();
      return loaded;
    } catch (err) {
      // Rolled back: the requests held for this module go to the previous version.
      this.reloads.end(entry.id, progress.restored ? undefined : getErrorMessage(err));
      const requirement = err instanceof ModuleRequirementError;
      const shared = err instanceof SharedVersionError;
      this.recordFailure(entry, getErrorMessage(err), requirement ? 'requirement' : shared ? 'shared' : 'error');
      if (shared) {
        this.sharedAtFailure.set(entry.id, this.options.sharedSource?.());
      }
      report.failure = progress.restored ? 'rolled-back' : progress.applied ? 'failed' : requirement ? 'requirement' : 'rejected';
      throw err;
    }
  }

  // Retries the modules refused because the shell's shared packages were too old, once the shell serves something else (its build-info.json
  // changed: the frontend was rebuilt or updated). Cheap when nothing changed (one comparison per failure). Returns the ids that loaded.
  async recoverShared(): Promise<string[]> {
    const recovered: string[] = [];
    if (this.shuttingDown || this.options.sharedSource === undefined) {
      return recovered;
    }
    const now = this.options.sharedSource();
    for (const failure of [...this.failed.values()]) {
      if (failure.cause !== 'shared' || this.sharedAtFailure.get(failure.id) === now) {
        continue;
      }
      try {
        await this.loadFromEntry({ id: failure.id, source: { type: 'file', path: failure.source } });
        recovered.push(failure.id);
      } catch {
        // Still refused (or failed otherwise): attempt() recorded the new reason and what the shell serves now.
      }
    }
    return recovered;
  }

  // For a module that is known not to load without trying (e.g. a require cycle found at startup).
  recordFailure(entry: RegistryEntry, error: string, cause: FailureCause = 'error'): void {
    this.failed.set(entry.id, { id: entry.id, source: entry.source.path, error, failedAt: new Date().toISOString(), cause });
    this.changed();
  }

  // Where a required module is looked up: among the loaded modules only, which is why the startup loads
  // them in `requires` order.
  private lookupLoaded(id: string): ProviderLookup {
    const provider = this.loaded.get(id);
    if (provider !== undefined) {
      return { found: true, provider: { version: provider.manifest.version, expose: provider.manifest.expose, tabGroups: tabGroupsOf(provider.manifest.extensionPoints) } };
    }
    const failure = this.failed.get(id);
    return failure === undefined
      ? {
          found: false,
          why: `module "${id}" is not loaded`,
          fix: `Register "${id}" first (it must be loaded before the modules that require it), then register this module again.`,
        }
      : {
          found: false,
          why: `module "${id}" failed to load (${failure.error.split('\n')[0]})`,
          fix: `Fix "${id}" first (GET /api/modules lists the full error under "failed"), then register this module again.`,
        };
  }

  // The manifest file as JSON; a file that does not exist or cannot be parsed is a ManifestFileError naming the path and the fix.
  private readManifestFile(id: string, manifestPath: string): unknown {
    let text: string;
    try {
      text = fs.readFileSync(manifestPath, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new ManifestFileError(
          `module "${id}": the manifest ${manifestPath} does not exist. Fix: register the absolute path of the packaged manifest ("app-core-cli package" writes <module>/dist-module/manifest.json), or correct the path.`,
          true,
        );
      }
      throw new ManifestFileError(`module "${id}": cannot read the manifest ${manifestPath}: ${getErrorMessage(err)}. Fix: register the path of the packaged manifest.json file, and check its permissions.`);
    }
    try {
      return JSON.parse(text);
    } catch (err) {
      throw new ManifestFileError(`module "${id}": the manifest ${manifestPath} is not valid JSON (${getErrorMessage(err)}). Fix the file, or run "app-core-cli package" again.`);
    }
  }

  // Backend and hooks are loaded via dynamic import() with cache-busting (not a child process, not a vm
  // context) so a new version or a rewritten file always yields a fresh module instance instead of Node's
  // cached one.
  //
  // Order: pre-checks and imports (no side effects: a failure keeps the running instance serving), then
  // teardown + dispose of the old instance, migrate of the new one (only for a known, different previous
  // version), setup, and finally the persisted version. A failure after the teardown puts the previous
  // instance and its data back (see rollBack). `progress` tells the caller which side of that line a failure was on.
  private async load(entry: RegistryEntry, progress: LoadProgress): Promise<LoadedModule> {
    const registeredPath = entry.source.path;
    let manifestPath = registeredPath;
    let staleError: string | undefined;
    let raw: unknown;
    try {
      raw = this.readManifestFile(entry.id, registeredPath);
    } catch (err) {
      // Only a manifest that is gone is covered by the copy of the last good load; a bad file stays a failure, never masked.
      const cached = err instanceof ManifestFileError && err.missing ? cachedManifestPath(this.options.configDir, entry.id) : undefined;
      if (cached === undefined) {
        throw err;
      }
      staleError = getErrorMessage(err);
      manifestPath = cached;
      raw = this.readManifestFile(entry.id, cached);
    }
    const manifestDir = path.dirname(manifestPath);
    const manifest = parseManifest(raw);
    if (manifest.id !== entry.id) {
      throw new ManifestIdMismatchError(entry.id, manifest.id, manifestPath);
    }

    // Everything that can be checked without side effects (dsl-lib files and ranges, view YAML) is
    // done before the running instance is replaced: a bad update must not take down a working module.
    const dslLib = this.checkDslLib(entry.id, manifest, manifestDir);
    const scenariosUrl = resolveScenarios(entry.id, manifest, manifestDir);
    const fonts = resolveFonts(entry.id, manifest, manifestDir);
    const resolvedViews = manifest.extensionPoints.map((ep) => ({
      kind: ep.kind,
      slot: ep.slot,
      label: ep.label,
      view: resolveView(ep, manifestDir),
      rawYaml: resolveRawYaml(ep, manifestDir),
      order: ep.order,
      path: ep.path,
      width: ep.width,
      height: ep.height,
      separatorBefore: ep.separatorBefore,
      groupLabel: ep.groupLabel,
      tab: ep.tab,
      count: ep.count,
      crumb: ep.crumb,
      navigation: ep.navigation,
    }));

    const problems = this.findProblems(entry.id, manifest, resolvedViews);
    if (problems.length > 0) {
      throw new ModuleRequirementError(formatContributionProblems(entry.id, problems));
    }

    // Read before anything is replaced: a corrupt state file must not cost the running instance.
    const previousVersion = readPreviousVersion(this.options.configDir, entry.id);
    const lifecycle = manifest.lifecycle;
    const previousBuild = readBuildRecord(this.options.configDir, entry.id);
    // Every copy loaded below is let go of if this load fails, and when the instance is torn down: an update must not add a
    // copy of the module to the memory of the server.
    const releases: Array<() => void> = [];
    const releaseAll = (): void => {
      for (const release of releases) {
        release();
      }
    };
    const held: string[] = [];
    const importOne = async (field: string, declared: string, what: string): Promise<ImportedFunction> => {
      const file = await this.importFunction(entry.id, manifest.version, manifestPath, field, declared, what);
      if (file.release !== undefined) {
        releases.push(file.release);
      }
      if (file.held !== undefined) {
        held.push(file.held);
      }
      return file.fn;
    };
    let setup: ImportedFunction;
    let migrate: ImportedFunction | undefined;
    let teardown: ImportedFunction | undefined;
    try {
      setup = await importOne('backendEntryPath', manifest.backendEntryPath, 'the backend');
      migrate = lifecycle?.migrate === undefined ? undefined : await importOne('lifecycle.migrate', lifecycle.migrate, 'the migrate hook');
      teardown = lifecycle?.teardown === undefined ? undefined : await importOne('lifecycle.teardown', lifecycle.teardown, 'the teardown hook');
    } catch (err) {
      releaseAll();
      throw err;
    }

    try {
      const declared = [manifest.backendEntryPath, lifecycle?.migrate, lifecycle?.teardown].filter((file): file is string => file !== undefined);
      const hash = hashModule(raw, declared.map((file) => path.resolve(manifestDir, file)), resolvedViews.map((v) => v.rawYaml));
      const buildRecord = nextBuildRecord(previousBuild, hash);
      const dataDir = resolveDataDir(this.options.configDir, entry.id);
      fs.mkdirSync(dataDir, { recursive: true });
      const hookContext: ModuleHookContext = { id: entry.id, version: manifest.version, previousVersion, dataDir };

      const existing = this.loaded.get(entry.id);
      const notRestorable = existing === undefined ? undefined : whyNotRestorable(this.options.configDir, entry.id, dataDir);
      // Taken while the previous version still runs: a data folder that cannot be copied refuses the update without stopping it.
      let snapshot = existing === undefined || notRestorable !== undefined ? undefined : this.backUp(existing);

      progress.applied = true;
      if (existing) {
        // Ended by attempt(), whatever the outcome.
        this.reloads.begin(entry.id, existing);
        await this.stopInstance(existing, 'update');
      }

      let moduleContext: ModuleContext | undefined;
      let instance: unknown;
      try {
        // Taken again: the teardown may have written the state the previous version must get back.
        if (snapshot !== undefined) {
          const early = snapshot;
          snapshot = undefined;
          try {
            snapshot = takeSnapshot(this.options.configDir, entry.id, dataDir);
          } catch (err) {
            throw new StepError(`module "${entry.id}": ${sentence(err)}`, '', err);
          } finally {
            discardSnapshot(early, (m) => this.warn(m));
          }
        }

        if (migrate !== undefined && previousVersion !== null && previousVersion !== manifest.version) {
          try {
            await runWithTimeout(`module "${entry.id}": migrate`, this.hookTimeoutMs, () => (migrate as ModuleLifecycleHook)(hookContext));
          } catch (err) {
            throw new StepError(
              `module "${entry.id}": migrate (${lifecycle?.migrate}) from ${previousVersion} to ${manifest.version} failed: ${sentence(err)}`,
              'Fix the hook (it runs again on every load until it succeeds, so it must be safe to run twice), then register the module again.',
              err,
            );
          }
        }

        const context = createModuleContext(entry.id, this.routeRegistry, dataDir, { fileVersion });
        moduleContext = context;
        try {
          instance = await runWithTimeout(`module "${entry.id}": setup`, this.hookTimeoutMs, () => (setup as (ctx: ModuleContext) => unknown)(context));
        } catch (err) {
          throw new StepError(`module "${entry.id}": setup (default export of ${manifest.backendEntryPath}) failed: ${sentence(err)}`, 'Fix the backend, then register the module again.', err);
        }
        writeLoadedVersion(this.options.configDir, entry.id, manifest.version);
        writeBuildRecord(this.options.configDir, entry.id, buildRecord);
      } catch (err) {
        // Routes, timers and listeners registered before the failure must not outlive it.
        moduleContext?.dispose();
        const step = err instanceof StepError ? err : new StepError(sentence(err), '', err);
        const fix = step.fix === '' ? '' : ` ${step.fix}`;
        if (existing === undefined) {
          throw new Error(`${step.message} The module is failed and nothing it registered is left behind.${fix}`);
        }
        if (notRestorable !== undefined) {
          throw new Error(`${step.message} The previous version (${existing.manifest.version}) was already torn down and is not restored: ${notRestorable}. The module is failed.${fix}`);
        }
        const outcome = await this.rollBack(existing, snapshot, step, manifestDir);
        progress.restored = outcome.restored;
        throw new Error(`${step.message} ${outcome.text}${fix}`);
      }
      if (snapshot !== undefined) {
        discardSnapshot(snapshot, (m) => this.warn(m));
      }

      const loadedModule: LoadedModule = {
        id: entry.id,
        manifest,
        manifestDir,
        build: buildId(manifest.version, buildRecord),
        source: registeredPath,
        ...(staleError === undefined ? {} : { staleError }),
        moduleContext,
        resolvedViews,
        dslLib,
        ...(scenariosUrl === undefined ? {} : { scenariosUrl }),
        ...(fonts === undefined ? {} : { fonts }),
        dataDir,
        hookContext,
        setup,
        instance,
        teardown: teardown as ModuleTeardownHook | undefined,
        release: releaseAll,
        held: existing === undefined ? [] : held,
      };
      this.loaded.set(entry.id, loadedModule);
      this.changed();
      this.keepCopy(entry.id, manifest.version, registeredPath, staleError);
      // Said once in the logs when the module loads; the answer of GET /api/modules is the live one. Not while the registry is being
      // loaded at startup: an optional provider that comes later in the registry would be reported as missing (see reportOptionalWarnings).
      if (!this.deferOptionalWarnings) {
        this.sayOptionalWarnings(loadedModule);
      }
      return loadedModule;
    } catch (err) {
      releaseAll();
      throw err;
    }
  }

  private warn(message: string): void {
    (this.options.onWarning ?? writeWarning)(message);
  }

  // Before an update replaces `existing`: a first copy of its data, or a refusal that leaves it running.
  private backUp(existing: LoadedModule): string {
    try {
      assertRoomToKeep(this.options.configDir, existing.id);
      return takeSnapshot(this.options.configDir, existing.id, existing.dataDir);
    } catch (err) {
      throw new Error(`module "${existing.id}": the update was not started and version ${existing.manifest.version} keeps running: ${sentence(err)}`);
    }
  }

  // After an update of `previous` failed: restores its data from `snapshot` (undefined when the data was not touched) and sets
  // the same loaded code up again. Never throws: `text` says what happened and where the data is.
  private async rollBack(previous: LoadedModule, snapshot: string | undefined, failure: StepError, newManifestDir: string): Promise<{ restored: boolean; text: string }> {
    const { id, dataDir } = previous;
    const version = previous.manifest.version;
    let context: ModuleContext | undefined;
    let failedData: string | undefined;
    let dataRestored = false;
    try {
      if (snapshot !== undefined) {
        failedData = restoreData(this.options.configDir, id, dataDir, snapshot).failedData;
        dataRestored = true;
      }
      const restoredContext = createModuleContext(id, this.routeRegistry, dataDir, { fileVersion });
      context = restoredContext;
      const instance = await runWithTimeout(`module "${id}": setup of the previous version`, this.hookTimeoutMs, () => (previous.setup as (ctx: ModuleContext) => unknown)(restoredContext));
      this.loaded.set(id, { ...previous, moduleContext: restoredContext, instance, held: [] });
      this.changed();
    } catch (err) {
      context?.dispose();
      let where = `The data is in ${dataDir}.`;
      // A restore that failed says itself where each set of data is.
      if (snapshot !== undefined) {
        const left = failedData === undefined ? '' : ` What the failed update left is in ${failedData}.`;
        where = dataRestored ? `The data from before the update is in ${snapshot} (and was restored to ${dataDir}).${left}` : '';
      }
      return { restored: false, text: `Putting version ${version} back failed too: ${sentence(err)} The module is failed. ${where}`.trimEnd() };
    }

    const notes = [`Version ${version} was put back and runs again (same loaded code set up again: state kept at the top level of its backend, outside setup, was not reset).`];
    if (snapshot === undefined) {
      notes.push('Its data was not touched.');
    } else {
      notes.push(failedData === undefined ? 'The failed update had not changed its data.' : `Its data was restored; what the failed update left is kept in ${failedData}.`);
      if (failure.timedOut) {
        notes.push(`The timed-out step may still be running and write into the restored data: a copy from before the update is kept in ${snapshot}.`);
      } else {
        discardSnapshot(snapshot, (m) => this.warn(m));
      }
    }
    if (!fs.existsSync(previous.manifestDir)) {
      notes.push(`The folder of version ${version}, ${previous.manifestDir}, is gone: its front-end files cannot be served until a good build is registered.`);
    } else if (path.resolve(previous.manifestDir) === path.resolve(newManifestDir)) {
      notes.push(`Both builds use the folder ${previous.manifestDir}: the front-end files served from it (components, stylesheet, fonts, scenarios) are the ones on disk now, possibly the new ones.`);
    }
    return { restored: true, text: notes.join(' ') };
  }

  // After a successful load: keeps a copy of the folder of the manifest (unless the same version is there), or, when the module runs from the
  // copy, says so once. Neither can fail the load: a copy that cannot be written is a warning that names the fix.
  private keepCopy(id: string, version: string, registeredPath: string, staleError: string | undefined): void {
    const warn = this.options.onWarning ?? writeWarning;
    if (staleError !== undefined) {
      if (!this.staleSaid.has(id)) {
        this.staleSaid.add(id);
        warn(
          `module "${id}" runs from its kept copy (version ${version}): the registered manifest ${registeredPath} does not exist. ` +
            `Fix: re-register the module with the path of its current manifest (GET /api/modules lists it under "failed", cause "stale").`,
        );
      }
      return;
    }
    try {
      storeModuleCopy(this.options.configDir, id, registeredPath, version);
    } catch (err) {
      warn(getErrorMessage(err));
    }
  }

  // Imports a backend or hook file and returns its default export, which must be a function.
  private async importFunction(id: string, version: string, manifestPath: string, field: string, declared: string, what: string): Promise<ImportedFile> {
    const file = path.resolve(path.dirname(manifestPath), declared);
    if (!fs.existsSync(file)) {
      throw new Error(`module "${id}": ${what} ${file} (${field} in ${manifestPath}) does not exist. Fix: rebuild the module with "app-core-cli package", or correct the path.`);
    }
    // mtime+size are part of the key: an update pushed without a version bump must still load the new code.
    const { mtimeMs, size } = fs.statSync(file);
    // Native Node caches a CommonJS file by path and ignores the query below, so a rewritten .cjs (what
    // "package" emits) would keep serving the old code: drop its cache entry first. Node keys that cache by the REAL
    // path, which differs from `file` when a folder on the way is a link (a global npm prefix that is a junction, nvm):
    // drop both, or the update would never be seen.
    let mod: BackendEntryExports;
    let release: (() => void) | undefined;
    try {
      if (isUnloadable(file)) {
        // A CommonJS file is loaded with require so that the copy a previous load made can be let go of; import() keeps every
        // copy it made until the process ends. What import() gives for such a file is { default: module.exports }.
        const loaded = await runWithTimeout(`module "${id}": load of ${file}`, this.hookTimeoutMs, async () => loadCommonJs(file));
        release = loaded.release;
        mod = { default: loaded.exports } as BackendEntryExports;
      } else {
        const specifier = `${pathToFileURL(file).href}?v=${encodeURIComponent(version)}&m=${mtimeMs}-${size}`;
        mod = (await runWithTimeout(`module "${id}": import of ${file}`, this.hookTimeoutMs, () => import(specifier))) as BackendEntryExports;
      }
    } catch (err) {
      throw new Error(`module "${id}": cannot import ${what} ${file} (${field}): ${sentence(err)} The running version, if any, keeps serving.`);
    }
    if (typeof mod.default !== 'function') {
      release?.();
      throw new Error(
        `module "${id}": ${what} ${file} (${field}) must default-export a function (ctx) => void, got ${describeDefault(mod.default)}. ` +
          'For a CJS bundle add the footer `module.exports = module.exports.default;` ("app-core-cli package" does it); for ESM write `export default function (ctx) {}`.',
      );
    }
    return {
      fn: mod.default as ImportedFunction,
      release,
      held: isUnloadable(file)
        ? undefined
        : `${what} ${file} is an ES module: Node cannot unload it, so every update keeps the previous copy in memory until the server restarts. Ship a CommonJS file (app-core-cli package writes api-backend/backend.cjs) and updates release it.`,
    };
  }

  // Runs the instance's teardown (errors and timeouts are logged, never thrown: an instance that cannot
  // tear down must still be replaced or removed), then disposes its context, lets go of the loaded copies of its files and
  // drops it. A CommonJS backend is freed with them; an ES module is not (Node never unloads one), see `held`.
  private async stopInstance(mod: LoadedModule, reason: ModuleTeardownReason): Promise<void> {
    try {
      const teardown = mod.teardown;
      if (teardown !== undefined) {
        const context: ModuleTeardownContext = { ...mod.hookContext, reason, instance: mod.instance };
        await runWithTimeout(`module "${mod.id}": teardown`, this.hookTimeoutMs, () => teardown(context));
      }
    } catch (err) {
      (this.options.onWarning ?? writeWarning)(`module "${mod.id}": teardown of version ${mod.manifest.version} failed, the module is unloaded anyway: ${getErrorMessage(err)}`);
    } finally {
      mod.moduleContext.dispose();
      mod.release();
      this.loaded.delete(mod.id);
      this.changed();
    }
  }

  // The copy of a backend that was let go of is garbage that V8 would keep until its heap limit is near. Called once the operation
  // is over (while it runs, the update still refers to the old module). The collection itself runs on the next turn of the event loop.
  // A Node that cannot do it costs memory, not the update: said once.
  private collectReleased(): void {
    collectGarbage((err) => {
      if (!this.gcWarned) {
        this.gcWarned = true;
        (this.options.onWarning ?? writeWarning)(`the memory of a replaced module is left to V8 (no garbage collection after an update): ${getErrorMessage(err)}`);
      }
    });
  }

  private serialize<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const run = (this.queues.get(id) ?? Promise.resolve()).then(fn);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    this.queues.set(id, tail);
    void tail.then(() => {
      if (this.queues.get(id) === tail) {
        this.queues.delete(id);
      }
    });
    return run;
  }

  // Every problem that keeps a module from loading or staying loaded: a required module that is missing or
  // outside its range, a contribution to a slot its provider does not expose or a $type the slot does not
  // accept, and a require cycle with the modules that are loaded.
  private findProblems(id: string, manifest: Manifest, resolvedViews: LoadedModule['resolvedViews']): ContributionProblem[] {
    const problems = validateContributions({
      moduleId: id,
      requires: manifest.requires,
      optionalRequires: manifest.optionalRequires,
      contributions: resolvedViews.map((v, index) => ({ index, slot: v.slot, rootType: rootTypeOf(v.view) })),
      tabs: tabContributionsOf(manifest.extensionPoints),
      selfExpose: manifest.expose,
      lookup: (providerId) => this.lookupLoaded(providerId),
      mode: 'load',
    });
    for (const providerId of Object.keys(manifest.requires ?? {})) {
      const cycle = this.cycleThrough(id, providerId);
      if (cycle !== undefined) {
        problems.push({
          about: 'manifest',
          problem: `requires "${providerId}", which requires "${id}" in turn: require cycle (${cycle.join(' -> ')})`,
          fix: 'Remove one of the "requires" in the cycle (extract what the modules share into a third module).',
        });
      }
    }
    return problems;
  }

  // The path id -> provider -> ... -> id through the loaded modules' `requires`, or undefined when there is none.
  private cycleThrough(id: string, providerId: string): string[] | undefined {
    const visited = new Set<string>();
    const walk = (current: string, trail: string[]): string[] | undefined => {
      if (current === id) {
        return trail;
      }
      if (visited.has(current)) {
        return undefined;
      }
      visited.add(current);
      for (const next of Object.keys(this.loaded.get(current)?.manifest.requires ?? {})) {
        const found = walk(next, [...trail, next]);
        if (found !== undefined) {
          return found;
        }
      }
      return undefined;
    };
    return walk(providerId, [id, providerId]);
  }

  private checkDslLib(id: string, manifest: Manifest, manifestDir: string): DslLibUrls | undefined {
    const dslLib = resolveDslLib(id, manifest, manifestDir);
    if (manifest.dslLib === undefined) {
      return undefined;
    }
    const shared = this.options.sharedSource === undefined ? { versions: this.options.sharedVersions, origin: this.options.sharedOrigin } : this.options.sharedSource();
    const { unverified } = checkSharedRanges(manifest.dslLib.shared, shared?.versions, shared?.origin);
    if (unverified.length > 0) {
      (this.options.onWarning ?? writeWarning)(
        `module "${id}": cannot verify dslLib.shared for ${unverified.join(', ')} (no build-info.json with these versions next to the served frontend; run "npm run build:full").`,
      );
    }
    return dslLib;
  }

  // The loaded modules that list `providerId` in their `requires`, in load order.
  private dependentsOf(providerId: string): LoadedModule[] {
    return [...this.loaded.values()].filter((m) => m.manifest.requires?.[providerId] !== undefined);
  }

  // Unloads (teardown reason "dependency") every loaded module that requires `providerId`, transitively,
  // each one after the modules that require it, and records each as failed with `cause: requirement`.
  // Their registry entries are untouched: they come back when the provider does.
  private async cascadeUnload(providerId: string, loss: ProviderLoss, report: ChangeReport): Promise<void> {
    for (const dependent of this.dependentsOf(providerId)) {
      await this.serialize(dependent.id, async () => {
        const current = this.loaded.get(dependent.id);
        if (current === undefined || current.manifest.requires?.[providerId] === undefined) {
          return;
        }
        await this.takeDown(current, lossMessage(providerId, loss), report);
      });
    }
  }

  // Inside the module's lock: its own dependents first, then the module, recorded as failed with `reason`.
  private async takeDown(mod: LoadedModule, reason: string, report: ChangeReport): Promise<void> {
    await this.cascadeUnload(mod.id, { kind: 'failed', detail: firstLine(reason) }, report);
    if (this.loaded.get(mod.id) !== mod) {
      return;
    }
    await this.stopInstance(mod, 'dependency');
    this.recordFailure({ id: mod.id, source: { type: 'file', path: mod.source } }, reason, 'requirement');
    report.cascaded.push(mod.id);
  }

  // After `providerId` was loaded in a new version: each module that requires it is checked again with the
  // same rules as at load (range, exposed slots, accepted root $type). Incompatible ones are unloaded and failed
  // with the reason; compatible ones are not touched.
  private async revalidateDependents(providerId: string, report: ChangeReport): Promise<void> {
    for (const dependent of this.dependentsOf(providerId)) {
      await this.serialize(dependent.id, async () => {
        const current = this.loaded.get(dependent.id);
        if (current === undefined) {
          return;
        }
        const problems = this.findProblems(current.id, current.manifest, current.resolvedViews);
        if (problems.length === 0) {
          return;
        }
        const version = this.loaded.get(providerId)?.manifest.version ?? 'a new version';
        const reason =
          formatContributionProblems(current.id, problems, `cannot stay loaded after "${providerId}" was updated to ${version}`) +
          '\nThis module is loaded again automatically once the contract holds again.';
        await this.takeDown(current, reason, report);
      });
    }
  }

  // Loads again the failed modules whose failure is a requirement and whose required modules are all loaded now,
  // providers before dependents, until a whole pass loads nothing more. A retry that fails again updates the
  // module's failed message. Each pass loads at least one module or stops, so it always ends.
  async recoverFailed(report: ChangeReport = newChangeReport()): Promise<string[]> {
    const recovered: string[] = [];
    if (this.shuttingDown) {
      return recovered;
    }
    // A module unloaded by this very change was just evaluated: retrying it now would only repeat the message.
    const justCascaded = new Set(report.cascaded);
    for (let progress = true; progress; ) {
      progress = false;
      const candidates = [...this.failed.values()].filter((f) => f.cause === 'requirement' && !this.loaded.has(f.id) && !justCascaded.has(f.id));
      for (const candidate of orderByRequires(candidates, (f) => readRequiredIds(f.source)).ordered) {
        if (readRequiredIds(candidate.source).some((id) => !this.loaded.has(id))) {
          continue;
        }
        const entry: RegistryEntry = { id: candidate.id, source: { type: 'file', path: candidate.source } };
        const ok = await this.serialize(candidate.id, async () => {
          if (this.loaded.has(candidate.id) || this.failed.get(candidate.id)?.cause !== 'requirement') {
            return false;
          }
          try {
            await this.attempt(entry, newChangeReport());
            return true;
          } catch {
            // attempt() recorded the new failure on the module; it stays listed under "failed" with its message.
            return false;
          }
        });
        if (ok) {
          recovered.push(candidate.id);
          report.recovered.push(candidate.id);
          progress = true;
        }
      }
    }
    return recovered;
  }

  // Runs the module's teardown (reason "unload"), then disposes it, after unloading the modules that require it.
  // Teardown failures are logged on stderr and never block it.
  unload(id: string, report: ChangeReport = newChangeReport()): Promise<void> {
    return this.serialize(id, async () => {
      await this.unloadNow(id, 'unload', { kind: 'unloaded' }, report);
    });
  }

  private async unloadNow(id: string, reason: ModuleTeardownReason, loss: ProviderLoss, report: ChangeReport): Promise<void> {
    if (this.loaded.has(id)) {
      await this.cascadeUnload(id, loss, report);
    }
    const existing = this.loaded.get(id);
    if (existing) {
      await this.stopInstance(existing, reason);
    }
  }

  // Unload (teardown reason "unregister", dependents first) plus clearing any recorded failure and the persisted
  // version (a module removed on purpose must not keep a stale previous version); returns whether the manager
  // knew the id at all. The module's dataDir is never deleted. Failed modules that can load now are then loaded.
  async forget(id: string, report: ChangeReport = newChangeReport()): Promise<boolean> {
    const known = await this.serialize(id, async () => {
      const wasKnown = this.loaded.has(id) || this.failed.has(id);
      await this.unloadNow(id, 'unregister', { kind: 'unregistered' }, report);
      this.failed.delete(id);
      this.staleSaid.delete(id);
      this.changed();
      clearModuleState(this.options.configDir, id);
      removeModuleCopy(this.options.configDir, id);
      return wasKnown;
    });
    await this.recoverFailed(report);
    if (known) {
      this.collectReleased();
    }
    return known;
  }

  // Server shutdown: teardown + dispose of every loaded module, level by level: the modules nobody requires
  // first, all of one level at the same time (each with its own timeout), then the ones they required, so a
  // module always goes before its providers. Idempotent; state files are kept (a restart is not an update) and
  // nothing is recorded as failed.
  async shutdown(): Promise<void> {
    this.shuttingDown = true;
    try {
      for (;;) {
        const remaining = [...this.loaded.values()];
        if (remaining.length === 0) {
          return;
        }
        const required = new Set(remaining.flatMap((m) => Object.keys(m.manifest.requires ?? {})));
        const level = remaining.filter((m) => !required.has(m.id));
        // A require cycle among loaded modules is refused at load; should one exist, stop everything at once rather than loop.
        const batch = level.length === 0 ? remaining : level;
        await Promise.all(
          batch.map((m) =>
            this.serialize(m.id, async () => {
              const existing = this.loaded.get(m.id);
              if (existing) {
                await this.stopInstance(existing, 'shutdown');
              }
            }),
          ),
        );
      }
    } finally {
      this.shuttingDown = false;
    }
  }
}
