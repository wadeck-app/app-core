import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useShellSettings } from './useShellSettings.js';

const answer = (status: number, body: unknown): void => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status }));
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useShellSettings', () => {
  it('is off until the server answers, then follows it', async () => {
    answer(200, { abTests: true });
    const { result } = renderHook(() => useShellSettings());
    expect(result.current.abTests).toBe(false);
    await waitFor(() => expect(result.current.abTests).toBe(true));
  });

  it('says why in the console and stays off when the server answers an error', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    answer(404, { error: 'not-found' });
    const { result } = renderHook(() => useShellSettings());
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining('GET /api/shell-settings answered 404')));
    expect(result.current.abTests).toBe(false);
  });

  it('says so when the answer has no boolean abTests (a server older than the frontend)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    answer(200, {});
    renderHook(() => useShellSettings());
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining('older than this frontend')));
  });
});

describe('useShellSettings: scenarios', () => {
  it('is off until the server says it was started with --scenarios', async () => {
    answer(200, { abTests: false, scenarios: true });
    const { result } = renderHook(() => useShellSettings());
    expect(result.current.scenarios).toBe(false);
    await waitFor(() => expect(result.current.scenarios).toBe(true));
  });

  it('is off for a server that does not know scenarios (no "scenarios" in its answer)', async () => {
    answer(200, { abTests: true });
    const { result } = renderHook(() => useShellSettings());
    await waitFor(() => expect(result.current.abTests).toBe(true));
    expect(result.current.scenarios).toBe(false);
  });

  it('says so in the console when "scenarios" is not a boolean, and stays off', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    answer(200, { abTests: false, scenarios: 'yes' });
    const { result } = renderHook(() => useShellSettings());
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining('"scenarios" is not a boolean')));
    expect(result.current.scenarios).toBe(false);
  });
});

describe('useShellSettings: standalone', () => {
  it('is null for a server that was not started with --module, and follows the server when it was', async () => {
    answer(200, { abTests: false });
    const plain = renderHook(() => useShellSettings());
    await waitFor(() => expect(plain.result.current.standalone).toBeNull());
    vi.restoreAllMocks();
    answer(200, { abTests: false, standalone: { moduleId: 'my-app' } });
    const alone = renderHook(() => useShellSettings());
    await waitFor(() => expect(alone.result.current.standalone).toEqual({ moduleId: 'my-app' }));
  });

  it('says so in the console when "standalone" has no module id, and stays a normal app-core', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    answer(200, { abTests: false, standalone: {} });
    const { result } = renderHook(() => useShellSettings());
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining('"standalone" has no "moduleId"')));
    expect(result.current.standalone).toBeNull();
  });
});
