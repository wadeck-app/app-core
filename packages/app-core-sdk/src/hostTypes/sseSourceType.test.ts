import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SourceEmitter } from '@wadeck-app/dsl-renderer';
import { createSseSourceType } from './sseSourceType.js';
import { validateSseSource } from './sseSource.js';

class FakeEventSource {
  static all: FakeEventSource[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string; lastEventId: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  listeners = new Map<string, () => void>();
  readyState = 0;
  closed = false;
  constructor(readonly url: string) {
    FakeEventSource.all.push(this);
  }
  addEventListener(name: string, listener: () => void): void {
    this.listeners.set(name, listener);
  }
  close(): void {
    this.closed = true;
  }
  send(data: string, lastEventId = ''): void {
    this.onmessage?.({ data, lastEventId });
  }
}

function recorder(): { emit: SourceEmitter; data: () => unknown; errors: unknown[] } {
  const all: unknown[] = [];
  const errors: unknown[] = [];
  const emit = { loading: () => {}, data: (value: unknown) => void all.push(value), error: (error: unknown) => void errors.push(error) };
  return { emit: emit as unknown as SourceEmitter, data: () => all.at(-1), errors };
}

const spec = { url: '/api/logs/{id}/stream', resetEvent: 'run-changed' };

function open(params: Record<string, string> = { id: 'a' }, type = createSseSourceType()) {
  const seen = recorder();
  const cancel = type.subscribe(spec, params, seen.emit);
  return { ...seen, cancel, source: FakeEventSource.all.at(-1)!, type };
}

beforeEach(() => {
  FakeEventSource.all = [];
  vi.useFakeTimers();
  vi.stubGlobal('EventSource', FakeEventSource);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('createSseSourceType', () => {
  it('fills the url, emits an empty state at once, then the lines together without colour codes', () => {
    const { source, data } = open({ id: 'a b', run: '' });
    expect(source.url).toBe('/api/logs/a%20b/stream');
    expect(data()).toEqual({ lines: [], connected: false, generation: 1 });
    source.send('\u001b[90mone\u001b[39m');
    source.send('');
    vi.advanceTimersByTime(100);
    expect(data()).toEqual({ lines: ['one', ''], connected: true, generation: 1 });
  });

  it('starts the lines over on the reset event', () => {
    const { source, data } = open();
    source.send('old');
    source.listeners.get('run-changed')!();
    expect(data()).toMatchObject({ lines: [], generation: 2 });
  });

  it('keeps the lines while disconnected and replaces them when a server without ids replays', () => {
    const { source, data, errors } = open();
    source.send('one');
    source.onerror!();
    expect(data()).toEqual({ lines: ['one'], connected: false, generation: 1 });
    source.onopen!();
    expect(data()).toEqual({ lines: [], connected: true, generation: 2 });
    expect(errors).toEqual([]);
  });

  it('keeps the lines across a reconnect when the server sends event ids', () => {
    const { source, data } = open();
    source.send('one', '1');
    source.onerror!();
    source.onopen!();
    expect(data()).toEqual({ lines: ['one'], connected: true, generation: 1 });
  });

  it('closes on cancel and never gives a generation twice', () => {
    const first = open();
    first.cancel();
    expect(first.source.closed).toBe(true);
    expect(open({ id: 'b' }, first.type).data()).toMatchObject({ generation: 2 });
  });

  it('fails visibly when the browser gives up before any line', () => {
    const { source, errors } = open();
    source.readyState = 2;
    source.onerror!();
    expect(String(errors[0])).toContain('is not a readable event stream');
  });

  it('opens nothing where streams are unavailable', () => {
    const seen = recorder();
    createSseSourceType({ unavailable: 'no mock stream' }).subscribe(spec, { id: 'a' }, seen.emit);
    expect(FakeEventSource.all).toEqual([]);
    expect(String(seen.errors[0])).toContain('no mock stream');
  });
});

describe('validateSseSource', () => {
  it('refuses a missing url and a reserved reset event', () => {
    expect(validateSseSource('log', { resetEvent: 'message' }).map((p) => p.message).join('\n')).toMatch(/"url" is required[\s\S]*"resetEvent"/);
    expect(validateSseSource('log', spec)).toEqual([]);
  });
});
