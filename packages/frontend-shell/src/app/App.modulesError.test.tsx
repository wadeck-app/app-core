import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.js';

const state = vi.hoisted((): { value: { error: unknown; data: unknown } } => ({ value: { error: undefined, data: undefined } }));
vi.mock('../modules/useModules.js', () => ({ useModules: () => state.value }));

describe('App (the module list cannot be fetched)', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/');
  });
  afterEach(() => {
    window.history.pushState({}, '', '/');
  });

  it('keeps the last list and shows no red error while a poll fails (the yellow notice of the server link says app-core is awaited)', () => {
    state.value = { error: new TypeError('Failed to fetch'), data: { modules: [{ id: 'steady', version: '1.0.0', extensionPoints: [] }], failed: [] } };
    render(<App />);
    expect(screen.queryByText(/Failed to load modules/)).toBeNull();
  });

  it('shows the red error, with the reason, when there is no list at all to keep', () => {
    state.value = { error: new TypeError('Failed to fetch'), data: undefined };
    render(<App />);
    expect(screen.getByText(/Failed to load modules: TypeError: Failed to fetch/)).toBeInTheDocument();
  });
});
