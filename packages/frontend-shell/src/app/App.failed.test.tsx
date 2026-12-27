import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.js';

vi.mock('../modules/useModules.js', () => ({
  useModules: () => ({
    error: undefined,
    data: {
      modules: [
        { id: 'steady', version: '1.0.0', extensionPoints: [] },
        { id: 'late', version: '3.0.0', extensionPoints: [] },
        { id: 'kept', version: '4.0.0', extensionPoints: [] },
      ],
      failed: [
        { id: 'ghost', source: '/x/manifest.json', error: 'ENOENT: no such file', failedAt: '2026-10-17T10:00:00.000Z' },
        { id: 'steady', source: '/y/manifest.json', error: 'bad yaml', failedAt: '2026-10-17T10:00:00.000Z', cause: 'error', stillRunning: '1.0.0' },
        { id: 'late', source: '/z/manifest.json', error: 'built for dsl-ui >=2', failedAt: '2026-10-17T10:00:00.000Z', cause: 'shared', stillRunning: '3.0.0' },
        { id: 'kept', source: '/k/manifest.json', error: 'the manifest /k/manifest.json does not exist', failedAt: '2026-10-17T10:00:00.000Z', cause: 'stale', stillRunning: '4.0.0' },
      ],
    },
  }),
}));

describe('App (modules that failed to load)', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/');
  });

  afterEach(() => {
    window.history.pushState({}, '', '/');
  });

  it('shows an alert naming each failed module and its reason', () => {
    render(<App />);
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('ghost')).toBeInTheDocument();
    expect(within(alert).getByText(/ENOENT: no such file/)).toBeInTheDocument();
    expect(within(alert).getByText(/failed to load/)).toBeInTheDocument();
  });

  it('lists as failed only the modules that run nothing', () => {
    render(<App />);
    const alert = screen.getByRole('alert');
    expect(within(alert).queryByText('steady')).toBeNull();
    expect(within(alert).queryByText('late')).toBeNull();
  });

  it('says a refused newer build is refused and that the previous version keeps running, not that the module failed to load', () => {
    render(<App />);
    const refused = screen.getByRole('status');
    expect(refused).toHaveTextContent(/refused/);
    expect(refused).toHaveTextContent(/previous version keeps running/);
    expect(refused).not.toHaveTextContent(/failed to load/);
    const steady = within(refused).getByText('steady').closest('li');
    expect(steady).toHaveTextContent('1.0.0');
    expect(steady).toHaveTextContent('bad yaml');
    expect(steady).toHaveTextContent('Fix it and register it again');
  });

  it('says a module that runs from its kept copy has lost its registered manifest, not that a newer build was refused', () => {
    render(<App />);
    const stale = screen.getByRole('note');
    expect(stale).toHaveTextContent(/kept copy/);
    expect(stale).toHaveTextContent(/kept 4\.0\.0/);
    expect(stale).toHaveTextContent(/Register it again/);
    expect(stale).not.toHaveTextContent(/refused/);
    expect(within(screen.getByRole('status')).queryByText('kept')).toBeNull();
  });

  it('says a build refused for the shell version is tried again by itself', () => {
    render(<App />);
    const late = within(screen.getByRole('status')).getByText('late').closest('li');
    expect(late).toHaveTextContent('3.0.0');
    expect(late).toHaveTextContent('tried again by itself');
    expect(late).not.toHaveTextContent('register it again');
  });
});
