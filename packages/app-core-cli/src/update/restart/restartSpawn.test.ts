import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startNextServe } from './restartSpawn.js';

describe('startNextServe', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'restart-spawn-'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  function fakeSpawn(calls: Array<{ command: string; args: string[]; options: SpawnOptions }>) {
    return (command: string, args: string[], options: SpawnOptions): ChildProcess => {
      calls.push({ command, args, options });
      return { unref: () => undefined } as unknown as ChildProcess;
    };
  }

  it('starts a detached serve whose stdout and stderr go to the log file, with a header line', () => {
    const calls: Array<{ command: string; args: string[]; options: SpawnOptions }> = [];
    const logFile = path.join(dir, 'logs', 'restart.log');
    const result = startNextServe({ execPath: 'node', bundlePath: '/app/cli.js', args: ['--port', '4850'], logFile, spawnFn: fakeSpawn(calls), now: () => new Date('2026-12-01T22:05:30Z') });
    expect(result).toEqual({});
    expect(calls).toHaveLength(1);
    expect(calls[0]?.command).toBe('node');
    expect(calls[0]?.args).toEqual(['/app/cli.js', 'serve', '--port', '4850']);
    expect(calls[0]?.options.detached).toBe(true);
    const stdio = calls[0]?.options.stdio as unknown[];
    expect(stdio[0]).toBe('ignore');
    expect(typeof stdio[1]).toBe('number');
    expect(stdio[2]).toBe(stdio[1]);
    expect(fs.readFileSync(logFile, 'utf8')).toBe(`2026-12-01T22:05:30.000Z restart: serve --port 4850 (started by pid ${process.pid})\n`);
  });

  it('still restarts when the log cannot be opened, and says why', () => {
    const calls: Array<{ command: string; args: string[]; options: SpawnOptions }> = [];
    // A file where the logs folder should be.
    const blocker = path.join(dir, 'logs');
    fs.writeFileSync(blocker, 'x');
    const result = startNextServe({ execPath: 'node', bundlePath: '/app/cli.js', args: [], logFile: path.join(blocker, 'restart.log'), spawnFn: fakeSpawn(calls) });
    expect(result.logProblem).toContain('restart.log');
    expect(result.logProblem).toContain('will log nowhere');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.options.stdio).toBe('ignore');
  });
});
