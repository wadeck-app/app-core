import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DensityApplier } from './DensityApplier.js';
import { DEFAULT_DENSITY, DENSITY_KEY, DENSITY_TOKENS, readDensity, writeDensity } from './density.js';
import { ThemeControls } from './ThemeControls.js';

const root = document.documentElement;
const tokenNames = Object.keys(DENSITY_TOKENS.compact);

beforeEach(() => {
  localStorage.clear();
  tokenNames.forEach((name) => root.style.removeProperty(name));
});
afterEach(() => vi.restoreAllMocks());

describe('density (the user setting of the Theme popup)', () => {
  it('is "default" until the user changes it, and keeps a stored level', () => {
    expect(DEFAULT_DENSITY).toBe('default');
    expect(readDensity()).toBe('default');
    writeDensity('compact');
    expect(localStorage.getItem(DENSITY_KEY)).toBe('compact');
    expect(readDensity()).toBe('compact');
  });

  it('refuses a level that does not exist, naming the levels', () => {
    expect(() => writeDensity('tiny' as never)).toThrow(/compact, default, comfortable/);
  });

  it('says once that a stored level is unusable and uses the default, never silently', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    localStorage.setItem(DENSITY_KEY, 'tiny');
    expect(readDensity()).toBe('default');
    expect(readDensity()).toBe('default');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain(DENSITY_KEY);
  });

  it('defines the six size tokens dsl-ui reads, for compact and comfortable; the default level defines none (dsl-ui keeps its own values)', () => {
    expect(tokenNames.sort()).toEqual(['--leading-base', '--leading-sm', '--leading-xs', '--text-base', '--text-sm', '--text-xs']);
    expect(Object.keys(DENSITY_TOKENS.comfortable).sort()).toEqual(tokenNames);
    expect(DENSITY_TOKENS.default).toEqual({});
  });
});

describe('DensityApplier', () => {
  it('puts the tokens of the stored level on <html> and removes them for the default level', () => {
    localStorage.setItem(DENSITY_KEY, 'compact');
    const view = render(<DensityApplier />);
    expect(root.style.getPropertyValue('--text-sm')).toBe(DENSITY_TOKENS.compact['--text-sm']);
    expect(root.style.getPropertyValue('--leading-sm')).toBe(DENSITY_TOKENS.compact['--leading-sm']);
    view.unmount();
    expect(root.style.getPropertyValue('--text-sm')).toBe('');
  });

  it('follows a change at once', () => {
    render(<DensityApplier />);
    expect(root.style.getPropertyValue('--text-sm')).toBe('');
    act(() => writeDensity('comfortable'));
    expect(root.style.getPropertyValue('--text-sm')).toBe(DENSITY_TOKENS.comfortable['--text-sm']);
    act(() => writeDensity('default'));
    expect(root.style.getPropertyValue('--text-sm')).toBe('');
  });
});

describe('ThemeControls: density', () => {
  it('offers the three levels in the popover and applies the chosen one', () => {
    render(
      <MemoryRouter>
        <DensityApplier />
        <ThemeControls />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Theme' }));
    const group = screen.getByRole('radiogroup', { name: 'Density' });
    expect(within(group).getByRole('radio', { name: 'Default' })).toBeChecked();
    fireEvent.click(within(group).getByRole('radio', { name: 'Compact' }));
    expect(localStorage.getItem(DENSITY_KEY)).toBe('compact');
    expect(root.style.getPropertyValue('--text-sm')).toBe(DENSITY_TOKENS.compact['--text-sm']);
  });
});
