import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { getErrorMessage } from '../util/errors.js';

// The build of a module: "<version>#<n>", what a client compares to know it is stale. `n` grows when a load finds other files than
// the last one, so a restart of the server or a daemon registering the same files again keeps it. Kept in <configDir>/state/builds/,
// never removed: an id registered again must not reuse a number a page left open still holds.
export const MODULE_BUILD_HEADER = 'x-app-core-module-build';

export interface BuildRecord {
  hash: string;
  reload: number;
}

const recordPath = (configDir: string, id: string): string => path.join(configDir, 'state', 'builds', `${id}.json`);

// The content of what decides how a module behaves: its manifest (without `checked`, which says who checked it), backend, hooks and views.
export function hashModule(rawManifest: unknown, files: readonly string[], views: readonly string[]): string {
  const manifest = typeof rawManifest === 'object' && rawManifest !== null ? { ...rawManifest, checked: undefined } : rawManifest;
  const hash = createHash('sha1').update(JSON.stringify(manifest));
  for (const file of files) {
    hash.update('\0file\0').update(fs.readFileSync(file));
  }
  for (const view of views) {
    hash.update('\0view\0').update(view);
  }
  return hash.digest('base64url');
}

export function readBuildRecord(configDir: string, id: string): BuildRecord | undefined {
  const file = recordPath(configDir, id);
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined;
    }
    throw new Error(`module "${id}": cannot read its build file ${file}: ${getErrorMessage(err)}. Fix the file permissions, or delete the file.`);
  }
  let parsed: Partial<BuildRecord> | null = null;
  try {
    parsed = JSON.parse(text) as Partial<BuildRecord> | null;
  } catch {
    // Said below.
  }
  if (typeof parsed?.hash !== 'string' || !Number.isInteger(parsed.reload)) {
    throw new Error(`module "${id}": its build file ${file} is not {"hash":"...","reload":<number>}. Delete it, then register the module again (pages left open should then be reloaded).`);
  }
  return parsed as BuildRecord;
}

export function nextBuildRecord(previous: BuildRecord | undefined, hash: string): BuildRecord {
  return previous?.hash === hash ? previous : { hash, reload: (previous?.reload ?? 0) + 1 };
}

export function writeBuildRecord(configDir: string, id: string, record: BuildRecord): void {
  const file = recordPath(configDir, id);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(record)}\n`);
    fs.renameSync(temp, file);
  } catch (err) {
    throw new Error(`module "${id}": cannot record its build in ${file}: ${getErrorMessage(err)}. Fix the permissions of ${path.dirname(file)}, then register the module again.`);
  }
}

export const buildId = (version: string, record: BuildRecord): string => `${version}#${record.reload}`;
