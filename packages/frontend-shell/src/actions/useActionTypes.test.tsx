import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useActionTypes } from './useActionTypes.js';

describe('useActionTypes', () => {
  it('registers navigate over the router: it changes the location, replace included', async () => {
    const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={['/start']}>{children}</MemoryRouter>;
    const { result } = renderHook(() => ({ types: useActionTypes(), location: useLocation() }), { wrapper });
    await result.current.types['navigate']!.execute({ to: '/jobs/{id}', replace: true }, { kind: 'named', name: 'go', routeParams: {}, searchParams: undefined, body: { id: '9' } }, vi.fn());
    await vi.waitFor(() => expect(result.current.location.pathname).toBe('/jobs/9'));
  });
});
