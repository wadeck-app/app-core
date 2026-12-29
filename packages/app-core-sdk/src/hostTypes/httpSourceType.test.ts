// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getErrorMessage } from '@wadeck-app/app-core-server/errors';
import type { Fetcher } from './fetcher.js';
import { createHttpSourceType, forgetRememberedSources } from './httpSourceType.js';

type Call = { kind: 'loading' } | { kind: 'data'; value: unknown } | { kind: 'error'; error: unknown };

function recorder() {
  const calls: Call[] = [];
  return {
    calls,
    emit: {
      loading: () => calls.push({ kind: 'loading' }),
      data: (value: unknown) => calls.push({ kind: 'data', value }),
      error: (error: unknown) => calls.push({ kind: 'error', error }),
    },
  };
}

// A fetcher whose answers the test settles one by one.
function controlledFetcher() {
  const pending: Array<{ url: string; resolve: (v: unknown) => void; reject: (e: unknown) => void }> = [];
  const fetcher = vi.fn<Fetcher>((url) => new Promise((resolve, reject) => pending.push({ url, resolve, reject })));
  return { fetcher, pending };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
  }
};

let hidden = false;
beforeEach(() => {
  vi.useFakeTimers();
  hidden = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('createHttpSourceType: the last answer is shown again at once when a page is mounted again', () => {
  // A page mounted again (a module republished, a route change back) shows what it had, refreshes behind, and never goes back to "loading".
  it('emits the previous answer of the same request at once, requests it again, then emits the fresh one, without loading', async () => {
    const { fetcher, pending } = controlledFetcher();
    const first = recorder();
    const cancel = createHttpSourceType(fetcher).subscribe({ url: '/api/agents' }, {}, first.emit);
    pending[0]!.resolve({ n: 1 });
    await flush();
    cancel();
    const again = recorder();
    createHttpSourceType(fetcher).subscribe({ url: '/api/agents' }, {}, again.emit);
    expect(again.calls).toEqual([{ kind: 'data', value: { n: 1 } }]);
    expect(pending[1]!.url).toBe('/api/agents');
    pending[1]!.resolve({ n: 2 });
    await flush();
    expect(again.calls).toEqual([{ kind: 'data', value: { n: 1 } }, { kind: 'data', value: { n: 2 } }]);
  });

  it('keeps showing it and says so when the refresh fails (an error is emitted, never silence)', async () => {
    const { fetcher, pending } = controlledFetcher();
    createHttpSourceType(fetcher).subscribe({ url: '/api/agents' }, {}, recorder().emit);
    pending[0]!.resolve({ n: 1 });
    await flush();
    const again = recorder();
    createHttpSourceType(fetcher).subscribe({ url: '/api/agents' }, {}, again.emit);
    pending[1]!.reject(new Error('down'));
    await flush();
    expect(again.calls.map((c) => c.kind)).toEqual(['data', 'error']);
  });

  it('does not show it to another fetcher (a scenario never reads what the real one stored)', async () => {
    const real = controlledFetcher();
    createHttpSourceType(real.fetcher).subscribe({ url: '/api/agents' }, {}, recorder().emit);
    real.pending[0]!.resolve({ n: 1 });
    await flush();
    const scenario = controlledFetcher();
    const { calls, emit } = recorder();
    createHttpSourceType(scenario.fetcher).subscribe({ url: '/api/agents' }, {}, emit);
    expect(calls).toEqual([{ kind: 'loading' }]);
  });

  it('forgets everything on forgetRememberedSources (lock, logout), and what is older than ten minutes', async () => {
    const { fetcher, pending } = controlledFetcher();
    createHttpSourceType(fetcher).subscribe({ url: '/api/agents' }, {}, recorder().emit);
    pending[0]!.resolve({ n: 1 });
    await flush();
    forgetRememberedSources();
    const afterLock = recorder();
    createHttpSourceType(fetcher).subscribe({ url: '/api/agents' }, {}, afterLock.emit);
    expect(afterLock.calls).toEqual([{ kind: 'loading' }]);
    pending[1]!.resolve({ n: 2 });
    await flush();
    vi.advanceTimersByTime(10 * 60_000 + 1);
    const old = recorder();
    createHttpSourceType(fetcher).subscribe({ url: '/api/agents' }, {}, old.emit);
    expect(old.calls).toEqual([{ kind: 'loading' }]);
  });
});

describe('createHttpSourceType: subscribe', () => {
  it('emits loading, requests the built url with the fetcher in effect, then data', async () => {
    const { fetcher, pending } = controlledFetcher();
    const { calls, emit } = recorder();
    createHttpSourceType(fetcher).subscribe({ url: '/api/x/{id}' }, { id: '7', day: 'd' }, emit);
    expect(calls).toEqual([{ kind: 'loading' }]);
    expect(pending[0]!.url).toBe('/api/x/7?day=d');
    pending[0]!.resolve({ ok: 1 });
    await flush();
    expect(calls).toEqual([{ kind: 'loading' }, { kind: 'data', value: { ok: 1 } }]);
  });

  it('passes the original error object so status and code survive', async () => {
    const { fetcher, pending } = controlledFetcher();
    const { calls, emit } = recorder();
    createHttpSourceType(fetcher).subscribe({ url: '/api/x' }, {}, emit);
    const failure = Object.assign(new Error('nope'), { status: 409, code: 'busy' });
    pending[0]!.reject(failure);
    await flush();
    expect((calls[1] as { error: unknown }).error).toBe(failure);
  });

  it('ignores an answer that arrives after cancel', async () => {
    const { fetcher, pending } = controlledFetcher();
    const { calls, emit } = recorder();
    const cancel = createHttpSourceType(fetcher).subscribe({ url: '/api/x' }, {}, emit);
    cancel();
    pending[0]!.resolve(1);
    await flush();
    expect(calls).toEqual([{ kind: 'loading' }]);
  });

  it('ignores the answer of a tick a newer tick superseded', async () => {
    const { fetcher, pending } = controlledFetcher();
    const { calls, emit } = recorder();
    createHttpSourceType(fetcher).subscribe({ url: '/api/x', poll: '5s' }, {}, emit);
    vi.advanceTimersByTime(5000);
    expect(pending).toHaveLength(2);
    pending[1]!.resolve('new');
    await flush();
    pending[0]!.resolve('old');
    await flush();
    expect(calls.filter((c) => c.kind === 'data')).toEqual([{ kind: 'data', value: 'new' }]);
  });

  it('shows a failure that arrives after a newer tick started (requests slower than poll)', async () => {
    const { fetcher, pending } = controlledFetcher();
    const { calls, emit } = recorder();
    createHttpSourceType(fetcher).subscribe({ url: '/api/slow', poll: '5s' }, {}, emit);
    vi.advanceTimersByTime(5000);
    pending[0]!.reject(new Error('daemon down'));
    await flush();
    expect(calls.filter((c) => c.kind === 'error')).toHaveLength(1);
  });

  it('polls on the interval and stops at cancel', () => {
    const { fetcher, pending } = controlledFetcher();
    const { emit } = recorder();
    const cancel = createHttpSourceType(fetcher).subscribe({ url: '/api/x', poll: '1m' }, {}, emit);
    vi.advanceTimersByTime(120000);
    expect(pending).toHaveLength(3);
    cancel();
    vi.advanceTimersByTime(120000);
    expect(pending).toHaveLength(3);
  });

  it('serves the first load from the cache within the TTL, but a poll tick always requests', async () => {
    const fetcher = vi.fn<Fetcher>().mockResolvedValue('fresh');
    const type = createHttpSourceType(fetcher);
    type.subscribe({ url: '/api/cached', cache: '30s' }, {}, recorder().emit);
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    const second = recorder();
    const cancel = type.subscribe({ url: '/api/cached', cache: '30s', poll: '5s' }, {}, second.emit);
    expect(second.calls).toEqual([{ kind: 'data', value: 'fresh' }]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    cancel();
    // Past the TTL: requested again.
    vi.advanceTimersByTime(31000);
    type.subscribe({ url: '/api/cached', cache: '30s' }, {}, recorder().emit);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('pauses while the tab is hidden and reloads once when it is visible again', () => {
    const { fetcher, pending } = controlledFetcher();
    const { emit } = recorder();
    const cancel = createHttpSourceType(fetcher).subscribe({ url: '/api/x', poll: '5s' }, {}, emit);
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(20000);
    expect(pending).toHaveLength(1);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(pending).toHaveLength(2);
    vi.advanceTimersByTime(5000);
    expect(pending).toHaveLength(3);
    cancel();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(pending).toHaveLength(3);
  });

  it('strict: an empty path value is an error naming the key, with no request', () => {
    const { fetcher } = controlledFetcher();
    const { calls, emit } = recorder();
    createHttpSourceType(fetcher).subscribe({ url: '/api/x/{id}', strictParams: true }, { id: '' }, emit);
    expect(fetcher).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.kind).toBe('error');
    expect(getErrorMessage(call?.kind === 'error' ? call.error : undefined)).toMatch(/\{id\}/);
  });

  it('lenient: an empty path value emits nothing, requests nothing, and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { fetcher } = controlledFetcher();
    const type = createHttpSourceType(fetcher);
    const { calls, emit } = recorder();
    type.subscribe({ url: '/api/x/{id}' }, { id: '' }, emit);
    type.subscribe({ url: '/api/x/{id}' }, {}, emit);
    expect(fetcher).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/"id".*strictParams/s);
  });

  it('reports an optional placeholder in the path as an error instead of throwing', () => {
    const { fetcher } = controlledFetcher();
    const { calls, emit } = recorder();
    createHttpSourceType(fetcher).subscribe({ url: '/api/{id?}' }, { id: '1' }, emit);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.kind).toBe('error');
  });

  it('exposes the descriptor of the shared file', () => {
    const type = createHttpSourceType(vi.fn<Fetcher>());
    expect(type.specKeys).toContain('url');
    expect(type.validate('x', {})).not.toEqual([]);
  });
});
