import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCrumbLabels } from './useCrumbLabels.js';
import type { Crumb } from './navHelpers.js';

const crumbs: Crumb[] = [{ label: 'Project 3439d44b', source: { url: '/api/modules/task/projects/3439d44b/name', field: 'name' } }];

afterEach(() => vi.unstubAllGlobals());

describe('useCrumbLabels', () => {
  it('shows the name the module answers', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ name: 'shop' }))));
    const { result } = renderHook(() => useCrumbLabels(crumbs, '/a'));
    await waitFor(() => expect(result.current[0]?.label).toBe('shop'));
  });

  it('keeps the label of the address and says why when the module cannot answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { result } = renderHook(() => useCrumbLabels(crumbs, '/a'));
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining('answered 404')));
    expect(result.current[0]?.label).toBe('Project 3439d44b');
    warn.mockRestore();
  });
});
