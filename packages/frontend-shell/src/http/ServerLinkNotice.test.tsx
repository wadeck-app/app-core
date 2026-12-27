import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerLinkNotice } from './ServerLinkNotice.js';
import { markDown, markReachable, markReconnecting, resetServerLink } from './serverLink.js';

describe('ServerLinkNotice', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetServerLink();
  });
  afterEach(() => vi.useRealTimers());

  it('shows nothing for a 1 s blip', () => {
    render(<ServerLinkNotice />);
    act(() => markReconnecting());
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.queryByRole('status')).toBeNull();
    act(() => markReachable());
    act(() => void vi.advanceTimersByTime(3000));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows "Reconnecting" after 3 s and removes it on recovery', () => {
    render(<ServerLinkNotice />);
    act(() => markReconnecting());
    act(() => void vi.advanceTimersByTime(3000));
    expect(screen.getByRole('status').textContent).toContain('Reconnecting to app-core...');
    act(() => markReachable());
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('says app-core is not answering, with the address, when the budget ran out', () => {
    render(<ServerLinkNotice />);
    act(() => markReconnecting());
    act(() => markDown());
    expect(screen.getByRole('status').textContent).toContain(`not answering at ${window.location.origin}`);
  });

  // The A/B dock sits at the bottom center: a floating notice rises above it with `--floating-bottom-offset` (as the bulk-actions bar of dsl-ui does).
  it('rises above the A/B dock (--floating-bottom-offset), never under it', () => {
    render(<ServerLinkNotice />);
    act(() => markReconnecting());
    act(() => markDown());
    expect(screen.getByRole('status').className).toContain('var(--floating-bottom-offset');
  });
});
