import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DateSettingsProvider } from '../dates/DateFormatContext.js';
import type { LoadedModuleSummary } from '../modules/types.js';
import { AppLayout } from './AppLayout.js';
import { navModulesFor } from './menu/navModel.js';
import { SUBBAR_HEIGHT_VARIABLE } from './trail/usePublishedHeight.js';

const page = (slot: string, label: string | undefined, path?: string) => ({ kind: 'page', slot, label, path, view: {}, rawYaml: '' });
const modules: LoadedModuleSummary[] = [{ id: 'flow', version: '1.0.0', extensionPoints: [page('nav', 'Flow Logs', '/logs')] }];

// A section scrolled to by a click must stop under the sticky sub-bar too: the shell tells its height to the page as a CSS variable.
describe('AppLayout publishes the height of the sticky sub-bar', () => {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 77 });
    vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} });
    document.documentElement.style.removeProperty(SUBBAR_HEIGHT_VARIABLE);
  });
  afterEach(() => {
    if (original !== undefined) {
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', original);
    }
    vi.unstubAllGlobals();
  });

  const renderAt = (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <DateSettingsProvider>
          <Routes>
            <Route path="*" element={<AppLayout modules={modules} navModules={navModulesFor(modules)}><p>content</p></AppLayout>} />
          </Routes>
        </DateSettingsProvider>
      </MemoryRouter>,
    );

  it('sets --app-shell-subbar-height to the height of the sub-bar on a page that has one', () => {
    renderAt('/modules/flow/logs');
    expect(document.documentElement.style.getPropertyValue(SUBBAR_HEIGHT_VARIABLE)).toBe('77px');
  });

  it('puts it back to 0px when the layout goes away', () => {
    const view = renderAt('/modules/flow/logs');
    view.unmount();
    expect(document.documentElement.style.getPropertyValue(SUBBAR_HEIGHT_VARIABLE)).toBe('0px');
  });
});
