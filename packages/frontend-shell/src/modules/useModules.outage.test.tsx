import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useModules } from './useModules.js';
import { resetServerLink } from '../http/serverLink.js';

describe('useModules: an outage', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    resetServerLink();
  });

  it('keeps the last list while the server is down, then shows the new one when it answers', async () => {
    vi.useFakeTimers();
    const list = (name: string): Response => new Response(JSON.stringify({ modules: [{ id: name }] }), { status: 200 });
    let up = true;
    let name = 'a';
    vi.stubGlobal('EventSource', undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', vi.fn(async () => (up ? list(name) : Promise.reject(new TypeError('Failed to fetch')))));
    const { result } = renderHook(() => useModules());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.data?.modules).toEqual([{ id: 'a' }]);
    up = false;
    // The retry budget (~95 s) runs out on the next poll: the error shows, the list stays.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150_000);
    });
    expect(result.current.error).toBeDefined();
    expect(result.current.data?.modules).toEqual([{ id: 'a' }]);
    up = true;
    name = 'b';
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150_000);
    });
    expect(result.current.error).toBeUndefined();
    expect(result.current.data?.modules).toEqual([{ id: 'b' }]);
  });
});
