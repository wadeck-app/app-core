import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LastGoodGate } from './viteLastGood';

// The dev page shows the last version of the sources that passed the type check: a half-written file (a missing import, a renamed export) never
// reaches the browser, the problem goes to the log for the agents who write it.
function setup(check: (round: number) => Promise<{ ok: boolean; output: string }>) {
  const files = new Map<string, string>([['/src/a.ts', 'a1']]);
  const log: string[] = [];
  const promoted: string[][] = [];
  let round = 0;
  const gate = new LastGoodGate({
    debounceMs: 100,
    read: (file) => files.get(file),
    check: () => check(++round),
    onPromoted: (changed) => promoted.push(changed),
    log: (line) => log.push(line),
  });
  gate.seed(['/src/a.ts']);
  return { gate, files, log, promoted };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('LastGoodGate', () => {
  it('serves the seeded version of a file', () => {
    expect(setup(async () => ({ ok: true, output: '' })).gate.get('/src/a.ts')).toBe('a1');
  });

  it('keeps serving the old version while a change has not passed the check', async () => {
    const { gate, files } = setup(async () => ({ ok: true, output: '' }));
    files.set('/src/a.ts', 'a2');
    gate.changed('/src/a.ts');
    expect(gate.get('/src/a.ts')).toBe('a1');
  });

  it('promotes the changed files once the check is clean, after the quiet period', async () => {
    const { gate, files, promoted } = setup(async () => ({ ok: true, output: '' }));
    files.set('/src/a.ts', 'a2');
    gate.changed('/src/a.ts');
    await vi.advanceTimersByTimeAsync(99);
    expect(gate.get('/src/a.ts')).toBe('a1');
    await vi.advanceTimersByTimeAsync(10);
    expect(gate.get('/src/a.ts')).toBe('a2');
    expect(promoted).toEqual([['/src/a.ts']]);
  });

  it('keeps the old version when the check fails, and logs the output once with what is kept', async () => {
    const { gate, files, log, promoted } = setup(async () => ({ ok: false, output: "src/a.ts(1,1): error TS2305: no export 'x'" }));
    files.set('/src/a.ts', 'broken');
    gate.changed('/src/a.ts');
    await vi.advanceTimersByTimeAsync(200);
    expect(gate.get('/src/a.ts')).toBe('a1');
    expect(promoted).toEqual([]);
    expect(log.join('\n')).toContain('TS2305');
    expect(log.join('\n')).toMatch(/last version that compiled/);
  });

  it('promotes the fix after a failure (the pending files are kept until a check passes)', async () => {
    const { gate, files, promoted } = setup(async (round) => ({ ok: round > 1, output: round > 1 ? '' : 'error' }));
    files.set('/src/a.ts', 'broken');
    gate.changed('/src/a.ts');
    await vi.advanceTimersByTimeAsync(200);
    files.set('/src/a.ts', 'fixed');
    gate.changed('/src/a.ts');
    await vi.advanceTimersByTimeAsync(200);
    expect(gate.get('/src/a.ts')).toBe('fixed');
    expect(promoted).toEqual([['/src/a.ts']]);
  });

  it('checks again when a file changes during a check, and promotes nothing from the stale check', async () => {
    let release: (() => void) | undefined;
    const { gate, files, promoted } = setup((round) =>
      round === 1 ? new Promise((resolve) => { release = () => resolve({ ok: true, output: '' }); }) : Promise.resolve({ ok: true, output: '' }),
    );
    files.set('/src/a.ts', 'a2');
    gate.changed('/src/a.ts');
    await vi.advanceTimersByTimeAsync(110);
    files.set('/src/a.ts', 'a3');
    gate.changed('/src/a.ts');
    release?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(gate.get('/src/a.ts')).toBe('a1');
    await vi.advanceTimersByTimeAsync(300);
    expect(gate.get('/src/a.ts')).toBe('a3');
    expect(promoted).toEqual([['/src/a.ts']]);
  });

  it('serves nothing for a new file until it passes (and drops a deleted file once the check passes)', async () => {
    const { gate, files } = setup(async () => ({ ok: true, output: '' }));
    files.set('/src/b.ts', 'b1');
    gate.changed('/src/b.ts');
    expect(gate.get('/src/b.ts')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    expect(gate.get('/src/b.ts')).toBe('b1');
    files.delete('/src/a.ts');
    gate.changed('/src/a.ts');
    await vi.advanceTimersByTimeAsync(200);
    expect(gate.get('/src/a.ts')).toBeUndefined();
  });

  it('a check that throws is a failure that says why, never a promotion', async () => {
    const { gate, files, log } = setup(async () => { throw new Error('tsc not found'); });
    files.set('/src/a.ts', 'a2');
    gate.changed('/src/a.ts');
    await vi.advanceTimersByTimeAsync(200);
    expect(gate.get('/src/a.ts')).toBe('a1');
    expect(log.join('\n')).toContain('tsc not found');
  });
});
