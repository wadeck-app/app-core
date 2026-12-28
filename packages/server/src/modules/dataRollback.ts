import * as fs from 'node:fs';
import * as path from 'node:path';
import { getErrorMessage } from '../util/errors.js';
import { resolveOwnDataDir } from './moduleState.js';

// Snapshots of a module's dataDir, taken around an update so that the previous version can be put back (see ModuleManager.load).
// <configDir>/module-rollback/<id>/<time>-before-update is a snapshot, <time>-failed-update the data a failed update left.
const ROLLBACK_DIR = 'module-rollback';

// How many folders may be kept for one module. A successful or cleanly rolled back update keeps none; when the limit is reached,
// updates of that module are refused: app-core does not delete data to make room.
export const MAX_KEPT_ROLLBACK_FOLDERS = 5;

export function rollbackDir(configDir: string, id: string): string {
  return path.join(configDir, ROLLBACK_DIR, id);
}

// Why app-core must not restore this data folder (it is not only this module instance's), or undefined when it can.
export function whyNotRestorable(configDir: string, id: string, dataDir: string): string | undefined {
  if (path.resolve(dataDir) !== path.resolve(resolveOwnDataDir(configDir, id))) {
    return `its data folder ${dataDir} is shared with another instance (data-links.json), and app-core does not restore data another instance writes`;
  }
  if (fs.lstatSync(dataDir).isSymbolicLink()) {
    return `its data folder ${dataDir} is a link, and app-core does not copy or move the folder behind a link`;
  }
  return undefined;
}

export function assertRoomToKeep(configDir: string, id: string): void {
  const dir = rollbackDir(configDir, id);
  const kept = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  if (kept.length >= MAX_KEPT_ROLLBACK_FOLDERS) {
    throw new Error(`${dir} already holds ${kept.length} folders kept from failed updates (limit ${MAX_KEPT_ROLLBACK_FOLDERS}). Take what you need from them, delete them, then register the module again.`);
  }
}

let sequence = 0;

// A new folder name, sorted by time. `kind` says what it holds.
function newKeptPath(configDir: string, id: string, kind: 'before-update' | 'failed-update'): string {
  sequence += 1;
  const time = new Date().toISOString().replace(/[:.]/g, '-');
  return path.join(rollbackDir(configDir, id), `${time}-${process.pid}-${sequence}-${kind}`);
}

function copy(from: string, to: string): void {
  fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true });
}

// Copies the data folder; returns the snapshot. A partial copy is removed and the cause thrown.
export function takeSnapshot(configDir: string, id: string, dataDir: string): string {
  const snapshot = newKeptPath(configDir, id, 'before-update');
  try {
    fs.mkdirSync(path.dirname(snapshot), { recursive: true });
    copy(dataDir, snapshot);
  } catch (err) {
    let left = '';
    try {
      fs.rmSync(snapshot, { recursive: true, force: true });
    } catch (removeErr) {
      left = ` The partial copy ${snapshot} could not be removed (${getErrorMessage(removeErr)}): delete it by hand.`;
    }
    throw new Error(
      `cannot back up its data folder ${dataDir} to ${snapshot}: ${getErrorMessage(err).replace(/\.?$/, '.')}${left} ` +
        'Fix: close what locks a file of that folder, or free disk space, then register the module again.',
    );
  }
  return snapshot;
}

// Removes a snapshot that is no longer needed; one that cannot be removed is a warning, not a failed update.
export function discardSnapshot(snapshot: string, warn: (message: string) => void): void {
  try {
    fs.rmSync(snapshot, { recursive: true, force: true });
    // Fails, harmlessly, when other folders are kept there.
    if (fs.readdirSync(path.dirname(snapshot)).length === 0) {
      fs.rmdirSync(path.dirname(snapshot));
    }
  } catch (err) {
    warn(`cannot remove the data backup ${snapshot}: ${getErrorMessage(err)}. Delete it by hand: it counts in the limit of ${MAX_KEPT_ROLLBACK_FOLDERS} kept folders.`);
  }
}

function sameTree(a: string, b: string): boolean {
  const left = fs.lstatSync(a);
  const right = fs.lstatSync(b);
  if (left.isSymbolicLink() || right.isSymbolicLink()) {
    return left.isSymbolicLink() && right.isSymbolicLink() && fs.readlinkSync(a) === fs.readlinkSync(b);
  }
  if (left.isDirectory() || right.isDirectory()) {
    if (!left.isDirectory() || !right.isDirectory()) {
      return false;
    }
    const names = fs.readdirSync(a).sort();
    const others = fs.readdirSync(b).sort();
    return names.length === others.length && names.every((name, i) => name === others[i] && sameTree(path.join(a, name), path.join(b, name)));
  }
  return left.size === right.size && fs.readFileSync(a).equals(fs.readFileSync(b));
}

export interface RestoredData {
  // Where the data of the failed update was moved; undefined when the update had not changed the data.
  failedData?: string;
}

// Puts the data folder back as in `snapshot`, which is left in place (the caller discards it once the previous version runs).
// What the failed update left is moved aside, never deleted. Throws saying where each set of data is.
export function restoreData(configDir: string, id: string, dataDir: string, snapshot: string): RestoredData {
  let failedData: string | undefined;
  try {
    if (fs.existsSync(dataDir)) {
      if (sameTree(dataDir, snapshot)) {
        return {};
      }
      const aside = newKeptPath(configDir, id, 'failed-update');
      fs.renameSync(dataDir, aside);
      failedData = aside;
    }
    copy(snapshot, dataDir);
  } catch (err) {
    const current = failedData === undefined ? `The data left by the failed update is still in ${dataDir}.` : `The data left by the failed update is in ${failedData}; ${dataDir} may be incomplete.`;
    throw new Error(`cannot restore the data folder ${dataDir}: ${getErrorMessage(err).replace(/\.?$/, '.')} ${current} The data from before the update is in ${snapshot}.`);
  }
  return failedData === undefined ? {} : { failedData };
}
