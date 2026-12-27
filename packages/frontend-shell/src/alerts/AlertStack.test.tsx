import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// The SDK's built bundle, as a module of the page would run it (the shell and the SDK meet on the window only).
import { dismissAlert, pushAlert, useAlert } from '@wadeck-app/app-core-sdk/alerts';
import { ALERT_STORE } from './alert.js';
import { AlertStack } from './AlertStack.js';
import { CLOSED_ALERTS_KEY } from './closedAlerts.js';

const HEIGHT_VARIABLE = '--alert-stack-height';

const clear = (): void => {
  for (const id of [...((Reflect.get(globalThis, ALERT_STORE) as Map<string, unknown> | undefined)?.keys() ?? [])]) {
    dismissAlert(id);
  }
};

// Closed ids are remembered in sessionStorage: every test starts and ends without any.
beforeEach(() => sessionStorage.clear());
afterEach(() => {
  sessionStorage.clear();
  document.documentElement.style.removeProperty(HEIGHT_VARIABLE);
  vi.unstubAllGlobals();
});

describe('AlertStack', () => {
  beforeEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });
  afterEach(() => {
    cleanup();
    sessionStorage.clear();
    document.documentElement.style.removeProperty(HEIGHT_VARIABLE);
    vi.unstubAllGlobals();
    clear();
    Reflect.deleteProperty(globalThis, ALERT_STORE);
  });

  it('draws nothing while there is no alert', () => {
    const { container } = render(<AlertStack />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows a pushed alert in the bottom-right corner, with a close button, and removes it on close', async () => {
    render(<AlertStack />);
    act(() => void pushAlert({ id: 'a', tone: 'info', title: 'Deploying' }));
    const region = screen.getByTestId('alert-stack');
    expect(region.className).toContain('fixed');
    expect(region.className).toContain('bottom-');
    expect(region.className).toContain('right-');
    expect(within(region).getByText('Deploying')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close Deploying' }));
    expect(screen.queryByText('Deploying')).not.toBeInTheDocument();
    expect((Reflect.get(globalThis, ALERT_STORE) as Map<string, unknown>).has('a')).toBe(false);
  });

  it('shows what was pushed before the stack was mounted', () => {
    pushAlert({ id: 'early', tone: 'success', title: 'Early' });
    render(<AlertStack />);
    expect(screen.getByText('Early')).toBeInTheDocument();
  });

  it('uses role alert for warning and danger, role status for the others, all polite', () => {
    render(<AlertStack />);
    act(() => {
      pushAlert({ id: 'i', tone: 'info', title: 'I' });
      pushAlert({ id: 's', tone: 'success', title: 'S' });
      pushAlert({ id: 'w', tone: 'warning', title: 'W' });
      pushAlert({ id: 'd', tone: 'danger', title: 'D' });
    });
    expect(screen.getAllByRole('alert').map((n) => n.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('D'), expect.stringContaining('W')]));
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    expect(screen.getAllByRole('status')).toHaveLength(2);
    for (const notice of [...screen.getAllByRole('alert'), ...screen.getAllByRole('status')]) {
      expect(notice).toHaveAttribute('aria-live', 'polite');
    }
  });

  it('updates in place: one notice, new content, progress drawn', () => {
    render(<AlertStack />);
    let handle!: ReturnType<typeof pushAlert>;
    act(() => {
      handle = pushAlert({ id: 'copy', tone: 'info', title: 'Copying', progress: 0.1 });
    });
    act(() => handle.update({ progress: 0.6 }));
    expect(screen.getAllByText(/Copying$/)).toHaveLength(1);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0.6');
  });

  it('keeps 4, newest nearest the corner, and folds the rest in a "+N more" row that expands', async () => {
    render(<AlertStack />);
    act(() => {
      for (const n of [1, 2, 3, 4, 5, 6]) {
        pushAlert({ id: `n${n}`, tone: 'info', title: `Notice ${n}` });
      }
    });
    expect(screen.queryByText(/Notice 1$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Notice 2$/)).not.toBeInTheDocument();
    const titles = screen.getAllByText(/Notice \d$/).map((n) => (n.textContent ?? '').replace(/^Info: /, ''));
    expect(titles).toEqual(['Notice 3', 'Notice 4', 'Notice 5', 'Notice 6']);
    await userEvent.click(screen.getByRole('button', { name: '+2 more' }));
    expect(screen.getAllByText(/Notice \d$/).map((n) => (n.textContent ?? '').replace(/^Info: /, ''))).toEqual(['Notice 1', 'Notice 2', 'Notice 3', 'Notice 4', 'Notice 5', 'Notice 6']);
    await userEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
    expect(screen.queryByText(/Notice 1$/)).not.toBeInTheDocument();
  });

  it('calls the action of an alert', async () => {
    const onClick = vi.fn();
    render(<AlertStack />);
    act(() => void pushAlert({ id: 'a', tone: 'danger', title: 'Failed', actions: [{ label: 'Retry', onClick }] }));
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('has no timer unless autoDismissMs is given', () => {
    vi.useFakeTimers();
    render(<AlertStack />);
    act(() => {
      pushAlert({ id: 'keep', tone: 'info', title: 'Stays' });
      pushAlert({ id: 'go', tone: 'info', title: 'Goes', autoDismissMs: 3000 });
    });
    act(() => void vi.advanceTimersByTime(2999));
    expect(screen.getByText('Goes')).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(2));
    expect(screen.queryByText('Goes')).not.toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(10 * 60 * 1000));
    expect(screen.getByText('Stays')).toBeInTheDocument();
  });

  it('ignores a wrong event with a warning that says what to fix', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    render(<AlertStack />);
    act(() => {
      window.dispatchEvent(new CustomEvent('app-core:alert', { detail: { id: 'bad', alert: { tone: 'blue', title: 'x' } } }));
    });
    expect(screen.queryByTestId('alert-stack')).not.toBeInTheDocument();
    expect(String(warn.mock.calls[0]?.[0])).toContain('"tone" is "blue"');
    warn.mockRestore();
  });
});

const Where = (): React.ReactElement => <p data-testid="where">{useLocation().pathname}</p>;

describe('AlertStack: link actions and Dismiss all', () => {
  afterEach(() => {
    cleanup();
    clear();
    Reflect.deleteProperty(globalThis, ALERT_STORE);
  });

  it('draws an href action as a real link; a same-origin path navigates through the router, without a page load', async () => {
    render(
      <MemoryRouter initialEntries={['/start']}>
        <AlertStack />
        <Where />
      </MemoryRouter>,
    );
    act(() => void pushAlert({ id: 'a', tone: 'danger', title: 'Failed', actions: [{ label: 'See history', href: '/modules/queue/history?status=failed' }] }));
    const link = screen.getByRole('link', { name: 'See history' });
    expect(link).toHaveAttribute('href', '/modules/queue/history?status=failed');
    await userEvent.click(link);
    expect(screen.getByTestId('where')).toHaveTextContent('/modules/queue/history');
  });

  it('leaves a modified click to the browser (no client-side navigation)', async () => {
    render(
      <MemoryRouter initialEntries={['/start']}>
        <AlertStack />
        <Where />
      </MemoryRouter>,
    );
    act(() => void pushAlert({ id: 'a', tone: 'info', title: 'T', actions: [{ label: 'Go', href: '/other' }] }));
    fireEvent.click(screen.getByRole('link', { name: 'Go' }), { ctrlKey: true });
    expect(screen.getByTestId('where')).toHaveTextContent('/start');
  });

  it('draws an http(s) href as a normal anchor, not routed', () => {
    render(
      <MemoryRouter>
        <AlertStack />
      </MemoryRouter>,
    );
    act(() => void pushAlert({ id: 'a', tone: 'info', title: 'T', actions: [{ label: 'Docs', href: 'https://example.com/docs' }] }));
    const link = screen.getByRole('link', { name: 'Docs' });
    expect(link).toHaveAttribute('href', 'https://example.com/docs');
  });

  it('keeps an href action through useAlert', () => {
    render(
      <MemoryRouter>
        <AlertStack />
      </MemoryRouter>,
    );
    renderHook(() => useAlert({ id: 'u', tone: 'info', title: 'T', actions: [{ label: 'Go', href: '/x' }] }));
    expect(screen.getByRole('link', { name: 'Go' })).toHaveAttribute('href', '/x');
  });

  it('shows "Dismiss all" from 2 notices on, not for 1', () => {
    render(<AlertStack />);
    act(() => void pushAlert({ id: 'a', tone: 'info', title: 'A' }));
    expect(screen.queryByRole('button', { name: 'Dismiss all' })).not.toBeInTheDocument();
    act(() => void pushAlert({ id: 'b', tone: 'info', title: 'B' }));
    expect(screen.getByRole('button', { name: 'Dismiss all' })).toBeInTheDocument();
  });

  it('closes every notice, folded ones included, through the same path as the close button', async () => {
    render(<AlertStack />);
    act(() => {
      for (const n of [1, 2, 3, 4, 5, 6]) {
        pushAlert({ id: `n${n}`, tone: 'info', title: `Notice ${n}` });
      }
    });
    expect(screen.getAllByText(/Notice \d$/)).toHaveLength(4);
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all' }));
    expect(screen.queryByTestId('alert-stack')).not.toBeInTheDocument();
    expect((Reflect.get(globalThis, ALERT_STORE) as Map<string, unknown>).size).toBe(0);
  });

  it('puts "Dismiss all" in the controls row above the notices, so it hides none', () => {
    render(<AlertStack />);
    act(() => {
      pushAlert({ id: 'a', tone: 'info', title: 'A' });
      pushAlert({ id: 'b', tone: 'info', title: 'B' });
    });
    const stack = screen.getByTestId('alert-stack');
    const button = screen.getByRole('button', { name: 'Dismiss all' });
    expect(stack.firstElementChild?.contains(button)).toBe(true);
    expect(screen.getAllByText(/^[AB]$/)).toHaveLength(2);
  });
});

describe('useAlert (from the SDK), shown by the stack', () => {
  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(globalThis, ALERT_STORE);
  });

  it('shows the alert while mounted and not null, follows the spec, and removes it on unmount', () => {
    render(<AlertStack />);
    const { rerender, unmount } = renderHook(({ spec }: { spec: Parameters<typeof useAlert>[0] }) => useAlert(spec), {
      initialProps: { spec: null as Parameters<typeof useAlert>[0] },
    });
    expect(screen.queryByText('Sync failed')).not.toBeInTheDocument();
    rerender({ spec: { id: 'sync', tone: 'danger', title: 'Sync failed' } });
    expect(screen.getByText('Sync failed')).toBeInTheDocument();
    rerender({ spec: { id: 'sync', tone: 'danger', title: 'Sync failed again' } });
    expect(screen.getAllByText(/Sync failed/)).toHaveLength(1);
    expect(screen.getByText('Sync failed again')).toBeInTheDocument();
    rerender({ spec: null });
    expect(screen.queryByText('Sync failed again')).not.toBeInTheDocument();
    rerender({ spec: { id: 'sync', tone: 'danger', title: 'Back' } });
    expect(screen.getByText('Back')).toBeInTheDocument();
    unmount();
    expect(screen.queryByText('Back')).not.toBeInTheDocument();
  });

  it('calls the latest onClick, and stays closed once the user closed it', async () => {
    render(<AlertStack />);
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ onClick, title }: { onClick: () => void; title: string }) => useAlert({ id: 'a', tone: 'warning', title, actions: [{ label: 'Go', onClick }] }), {
      initialProps: { onClick: first, title: 'T' },
    });
    rerender({ onClick: second, title: 'T' });
    await userEvent.click(screen.getByRole('button', { name: 'Go' }));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Close T' }));
    rerender({ onClick: second, title: 'T2' });
    expect(screen.queryByText('T2')).not.toBeInTheDocument();
  });

  describe('room under the page', () => {
    let observers: Array<() => void>;
    beforeEach(() => {
      observers = [];
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(callback: () => void) {
            observers.push(callback);
          }
          observe(): void {}
          disconnect(): void {}
        },
      );
    });
    afterEach(() => {
      Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight');
    });
    const height = (value: number): void => {
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => value });
    };

    it('publishes its height as --alert-stack-height on <html>, follows resizes, and goes back to 0px when empty', () => {
      height(120);
      render(<AlertStack />);
      expect(document.documentElement.style.getPropertyValue(HEIGHT_VARIABLE)).toBe('0px');
      act(() => void pushAlert({ id: 'a', tone: 'info', title: 'A' }));
      expect(document.documentElement.style.getPropertyValue(HEIGHT_VARIABLE)).toBe('120px');
      height(200);
      act(() => observers.forEach((callback) => callback()));
      expect(document.documentElement.style.getPropertyValue(HEIGHT_VARIABLE)).toBe('200px');
      act(() => dismissAlert('a'));
      expect(document.documentElement.style.getPropertyValue(HEIGHT_VARIABLE)).toBe('0px');
    });
  });

  describe('closed notices', () => {
    it('records the id when the user closes a notice', async () => {
      render(<AlertStack />);
      act(() => void pushAlert({ id: 'a', tone: 'info', title: 'A' }));
      await userEvent.click(screen.getByRole('button', { name: 'Close A' }));
      expect(JSON.parse(sessionStorage.getItem(CLOSED_ALERTS_KEY) ?? '[]')).toEqual(['a']);
    });

    it('ignores a push of a closed id (event), but not another id', () => {
      sessionStorage.setItem(CLOSED_ALERTS_KEY, JSON.stringify(['a']));
      render(<AlertStack />);
      act(() => {
        pushAlert({ id: 'a', tone: 'info', title: 'Closed one' });
        pushAlert({ id: 'b', tone: 'info', title: 'New one' });
      });
      expect(screen.queryByText('Closed one')).not.toBeInTheDocument();
      expect(screen.getByText('New one')).toBeInTheDocument();
    });

    it('ignores a closed id found in the store at start', () => {
      sessionStorage.setItem(CLOSED_ALERTS_KEY, JSON.stringify(['early']));
      pushAlert({ id: 'early', tone: 'info', title: 'Early' });
      render(<AlertStack />);
      expect(screen.queryByText('Early')).not.toBeInTheDocument();
    });

    it('"Dismiss all" remembers every id', async () => {
      render(<AlertStack />);
      act(() => {
        pushAlert({ id: 'a', tone: 'info', title: 'A' });
        pushAlert({ id: 'b', tone: 'info', title: 'B' });
      });
      await userEvent.click(screen.getByRole('button', { name: 'Dismiss all' }));
      expect(JSON.parse(sessionStorage.getItem(CLOSED_ALERTS_KEY) ?? '[]')).toEqual(expect.arrayContaining(['a', 'b']));
    });
  });
});
