import * as fs from 'node:fs';
import * as path from 'node:path';
import { PROFILE_DEFAULTS } from '@wadeck-app/app-core-server/profile';
import { MODULE_ID_PATTERN, MODULE_ID_RULE } from '@wadeck-app/app-core-server/moduleId';
import { resolveOwnDataDir } from '@wadeck-app/app-core-server/moduleState';

export interface CopyDataOptions {
  moduleId: string;
  fromConfigDir: string;
  toConfigDir: string;
  // Replace the data the target already has (the result is the source, nothing of the old data is kept).
  force: boolean;
}

function countFiles(dir: string): number {
  return fs.readdirSync(dir, { withFileTypes: true }).reduce((total, entry) => total + (entry.isDirectory() ? countFiles(path.join(dir, entry.name)) : 1), 0);
}

// One-way snapshot of the data folder of a module (`<config dir>/data/<id>`: what the module saves, e.g. the groups of agent-manager) from one app-core
// instance to another. Never shared live: a write on the dev copy must not reach prod.
export function copyModuleData(options: CopyDataOptions): { from: string; to: string; files: number } {
  if (!MODULE_ID_PATTERN.test(options.moduleId)) {
    throw new Error(`"${options.moduleId}" is not a module id (it must ${MODULE_ID_RULE}). Pass the id as shown by "app-core-cli" / the module list.`);
  }
  if (path.resolve(options.fromConfigDir) === path.resolve(options.toConfigDir)) {
    throw new Error(`The source and the target are the same config dir (${options.fromConfigDir}). Choose two different instances (--from prod --to dev).`);
  }
  const from = resolveOwnDataDir(options.fromConfigDir, options.moduleId);
  const to = resolveOwnDataDir(options.toConfigDir, options.moduleId);
  if (!fs.existsSync(from) || !fs.statSync(from).isDirectory() || fs.readdirSync(from).length === 0) {
    throw new Error(`The source has no data for module "${options.moduleId}" (looked in ${from}). Nothing was copied: check the module id and that the source instance has run it.`);
  }
  if (fs.existsSync(to) && fs.readdirSync(to).length > 0) {
    if (!options.force) {
      throw new Error(`The target already has data for module "${options.moduleId}" (${to}). Nothing was copied. Add --force to replace it with the source's data (its current content is lost).`);
    }
    fs.rmSync(to, { recursive: true, force: true });
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
  return { from, to, files: countFiles(to) };
}

export const DATA_USAGE = 'app-core-cli data copy <moduleId> [--from prod|dev] [--to dev|prod] [--force]';

const PROFILES = ['prod', 'dev'] as const;

// `app-core-cli data copy`: the CLI side of copyModuleData. Returns the exit code; every failure says what to change.
export function runData(args: string[], io: { stdout: { write(text: string): unknown }; stderr: { write(text: string): unknown }; homeDir: string }): number {
  const fail = (message: string): number => {
    io.stderr.write(`app-core-cli data: ${message}\nUsage: ${DATA_USAGE}\n`);
    return 1;
  };
  const [sub, ...rest] = args;
  if (sub !== 'copy') {
    return fail(sub === undefined ? 'a sub-command is needed (copy).' : `unknown sub-command "${sub}" (only copy exists).`);
  }
  let from = 'prod';
  let to = 'dev';
  let force = false;
  const positional: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] as string;
    if (arg === '--force') {
      force = true;
    } else if (arg === '--from' || arg === '--to') {
      const value = rest[i + 1];
      if (value === undefined || value.startsWith('--')) {
        return fail(`${arg} needs a value (prod or dev).`);
      }
      if (arg === '--from') {
        from = value;
      } else {
        to = value;
      }
      i++;
    } else if (arg.startsWith('--')) {
      return fail(`unknown option ${arg}.`);
    } else {
      positional.push(arg);
    }
  }
  for (const [flag, value] of [['--from', from], ['--to', to]] as const) {
    if (!(PROFILES as readonly string[]).includes(value)) {
      return fail(`${flag} must be "prod" or "dev", got "${value}".`);
    }
  }
  if (positional.length !== 1) {
    return fail('exactly one module id is needed.');
  }
  const dirOf = (profile: string): string => path.join(io.homeDir, '.config', PROFILE_DEFAULTS[profile as 'prod' | 'dev'].configDirName);
  try {
    const result = copyModuleData({ moduleId: positional[0] as string, fromConfigDir: dirOf(from), toConfigDir: dirOf(to), force });
    io.stdout.write(`Copied ${result.files} file(s) of module "${positional[0]}" from ${from} to ${to} (a snapshot: later changes on either side stay on that side).\n  ${result.from}\n  -> ${result.to}\nThe ${to} module reads its data when it needs it; restart the module's daemon if it keeps it in memory.\n`);
    return 0;
  } catch (err) {
    return fail((err as Error).message);
  }
}
