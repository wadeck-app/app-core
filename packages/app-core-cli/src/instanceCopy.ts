import * as fs from 'node:fs';
import * as path from 'node:path';
import { MODULE_ID_PATTERN } from '@wadeck-app/app-core-server/moduleId';
import { PROFILE_DEFAULTS } from '@wadeck-app/app-core-server/profile';

// What the dev instance takes from the prod one when prod is retired (the user's decision of 2026-12-21: only the dev app-core runs). Always a COPY: the prod
// folder is never written, and the dev folder is backed up first.

export interface CopyItem {
  action: 'copy' | 'keep';
  what: string;
  reason: string;
  // Relative paths (under the config dir) to copy; the module whose link is dropped.
  paths: string[];
  unlink?: string;
}

export interface CopyPlan {
  from: string;
  to: string;
  items: CopyItem[];
}

const exists = (file: string): boolean => fs.existsSync(file);
const nonEmptyDir = (dir: string): boolean => exists(dir) && fs.statSync(dir).isDirectory() && fs.readdirSync(dir).length > 0;

function readLinks(dir: string): Record<string, string> {
  const file = path.join(dir, 'data-links.json');
  if (!exists(file)) {
    return {};
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed as Record<string, string>;
  } catch (err) {
    throw new Error(`${file} cannot be read (${(err as Error).message}). Fix it (it must look like {"agent-manager": "prod"}) or delete it, then run the copy again.`);
  }
}

// What would be copied, and what is kept as it is on the dev side, and why. Reads only.
export function planInstanceCopy(from: string, to: string): CopyPlan {
  if (!exists(from) || !fs.statSync(from).isDirectory()) {
    throw new Error(`The source config folder ${from} does not exist. Nothing to copy: check the path, or that prod ever ran on this machine.`);
  }
  const items: CopyItem[] = [];
  const links = readLinks(to);
  // Module registrations: where each module's built folder is. Same paths for both instances.
  const modulesDir = path.join(from, 'modules');
  for (const file of exists(modulesDir) ? fs.readdirSync(modulesDir).filter((f) => f.endsWith('.json')).sort() : []) {
    const id = file.slice(0, -'.json'.length);
    if (!MODULE_ID_PATTERN.test(id)) {
      continue;
    }
    const rel = `modules/${file}`;
    items.push(
      exists(path.join(to, rel))
        ? { action: 'keep', what: `registration of module ${id}`, reason: 'dev already registers it (its own path wins: hot reload)', paths: [] }
        : { action: 'copy', what: `registration of module ${id}`, reason: 'dev lacks it', paths: [rel] },
    );
  }
  // What each module saved, with its migration marker.
  const dataDir = path.join(from, 'data');
  for (const id of exists(dataDir) ? fs.readdirSync(dataDir).sort() : []) {
    if (!MODULE_ID_PATTERN.test(id) || !nonEmptyDir(path.join(dataDir, id))) {
      continue;
    }
    const paths = [`data/${id}`, ...(exists(path.join(from, 'state', `${id}.json`)) ? [`state/${id}.json`] : [])];
    if (links[id] === 'prod') {
      items.push({ action: 'copy', what: `data of module ${id} (replaces the link to prod)`, reason: 'dev reads it from prod today (data-links.json): it gets its own copy and the link is dropped', paths, unlink: id });
    } else if (nonEmptyDir(path.join(to, 'data', id))) {
      items.push({ action: 'keep', what: `data of module ${id}`, reason: 'dev already has data of its own for it', paths: [] });
    } else {
      items.push({ action: 'copy', what: `data of module ${id}`, reason: 'dev has none', paths });
    }
  }
  // The PIN: copied only when dev has none, so the same PIN opens both until prod is gone.
  if (exists(path.join(from, 'auth.json'))) {
    items.push(
      exists(path.join(to, 'auth.json'))
        ? { action: 'keep', what: 'PIN and auth secret', reason: 'dev already has a PIN', paths: [] }
        : { action: 'copy', what: 'PIN and auth secret', reason: 'dev has no PIN yet', paths: ['auth.json', ...(exists(path.join(from, 'auth-secret')) ? ['auth-secret'] : [])] },
    );
  }
  return { from, to, items };
}

// A server of this config folder is alive (its port file names a running pid).
export function serverRunning(configDir: string): boolean {
  const file = path.join(configDir, 'server.port.json');
  if (!exists(file)) {
    return false;
  }
  try {
    const { pid } = JSON.parse(fs.readFileSync(file, 'utf8')) as { pid?: number };
    if (typeof pid !== 'number') {
      return false;
    }
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export interface ApplyOptions {
  now: Date;
  isRunning?: (configDir: string) => boolean;
}

export function applyInstanceCopy(from: string, to: string, options: ApplyOptions): { backupDir: string; plan: CopyPlan; copied: string[] } {
  const isRunning = options.isRunning ?? serverRunning;
  for (const dir of [from, to]) {
    if (isRunning(dir)) {
      throw new Error(`The app-core of ${dir} is running: it would write while its folder is copied. Nothing was copied. Stop it (for the dev one: orch stop-job / stop its process), then run the copy again.`);
    }
  }
  const plan = planInstanceCopy(from, to);
  const backupDir = `${to}.backup-${options.now.toISOString().replace(/\.\d+Z$/, '').replace(/:/g, '-')}`;
  if (exists(backupDir)) {
    throw new Error(`The backup folder ${backupDir} already exists. Nothing was copied: move it away or wait a second, then run again.`);
  }
  if (exists(to)) {
    fs.cpSync(to, backupDir, { recursive: true });
  } else {
    fs.mkdirSync(backupDir, { recursive: true });
  }
  const copied: string[] = [];
  for (const item of plan.items) {
    if (item.action !== 'copy') {
      continue;
    }
    for (const rel of item.paths) {
      const target = path.join(to, rel);
      fs.rmSync(target, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.cpSync(path.join(from, rel), target, { recursive: true });
      copied.push(rel);
    }
    if (item.unlink !== undefined) {
      const linksFile = path.join(to, 'data-links.json');
      const links = readLinks(to);
      delete links[item.unlink];
      if (Object.keys(links).length === 0) {
        fs.rmSync(linksFile);
      } else {
        fs.writeFileSync(linksFile, `${JSON.stringify(links, null, 2)}\n`);
      }
    }
  }
  return { backupDir, plan, copied };
}

export const INSTANCE_USAGE = 'app-core-cli instance copy [--from prod] [--to dev] [--apply]';

const dirOf = (home: string, profile: string): string => path.join(home, '.config', PROFILE_DEFAULTS[profile as 'prod' | 'dev'].configDirName);

// `app-core-cli instance copy`: prints the plan (nothing is written); --apply backs the target up and copies.
export function runInstance(args: string[], io: { stdout: { write(text: string): unknown }; stderr: { write(text: string): unknown }; homeDir: string; now?: Date }): number {
  const fail = (message: string): number => {
    io.stderr.write(`app-core-cli instance: ${message}\nUsage: ${INSTANCE_USAGE}\n`);
    return 1;
  };
  const [sub, ...rest] = args;
  if (sub !== 'copy') {
    return fail(sub === undefined ? 'a sub-command is needed (copy).' : `unknown sub-command "${sub}" (only copy exists).`);
  }
  let from = 'prod';
  let to = 'dev';
  let apply = false;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] as string;
    if (arg === '--apply') {
      apply = true;
    } else if (arg === '--from' || arg === '--to') {
      const value = rest[i + 1];
      if (value !== 'prod' && value !== 'dev') {
        return fail(`${arg} needs "prod" or "dev".`);
      }
      if (arg === '--from') from = value;
      else to = value;
      i++;
    } else {
      return fail(`unknown argument ${arg}.`);
    }
  }
  if (from === to) {
    return fail('--from and --to are the same instance.');
  }
  try {
    const fromDir = dirOf(io.homeDir, from);
    const toDir = dirOf(io.homeDir, to);
    const lines = (plan: CopyPlan): string => plan.items.map((i) => `  ${i.action === 'copy' ? 'COPY' : 'keep'}  ${i.what}: ${i.reason}`).join('\n');
    if (!apply) {
      const plan = planInstanceCopy(fromDir, toDir);
      io.stdout.write(`Plan (nothing written): ${from} (${fromDir}) -> ${to} (${toDir})\n${lines(plan) || '  nothing to copy'}\nRun again with --apply to do it (the ${to} folder is backed up first; both app-cores must be stopped).\n`);
      return 0;
    }
    const result = applyInstanceCopy(fromDir, toDir, { now: io.now ?? new Date() });
    io.stdout.write(`Done: ${from} -> ${to}. Backup of ${to}: ${result.backupDir}\n${lines(result.plan)}\n${from} was not touched.\n`);
    return 0;
  } catch (err) {
    return fail((err as Error).message);
  }
}
