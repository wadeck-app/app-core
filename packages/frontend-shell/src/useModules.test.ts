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

describe('subscribeToModuleChanges: the server restarts', () => {
  class Source extends FakeEventSource {
    readyState = 0;
    static all: Source[] = [];
    constructor(url: string) {
      super(url);
      Source.all.push(this);
    }
    fire(name: string): void {
      this.listeners.get(name)?.();
    }
  }
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Source.all = [];
  });

  it('opens the stream again when the browser gave up on it (a 502 closes it for good), and refreshes once it is open', () => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', Source);
    const refresh = vi.fn();
    const stop = subscribeToModuleChanges(refresh, (url) => new Source(url));
    const first = Source.all[0]!;
    first.readyState = 2;
    first.fire('error');
    expect(Source.all).toHaveLength(1);
    vi.advanceTimersByTime(3100);
    expect(Source.all).toHaveLength(2);
    expect(first.closed).toBe(true);
    Source.all[1]!.fire('open');
    expect(refresh).toHaveBeenCalledTimes(1);
    stop();
    expect(Source.all[1]!.closed).toBe(true);
  });

  it('does not reopen after stop, and does not refresh on the first open', () => {
    vi.stubGlobal('EventSource', Source);
    vi.useFakeTimers();
    const refresh = vi.fn();
    const stop = subscribeToModuleChanges(refresh, (url) => new Source(url));
    Source.all[0]!.fire('open');
    expect(refresh).not.toHaveBeenCalled();
    Source.all[0]!.readyState = 2;
    Source.all[0]!.fire('error');
    stop();
    vi.advanceTimersByTime(10_000);
    expect(Source.all).toHaveLength(1);
  });
});
