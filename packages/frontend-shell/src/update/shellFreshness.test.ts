import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFreshness, RELOADED_FOR_KEY, RELOAD_AT_KEY } from './shellFreshness.js';

function setup(over: { buildId?: string; served?: string; hidden?: boolean; fetchImpl?: typeof fetch; stored?: Record<string, string> } = {}) {
  const store = new Map(Object.entries(over.stored ?? {}));
  let hidden = over.hidden ?? false;
  const reload = vi.fn();
  const showNotice = vi.fn();
  const fetchImpl = over.fetchImpl ?? (vi.fn(async () => new Response(JSON.stringify({ builtAt: over.served ?? 'B' }))) as unknown as typeof fetch);
  const f = createFreshness({
    buildId: over.buildId ?? 'A',
    fetchImpl,
    reload,
    isHidden: () => hidden,
    now: () => Date.now(),
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
    showNotice,
  });
  return { f, reload, showNotice, fetchImpl, setHidden: (h: boolean) => (hidden = h) };
}

describe('shellFreshness', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  let error: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('does nothing when the ids are the same', async () => {
    const t = setup({ served: 'A' });
    await t.f.check();
    expect(t.reload).not.toHaveBeenCalled();
    expect(t.showNotice).not.toHaveBeenCalled();
  });

  it('asks build-info.json without cache', async () => {
    const t = setup({ served: 'A' });
    await t.f.check();
    expect(t.fetchImpl).toHaveBeenCalledWith('/build-info.json', { cache: 'no-store' });
  });

  it('reloads at once when the tab is hidden and the id differs', async () => {
    const t = setup({ hidden: true });
    await t.f.check();
    expect(t.reload).toHaveBeenCalledTimes(1);
  });

  it('shows the notice once, without reloading, when the tab is visible', async () => {
    const t = setup();
    await t.f.check();
    await t.f.check();
    expect(t.showNotice).toHaveBeenCalledTimes(1);
    expect(t.reload).not.toHaveBeenCalled();
  });

  it('reloads when the stale visible tab goes hidden', async () => {
    const t = setup();
    await t.f.check();
    t.setHidden(true);
    t.f.visibilityChanged();
    expect(t.reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload twice within 30 s, does after', async () => {
    const t = setup({ hidden: true, stored: { [RELOAD_AT_KEY]: String(1_000_000 - 5_000) } });
    await t.f.check();
    expect(t.reload).not.toHaveBeenCalled();
    vi.setSystemTime(1_000_000 + 30_000);
    await t.f.check();
    expect(t.reload).toHaveBeenCalledTimes(1);
  });

  it('after a reload that did not help: no reload, one console.error naming both ids', async () => {
    const t = setup({ hidden: true, stored: { [RELOAD_AT_KEY]: '1', [RELOADED_FOR_KEY]: 'B' } });
    await t.f.check();
    await t.f.check();
    expect(t.reload).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(1);
    const message = String(error.mock.calls[0]?.[0]);
    expect(message).toContain('build A');
    expect(message).toContain('serves B');
  });

  it('warns once, never reloads, when build-info.json cannot be read', async () => {
    const t = setup({ hidden: true, fetchImpl: vi.fn(async () => new Response('', { status: 500 })) as unknown as typeof fetch });
    await t.f.check();
    await t.f.check();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(t.reload).not.toHaveBeenCalled();
  });

  it('fetches nothing in development (no build id)', async () => {
    const t = setup({ buildId: '' });
    await t.f.check();
    expect(t.fetchImpl).not.toHaveBeenCalled();
  });
});
