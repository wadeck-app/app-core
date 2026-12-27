import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { getErrorMessage } from '@wadeck-app/app-core-server/errors';

export type SpawnFn = (command: string, args: string[], options: SpawnOptions) => ChildProcess;

export interface NextServeOptions {
  execPath: string;
  bundlePath: string;
  // The arguments of the running `serve` (everything after `serve`).
  args: string[];
  // Where the new serve writes what it prints: `<cli config dir>/logs/restart.log`. The old process exits right after starting it, so without
  // a file nobody could ever see why a restarted serve died (a port still bound, an exception at start).
  logFile: string;
  // Replaced in tests.
  spawnFn?: SpawnFn;
  now?: () => Date;
}

// Starts the next `serve` for a restart: detached (it outlives this process), its stdout and stderr appended to `logFile`. When the log cannot
// be opened the restart goes on without it and the reason is returned, never silently.
export function startNextServe(options: NextServeOptions): { logProblem?: string } {
  const spawnFn = options.spawnFn ?? spawn;
  const now = options.now ?? (() => new Date());
  let fd: number | undefined;
  let logProblem: string | undefined;
  try {
    fs.mkdirSync(path.dirname(options.logFile), { recursive: true });
    fd = fs.openSync(options.logFile, 'a');
    fs.writeSync(fd, `${now().toISOString()} restart: serve ${options.args.join(' ')} (started by pid ${process.pid})\n`);
  } catch (err) {
    logProblem = `cannot write ${options.logFile}: ${getErrorMessage(err)}; the restarted serve will log nowhere`;
    fd = undefined;
  }
  try {
    const child = spawnFn(options.execPath, [options.bundlePath, 'serve', ...options.args], {
      detached: true,
      stdio: fd === undefined ? 'ignore' : ['ignore', fd, fd],
      windowsHide: true,
    });
    child.unref();
  } finally {
    if (fd !== undefined) {
      fs.closeSync(fd);
    }
  }
  return logProblem === undefined ? {} : { logProblem };
}
