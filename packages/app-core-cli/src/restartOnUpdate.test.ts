import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppUpdateAnswer } from '@wadeck-app/app-core-server/appUpdate';
import { SETTLE_MS, UPDATE_STATE_FILE, startRestartOnUpdate } from './restartOnUpdate.js';

function answer(over: Partial<AppUpdateAnswer>): AppUpdateAnswer {
  return { state: 'up-to-date', running: '1', installed: '1', latest: '1', status: 'success', previousVersion: null, canRestart: true, ...over } as AppUpdateAnswer;
}

function setup(current: () => AppUpdateAnswer, enabled = true) {
  let listener: (event: string, filename: string | null) => void = () => undefined;
  const watcher = { close: vi.fn(), on: vi.fn() };
  const restart = vi.fn();
  const log = vi.fn();
  const stop = startRestartOnUpdate({
    enabled,
    updaterDir: '/cfg',
    describe: current,
    restart,
    log,
    watchDir: (_dir, l) => {
      listener = l;
      return watcher as never;
    },
  });
  return { fire: (file: string | null = UPDATE_STATE_FILE) => listener('change', file), restart, log, stop, watcher };
}

describe('startRestartOnUpdate', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('restarts once, after the burst of writes, when the installed version differs from the running one and the update succeeded', () => {
    const t = setup(() => answer({ state: 'restart-needed', running: '499', installed: '506' }));
    t.fire();
    t.fire();
    t.fire();
    expect(t.restart).not.toHaveBeenCalled();
    vi.advanceTimersByTime(SETTLE_MS);
    expect(t.restart).toHaveBeenCalledTimes(1);
    expect(t.log).toHaveBeenCalledWith(expect.stringContaining('506 is installed and this server runs 499: restarting'));
  });

  it.each([
    ['up-to-date', answer({})],
    ['an update being applied', answer({ state: 'applying' })],
    ['a failed update', answer({ state: 'restart-needed', status: 'failed' })],
    ['an unknown state', answer({ state: 'unknown' })],
  ])('does not restart for %s', (_name, current) => {
    const t = setup(() => current);
    t.fire();
    vi.advanceTimersByTime(SETTLE_MS);
    expect(t.restart).not.toHaveBeenCalled();
  });

  it('ignores the other files of the folder', () => {
    const t = setup(() => answer({ state: 'restart-needed' }));
    t.fire('update-cache.json');
    vi.advanceTimersByTime(SETTLE_MS);
    expect(t.restart).not.toHaveBeenCalled();
  });

  it('says why it could not decide, and does not restart', () => {
    const t = setup(() => {
      throw new Error('unreadable');
    });
    t.fire();
    vi.advanceTimersByTime(SETTLE_MS);
    expect(t.restart).not.toHaveBeenCalled();
    expect(t.log).toHaveBeenCalledWith(expect.stringContaining('unreadable'));
  });

  it('watches nothing with --no-update, and stops cleanly', () => {
    const off = setup(() => answer({}), false);
    expect(off.watcher.on).not.toHaveBeenCalled();
    const on = setup(() => answer({}));
    on.stop();
    expect(on.watcher.close).toHaveBeenCalled();
  });
});
