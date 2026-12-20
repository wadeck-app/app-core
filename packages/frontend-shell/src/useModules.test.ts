import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODULES_EVENTS_URL, subscribeToModuleChanges } from './useModules.js';

class FakeEventSource {
  static last: FakeEventSource | undefined;
  listeners = new Map<string, () => void>();
  closed = false;
  constructor(public url: string) {
    FakeEventSource.last = this;
  }
  addEventListener(name: string, cb: () => void): void {
    this.listeners.set(name, cb);
  }
  close(): void {
    this.closed = true;
  }
}

describe('subscribeToModuleChanges', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    FakeEventSource.last = undefined;
  });

  it('opens the event stream of the server, refreshes on its "modules" event and closes it when stopped', () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const refresh = vi.fn();
    const stop = subscribeToModuleChanges(refresh);
    expect(FakeEventSource.last?.url).toBe(MODULES_EVENTS_URL);
    FakeEventSource.last?.listeners.get('modules')?.();
    expect(refresh).toHaveBeenCalledTimes(1);
    stop();
    expect(FakeEventSource.last?.closed).toBe(true);
  });

  it('says once that polling is all there is when the browser has no EventSource', () => {
    vi.stubGlobal('EventSource', undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const stop = subscribeToModuleChanges(vi.fn());
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('polling only'));
    expect(() => stop()).not.toThrow();
  });
});
