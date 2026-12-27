import * as fs from 'node:fs';
import * as path from 'node:path';
import { getErrorMessage } from '../util/errors.js';

// A copy of the folder of the last manifest that loaded, kept under <configDir>/module-cache/<id>/: the owner of a module replaces its
// versioned folders within minutes, and a registered path that is gone must not take the module down (see ModuleManager.load).
const CACHE_DIR = 'module-cache';
const META_FILE = '.app-core-cache.json';

interface CacheMeta {
  // The name of the manifest file inside the copy.
  manifest: string;
  version: string;
}

export function moduleCacheDir(configDir: string, id: string): string {
  return path.join(configDir, CACHE_DIR, id);
}

// The manifest inside the copy of `id`, or undefined when there is no usable copy.
export function cachedManifestPath(configDir: string, id: string): string | undefined {
  const dir = moduleCacheDir(configDir, id);
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(dir, META_FILE), 'utf8')) as Partial<CacheMeta>;
    if (typeof meta.manifest !== 'string') {
      return undefined;
    }
    const manifest = path.join(dir, meta.manifest);
    return fs.existsSync(manifest) ? manifest : undefined;
  } catch {
    return undefined;
  }
}

function sameAsCache(configDir: string, id: string, manifestPath: string, version: string): boolean {
  const cached = cachedManifestPath(configDir, id);
  if (cached === undefined) {
    return false;
  }
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(moduleCacheDir(configDir, id), META_FILE), 'utf8')) as CacheMeta;
    return meta.version === version && fs.readFileSync(cached).equals(fs.readFileSync(manifestPath));
  } catch {
    return false;
  }
}

// Copies the folder of `manifestPath` unless the same version (same manifest bytes) is already there. Written to a sibling folder, then
// swapped in, so what is served is always a whole copy. Throws with the fix on failure: the caller says it, the load itself is not lost.
export function storeModuleCopy(configDir: string, id: string, manifestPath: string, version: string): boolean {
  if (sameAsCache(configDir, id, manifestPath, version)) {
    return false;
  }
  const target = moduleCacheDir(configDir, id);
  const temp = `${target}.tmp`;
  const old = `${target}.old`;
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.rmSync(temp, { recursive: true, force: true });
    fs.rmSync(old, { recursive: true, force: true });
    fs.cpSync(path.dirname(manifestPath), temp, { recursive: true });
    const meta: CacheMeta = { manifest: path.basename(manifestPath), version };
    fs.writeFileSync(path.join(temp, META_FILE), `${JSON.stringify(meta)}\n`);
    if (fs.existsSync(target)) {
      fs.renameSync(target, old);
    }
    fs.renameSync(temp, target);
    fs.rmSync(old, { recursive: true, force: true });
    return true;
  } catch (err) {
    fs.rmSync(temp, { recursive: true, force: true });
    throw new Error(`module "${id}": cannot keep a copy of ${path.dirname(manifestPath)} in ${target}: ${getErrorMessage(err)}. Fix the permissions or the free space of ${path.dirname(target)}.`);
  }
}

export function removeModuleCopy(configDir: string, id: string): void {
  const target = moduleCacheDir(configDir, id);
  try {
    for (const dir of [target, `${target}.tmp`, `${target}.old`]) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } catch (err) {
    throw new Error(`module "${id}": cannot delete its copy ${target}: ${getErrorMessage(err)}. Delete the folder by hand.`);
  }
}
