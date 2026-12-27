import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DateSettingsProvider } from '#src/dates/DateFormatContext.js';
import { TopBarActions } from './TopBarActions.js';

const realMatchMedia = window.matchMedia;

// A window narrower than the fold: the query of the bar matches.
function narrowWindow(narrow: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: narrow && query.includes('max-width'),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

const renderBar = () =>
  render(
    <MemoryRouter>
      <DateSettingsProvider>
        <TopBarActions modules={[]} />
      </DateSettingsProvider>
    </MemoryRouter>,
  );

describe('TopBarActions on a narrow window', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    window.matchMedia = realMatchMedia;
  });

  it('keeps every control in the bar on a wide window', () => {
    narrowWindow(false);
    renderBar();
    expect(screen.getByRole('button', { name: 'Theme' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
  });

  it('folds the controls into one "More actions" button, and they are all there once it is open', () => {
    narrowWindow(true);
    renderBar();
    expect(screen.queryByRole('button', { name: 'Theme' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('button', { name: 'Theme' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Date and time settings' })).toBeInTheDocument();
  });
});
