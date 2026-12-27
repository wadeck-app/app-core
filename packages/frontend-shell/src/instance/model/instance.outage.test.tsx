import { render, screen } from '@testing-library/react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetServerLink } from '#src/http/serverLink.js';
import { InstanceBrand } from '../brand/InstanceBrand.js';
import { InstanceProvider } from './useInstance.js';

describe('InstanceProvider: a restart of app-core', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetServerLink();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('asks again and shows the label of the instance when the server is back, without waiting for the focus', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ label: 'DEV-OUTAGE' }), { status: 200, headers: { 'content-type': 'application/json' } }));
    render(
      <InstanceProvider>
        <InstanceBrand />
      </InstanceProvider>,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText('DEV-OUTAGE')).toBeInTheDocument();
  });
});
