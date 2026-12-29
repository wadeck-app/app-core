import * as fs from 'node:fs';
import * as path from 'node:path';
import { describeRegistration, registerModule, resolveAppCorePort, unregisterModule } from '@wadeck-app/app-core-sdk/register';
import { resolveProfile, type Profile } from '@wadeck-app/app-core-server/profile';
import { resolveConfigDir } from '@wadeck-app/app-core-server/configDir';
import { getErrorMessage } from '@wadeck-app/app-core-server/errors';
import { MODULE_ID_PATTERN } from '@wadeck-app/app-core-server/moduleId';
import { watchAndInstall } from '#install/installWatch.js';
import { DEFAULT_OUT_DIR, packageModule } from '#package/package.js';
import { LINK_USAGE, parseLinkValue, type Links } from '#providers/providers.js';

export const INSTALL_LOCAL_USAGE = `app-core-cli install-local <module-dir> [--profile dev|prod] [--version <v>] [--watch [--poll]] [--revert] [${LINK_USAGE}]...`;

// The cutover to "dev first" (a work in progress goes to the dev app-core, prod only gets published builds): done 2026-12-20, jobs app-core-dev / app-core-prod of the orchestrator.
// One switch, reversible: set it back to false (prod then accepts local installs again).
export const DEV_FIRST = true;

// What `install-local` leaves in <config dir>/local-installs/<id>.json: where the id pointed before, so that --revert goes back to it.
export interface LocalInstallRecord {
  id: string;
  // Absent when the id was not registered before: --revert then unregisters it.
  previousManifestPath?: string;
  localManifestPath: string;
  installedAt: string;
}

export interface InstallLocalDeps {
  env: NodeJS.ProcessEnv;
  stdout: { write(text: string): unknown };
  stderr: { write(text: string): unknown };
  now?: () => Date;
  // Overrides DEV_FIRST (tests).
  devFirst?: boolean;
  // Ends --watch; without it Ctrl+C does.
  signal?: AbortSignal;
  watchTiming?: { debounceMs: number; registryCheckMs: number };
}

interface Parsed {
  moduleDir: string;
  version: string | undefined;
  revert: boolean;
  watch: boolean;
  poll: boolean;
  profile?: string;
  links?: Links;
}

function parseArgs(args: string[]): Parsed {
  let moduleDir: string | undefined;
  let version: string | undefined;
  let revert = false;
  let watch = false;
  let poll = false;
  let profile: string | undefined;
  let links: Links | undefined;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] as string;
    if (arg === '--revert') {
      revert = true;
    } else if (arg === '--watch') {
      watch = true;
    } else if (arg === '--poll') {
      poll = true;
    } else if (arg === '--version') {
      version = args[++i];
      if (version === undefined || version.startsWith('--') || version.trim() === '') {
        throw new Error('--version needs a value, e.g. "app-core-cli install-local ./my-module --version 1.2.3".');
      }
    } else if (arg === '--profile') {
      profile = args[++i];
      if (profile === undefined || profile.startsWith('--')) {
        throw new Error('--profile needs a value: "dev" or "prod", e.g. "app-core-cli install-local ./my-module --profile dev".');
      }
    } else if (arg === '--link') {
      const [name, folder] = parseLinkValue(args[++i]);
      links = { ...links, [name]: folder };
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown option "${arg}". Usage: ${INSTALL_LOCAL_USAGE}`);
    } else if (moduleDir === undefined) {
      moduleDir = arg;
    } else {
      throw new Error(`Unexpected argument "${arg}": one module folder only. Usage: ${INSTALL_LOCAL_USAGE}`);
    }
  }
  if (moduleDir === undefined) {
    throw new Error(`The module folder is missing. Usage: ${INSTALL_LOCAL_USAGE}`);
  }
  if (revert && (version !== undefined || links !== undefined)) {
    throw new Error('--revert goes back to the previous registration and builds nothing: do not combine it with --version or --link. Run the install and the revert as two commands.');
  }
  if (poll && !watch) {
    throw new Error('--poll only changes how --watch sees changes: add --watch or remove --poll.');
  }
  if (revert && watch) {
    throw new Error('--revert and --watch contradict each other: run one of them.');
  }
  return { moduleDir, version, revert, watch, poll, ...(profile === undefined ? {} : { profile }), ...(links === undefined ? {} : { links }) };
}

// The id of the module comes from its source manifest, as `package` takes it.
function readModuleId(moduleDir: string): string {
  const file = path.join(moduleDir, 'manifest.json');
  if (!fs.existsSync(file)) {
    throw new Error(`${file} does not exist: ${moduleDir} is not a module folder. Pass the folder that holds the source manifest.json (app-core-cli init creates one).`);
  }
  let id: unknown;
  try {
    ({ id } = JSON.parse(fs.readFileSync(file, 'utf8')) as { id?: unknown });
  } catch (err) {
    throw new Error(`${file} is not valid JSON (${getErrorMessage(err)}). Fix it, then run the command again.`);
  }
  if (typeof id !== 'string' || !MODULE_ID_PATTERN.test(id)) {
    throw new Error(`${file} has no valid "id" (got ${JSON.stringify(id)}). Fix it, then run the command again.`);
  }
  return id;
}

const registryFile = (configDir: string, id: string): string => path.join(configDir, 'modules', `${id}.json`);
const recordFile = (configDir: string, id: string): string => path.join(configDir, 'local-installs', `${id}.json`);

// The manifest path the registry holds for the id; undefined when there is no entry.
function readRegisteredPath(configDir: string, id: string): string | undefined {
  const file = registryFile(configDir, id);
  if (!fs.existsSync(file)) {
    return undefined;
  }
  try {
    const entry = JSON.parse(fs.readFileSync(file, 'utf8')) as { source?: { path?: unknown } };
    return typeof entry.source?.path === 'string' ? entry.source.path : undefined;
  } catch (err) {
    throw new Error(`The registry file ${file} cannot be read (${getErrorMessage(err)}). Fix or delete it, then run the command again.`);
  }
}

function readRecord(configDir: string, id: string): LocalInstallRecord | undefined {
  const file = recordFile(configDir, id);
  if (!fs.existsSync(file)) {
    return undefined;
  }
  try {
    const record = JSON.parse(fs.readFileSync(file, 'utf8')) as LocalInstallRecord;
    if (typeof record.localManifestPath !== 'string') {
      throw new Error('"localManifestPath" is missing');
    }
    return record;
  } catch (err) {
    throw new Error(`The record ${file} cannot be read (${getErrorMessage(err)}). Delete it to forget the local install, or fix it.`);
  }
}

function writeRecord(configDir: string, record: LocalInstallRecord): void {
  const file = recordFile(configDir, record.id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
}

const samePath = (a: string, b: string): boolean => path.resolve(a) === path.resolve(b);

// The rule findings below error severity (`violations: ...` lines of `package`) are many on a module under development and block nothing: one line
// instead of one per rule on every run, with the command that lists them. Every other warning is kept as it is.
export function foldRuleHints(warnings: string[], moduleDir: string): string[] {
  const hints = warnings.filter((warning) => warning.startsWith('violations: '));
  const others = warnings.filter((warning) => !warning.startsWith('violations: '));
  return hints.length === 0 ? others : [...others, `${hints.length} rule hints that do not block (a rule below error severity); list them with: app-core-cli check ${moduleDir}`];
}

// UTC yyyyMMddHHmmss, in a semver prerelease: 0.0.0-local.20261220123045 is valid semver (no package warning) and each install is distinct.
export function localVersion(now: Date): string {
  return `0.0.0-local.${now.toISOString().replace(/\.\d+Z$/, '').replace(/[-:T]/g, '')}`;
}

export async function runInstallLocal(args: string[], deps: InstallLocalDeps): Promise<number> {
  const { env, stdout, stderr } = deps;
  const fail = (message: string): number => {
    stderr.write(`app-core-cli install-local: ${message}\n`);
    return 1;
  };
  try {
    const parsed = parseArgs(args);
    const moduleDir = path.resolve(parsed.moduleDir);
    const id = readModuleId(moduleDir);
    const devFirst = deps.devFirst ?? DEV_FIRST;
    // --profile, else APP_CORE_PROFILE, else the default (prod until the cutover, then dev). resolveProfile refuses a typo.
    const wanted = parsed.profile ?? (env['APP_CORE_PROFILE'] === undefined || env['APP_CORE_PROFILE'] === '' ? (devFirst ? 'dev' : 'prod') : env['APP_CORE_PROFILE']);
    let profile: Profile;
    try {
      profile = resolveProfile({ APP_CORE_PROFILE: wanted });
    } catch {
      return fail(`--profile / APP_CORE_PROFILE "${wanted}" is not valid: use "prod" or "dev".`);
    }
    if (profile === 'prod' && devFirst && !parsed.revert) {
      return fail('prod only gets published builds (once the CI of the module is green), never a local one. Install this one on the dev app-core: add --profile dev (or set APP_CORE_PROFILE=dev), and start it with APP_CORE_PROFILE=dev npm run dev:all in the app-core repo.');
    }
    const profiled = { ...env, APP_CORE_PROFILE: profile };
    const configDir = resolveConfigDir(profiled);
    stdout.write(`target: ${profile} (config ${configDir}, port ${resolveAppCorePort(profiled)})\n`);
    if (parsed.revert) {
      return await revert(id, configDir, profiled, deps, fail);
    }
    const installOnce = (): Promise<number> => install(parsed, moduleDir, id, configDir, profiled, deps, fail);
    let installed = false;
    const installAndNote = async (): Promise<number> => {
      const result = await installOnce();
      installed ||= readRecord(configDir, id) !== undefined;
      return result;
    };
    const code = await installAndNote();
    // Without a config dir there is no app-core to watch for; any other failure is what the next change can fix.
    if (!parsed.watch || !fs.existsSync(configDir)) {
      return code;
    }
    await watchAndInstall({
      moduleDir,
      poll: parsed.poll,
      install: installAndNote,
      registration: () => (installed ? registrationState(configDir, id) : 'local'),
      revertCommand: `app-core-cli install-local ${parsed.moduleDir} --revert`,
      stdout,
      stderr: deps.stderr,
      signal: deps.signal ?? interruptSignal(),
      ...deps.watchTiming,
    });
    return 0;
  } catch (err) {
    return fail(getErrorMessage(err));
  }
}

// No record after an install: --revert removed it.
function registrationState(configDir: string, id: string): 'local' | 'other' | 'reverted' {
  const record = readRecord(configDir, id);
  if (record === undefined) {
    return 'reverted';
  }
  const current = readRegisteredPath(configDir, id);
  // Nothing registered: app-core has not applied it yet, there is nothing to take back.
  return current === undefined || samePath(current, record.localManifestPath) ? 'local' : 'other';
}

function interruptSignal(): AbortSignal {
  const controller = new AbortController();
  process.once('SIGINT', () => controller.abort());
  process.once('SIGTERM', () => controller.abort());
  return controller.signal;
}

async function install(
  parsed: Parsed,
  moduleDir: string,
  id: string,
  configDir: string,
  env: NodeJS.ProcessEnv,
  { stdout, stderr, now }: InstallLocalDeps,
  fail: (message: string) => number,
): Promise<number> {
  // Nothing is created for a machine without app-core (the record would make a config dir where there is none).
  if (!fs.existsSync(configDir)) {
    return fail(`app-core is not installed here (${configDir} does not exist). Start app-core (app-core-cli serve) first.`);
  }
  const fromEnv = env['BUNDLE_VERSION']?.trim();
  const version = parsed.version ?? (fromEnv !== undefined && fromEnv !== '' ? fromEnv : localVersion((now ?? (() => new Date()))()));
  let packaged;
  try {
    packaged = await packageModule({ moduleDir, outDir: path.join(moduleDir, DEFAULT_OUT_DIR), version, links: parsed.links, development: env['APP_CORE_PROFILE'] === 'dev' });
  } catch (err) {
    return fail(`packaging failed, nothing was registered:\n${getErrorMessage(err)}`);
  }
  for (const warning of foldRuleHints(packaged.warnings, moduleDir)) {
    stderr.write(`warning: ${warning}\n`);
  }
  const localManifestPath = path.resolve(packaged.manifestPath);

  // What the id points to now. Still the local install of an earlier run: keep the path it replaced then, the published one.
  const current = readRegisteredPath(configDir, id);
  const earlier = readRecord(configDir, id);
  const keepsEarlier = earlier !== undefined && current !== undefined && samePath(current, earlier.localManifestPath);
  const previousManifestPath = keepsEarlier ? earlier.previousManifestPath : current;
  const record: LocalInstallRecord = {
    id,
    ...(previousManifestPath === undefined ? {} : { previousManifestPath }),
    localManifestPath,
    installedAt: (now ?? (() => new Date()))().toISOString(),
  };
  writeRecord(configDir, record);

  const outcome = await registerModule({ id, manifestPath: localManifestPath, env });
  const revertCommand = `app-core-cli install-local ${parsed.moduleDir} --revert`;
  if (outcome.status === 'registered') {
    stdout.write(
      `${describeRegistration(outcome, id)}\n` +
        `module ${id} version ${version}, now served from ${localManifestPath}\n` +
        (previousManifestPath === undefined
          ? 'It replaced nothing: "' + id + '" was not registered. --revert unregisters it.\n'
          : `It replaced ${previousManifestPath}${keepsEarlier ? ' (kept from the first local install)' : ''}.\n`) +
        `This lasts until the daemon of the module registers its installed path again (its next start). Go back now with: ${revertCommand}\n`,
    );
    return 0;
  }
  // Nothing changed for the app: put the record back as it was. A deferred or unconfirmed registration may have been applied: its record stays, so --revert works.
  if (outcome.status === 'refused' || outcome.status === 'skipped') {
    if (earlier === undefined) {
      fs.rmSync(recordFile(configDir, id), { force: true });
    } else {
      writeRecord(configDir, earlier);
    }
  }
  stderr.write(`${describeRegistration(outcome, id)}\n`);
  if (outcome.status === 'unconfirmed') {
    return fail('app-core did not confirm the registration. Check GET /api/modules (the module may still be loading), then run the command again or --revert.');
  }
  if (outcome.status === 'refused') {
    return fail(`app-core refused the module: ${outcome.reason}. Fix it and run the command again; the previous registration is untouched.`);
  }
  if (outcome.status === 'deferred') {
    return fail(`app-core is not running: the local build is left for its next start, not served yet. Start app-core (app-core-cli serve) first; ${revertCommand} undoes it.`);
  }
  return fail('app-core is not installed or not running. Start app-core (app-core-cli serve) first.');
}

async function revert(
  id: string,
  configDir: string,
  env: NodeJS.ProcessEnv,
  { stdout, stderr }: InstallLocalDeps,
  fail: (message: string) => number,
): Promise<number> {
  const record = readRecord(configDir, id);
  if (record === undefined) {
    return fail(`no local install of "${id}" is recorded (${recordFile(configDir, id)} does not exist): nothing to revert. "install-local" without --revert records one.`);
  }
  if (record.previousManifestPath === undefined) {
    const outcome = await unregisterModule({ id, env });
    stderr.write(`${describeRegistration(outcome, id)}\n`);
    if (outcome.status === 'unregistered' || outcome.status === 'cleared' || outcome.status === 'not-registered' || outcome.status === 'skipped') {
      fs.rmSync(recordFile(configDir, id), { force: true });
      stdout.write(`Reverted: "${id}" was not registered before the local install, it is not any more.\n`);
      return 0;
    }
    return fail(`could not unregister "${id}"; the record is kept. Check GET /api/modules, then run --revert again.`);
  }
  const outcome = await registerModule({ id, manifestPath: record.previousManifestPath, env });
  stderr.write(`${describeRegistration(outcome, id)}\n`);
  if (outcome.status === 'registered' || outcome.status === 'deferred') {
    fs.rmSync(recordFile(configDir, id), { force: true });
    stdout.write(
      `Reverted: "${id}" is back on ${record.previousManifestPath}.` +
        (outcome.status === 'deferred' ? ' app-core is not running: it loads that path at its next start.' : '') +
        '\n',
    );
    return 0;
  }
  return fail(
    outcome.status === 'refused'
      ? `app-core refused ${record.previousManifestPath}: ${outcome.reason}. The record is kept; fix it and run --revert again.`
      : `could not register ${record.previousManifestPath} (${outcome.status}). The record is kept; check GET /api/modules, then run --revert again.`,
  );
}
