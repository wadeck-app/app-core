import * as fs from 'node:fs';
import * as path from 'node:path';
import { getErrorMessage } from '../util/errors.js';
import { MODULE_ID_PATTERN, MODULE_ID_RULE } from '../manifest/moduleId.js';
import { PROFILE_DEFAULTS } from '../config/profile.js';

// Per-module state under the config dir. The module id is validated (MODULE_ID_PATTERN) before it gets
// here, so it never contains a path separator. The folder of the instance itself, links ignored.
export function resolveOwnDataDir(configDir: string, id: string): string {
  return path.join(configDir, 'data', id);
}

export const DATA_LINKS_FILE = 'data-links.json';

// `<config dir>/data-links.json`: {"agent-manager": "prod"} makes this instance use the data folder of the prod (or dev) instance for that module, so
// two instances show the same saved state (the groups of agents). Read on each call (a few bytes); a bad file is an error that names it, never the own folder
// by default: the module would silently start empty.
function readDataLinks(configDir: string): Record<string, 'prod' | 'dev'> {
  const file = path.join(configDir, DATA_LINKS_FILE);
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return {};
    }
    throw new Error(`Cannot read ${file}: ${getErrorMessage(err)}. Fix its permissions, or delete the file to stop sharing data between instances.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`${file} is not valid JSON (${getErrorMessage(err)}). Write {"<module id>": "prod"} or delete the file.`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${file} must be a JSON object like {"agent-manager": "prod"}. Fix it or delete the file.`);
  }
  const links: Record<string, 'prod' | 'dev'> = {};
  for (const [moduleId, target] of Object.entries(parsed)) {
    if (!MODULE_ID_PATTERN.test(moduleId)) {
      throw new Error(`${file}: "${moduleId}" is not a module id (it must ${MODULE_ID_RULE}). Fix the key or delete the entry.`);
    }
    if (target !== 'prod' && target !== 'dev') {
      throw new Error(`${file}: "${moduleId}" must be "prod" or "dev" (the instance whose data it uses), got ${JSON.stringify(target)}.`);
    }
    links[moduleId] = target;
  }
  return links;
}

// Where a module keeps what it saves: its own folder, or the one of the instance named in data-links.json.
export function resolveDataDir(configDir: string, id: string): string {
  const target = readDataLinks(configDir)[id];
  if (target === undefined) {
    return resolveOwnDataDir(configDir, id);
  }
  const otherConfigDir = path.join(path.dirname(configDir), PROFILE_DEFAULTS[target].configDirName);
  if (path.resolve(otherConfigDir) === path.resolve(configDir)) {
    throw new Error(`${path.join(configDir, DATA_LINKS_FILE)}: "${id}" points at this very instance ("${target}"): a link must name the OTHER instance. Fix it or delete the entry.`);
  }
  return resolveOwnDataDir(otherConfigDir, id);
}

export function resolveStatePath(configDir: string, id: string): string {
  return path.join(configDir, 'state', `${id}.json`);
}

// The last version of the module that loaded successfully; null on first install.
// A state file that cannot be read is an error: guessing "first install" would skip a needed migrate.
export function readPreviousVersion(configDir: string, id: string): string | null {
  const file = resolveStatePath(configDir, id);
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw new Error(`module "${id}": cannot read its state file ${file}: ${getErrorMessage(err)}. Fix the file permissions, or delete the file to load the module as a first install (migrate will not run).`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw corrupt(id, file, `is not valid JSON (${getErrorMessage(err)})`);
  }
  const version = typeof parsed === 'object' && parsed !== null ? (parsed as { version?: unknown }).version : undefined;
  if (typeof version !== 'string' || version === '') {
    throw corrupt(id, file, 'has no "version" string');
  }
  return version;
}

function corrupt(id: string, file: string, why: string): Error {
  return new Error(
    `module "${id}": its state file ${file} ${why}. app-core wrote it to remember the last loaded version. ` +
      `Fix: restore it to {"version":"<last loaded version>"}, or delete it to load the module as a first install (migrate will not run).`,
  );
}

// Written only after a successful setup, through a temp file so a crash never leaves half a file.
export function writeLoadedVersion(configDir: string, id: string, version: string): void {
  const file = resolveStatePath(configDir, id);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify({ version })}\n`);
    fs.renameSync(temp, file);
  } catch (err) {
    throw new Error(`module "${id}": cannot record the loaded version in ${file}: ${getErrorMessage(err)}. Fix the permissions of ${path.dirname(file)}, then register the module again.`);
  }
}

export function clearModuleState(configDir: string, id: string): void {
  const file = resolveStatePath(configDir, id);
  try {
    fs.rmSync(file, { force: true });
  } catch (err) {
    throw new Error(`module "${id}": cannot delete its state file ${file}: ${getErrorMessage(err)}. Delete it by hand so a later install of the module is not seen as an update.`);
  }
}
