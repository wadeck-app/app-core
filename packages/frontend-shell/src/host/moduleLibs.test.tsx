import React from 'react';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ComponentRegistryEntry } from '@wadeck-app/dsl-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModulePage } from '../modules/ModulePage.js';
import { appRegistry, registerModuleEntries, unregisterModuleEntries } from './registry.js';
import { ensureSharedGlobals } from './sharedGlobals.js';
import { ModuleLibGate, ModuleLibsProvider, useModuleLibs, type LibImporter } from './useModuleLibs.js';
import type { LoadedModuleSummary } from '../modules/types.js';

function hello(text: string): ComponentRegistryEntry {
  return {
    name: 'Hello',
    category: 'atomic',
    tags: [],
    render: ({ node }) => (
      <span data-testid="hello">
        {text} {String(node['who'] ?? '')}
      </span>
    ),
  };
}

function moduleWithLib(id: string, entryUrl: string, cssUrl?: string): LoadedModuleSummary {
  return { id, version: '1.0.0', extensionPoints: [], dslLib: { entryUrl, cssUrl } };
}

afterEach(() => {
  unregisterModuleEntries('orchestrator');
  unregisterModuleEntries('other');
  document.head.querySelectorAll('link[data-module-lib]').forEach((el) => el.remove());
});

describe('shared singletons for module bundles', () => {
  it('publishes every documented package on globalThis.__APP_CORE_SHARED__ as the shell\'s own instances', async () => {
    await ensureSharedGlobals();
    const shared = globalThis.__APP_CORE_SHARED__;
    expect(Object.keys(shared ?? {}).sort()).toEqual(
      ['@wadeck-app/dsl-renderer', '@wadeck-app/dsl-ui', 'react', 'react-dom', 'react-dom/client', 'react-router-dom', 'react/jsx-runtime'],
    );
    expect(shared?.['react']).toBe(await import('react'));
    expect(shared?.['react-router-dom']).toBe(await import('react-router-dom'));
    expect(shared?.['@wadeck-app/dsl-ui']).toBe(await import('@wadeck-app/dsl-ui'));
    expect(shared?.['@wadeck-app/dsl-renderer']).toBe(await import('@wadeck-app/dsl-renderer'));
  });
});

describe('module registry entries', () => {
  it('registers entries under <moduleId>:<name>, replaces them and removes them', () => {
    registerModuleEntries('orchestrator', [hello('v1')]);
    expect(Object.keys(appRegistry)).toContain('orchestrator:Hello');
    expect(appRegistry['Hello']).toBeUndefined();

    registerModuleEntries('orchestrator', [{ ...hello('v2'), name: 'Other' }]);
    expect(appRegistry['orchestrator:Hello']).toBeUndefined();
    expect(appRegistry['orchestrator:Other']).toBeDefined();

    unregisterModuleEntries('orchestrator');
    expect(appRegistry['orchestrator:Other']).toBeUndefined();
  });

  it('keeps the built-in dsl-ui entries untouched', () => {
    const before = Object.keys(appRegistry).filter((k) => !k.includes(':')).length;
    registerModuleEntries('orchestrator', [hello('v1')]);
    unregisterModuleEntries('orchestrator');
    expect(Object.keys(appRegistry).filter((k) => !k.includes(':')).length).toBe(before);
  });
});

describe('useModuleLibs', () => {
  it('loads a module lib once per URL, registers its entries and injects its stylesheet', async () => {
    const importer = vi.fn<LibImporter>(async () => ({ default: [hello('v1')] }));
    const modules = [moduleWithLib('orchestrator', '/lib/a.mjs?v=1', '/lib/a.css?v=1')];
    const { result, rerender } = renderHook(({ list }) => useModuleLibs(list, importer), { initialProps: { list: modules } });

    expect(result.current['orchestrator']).toEqual({ state: 'loading' });
    await waitFor(() => expect(result.current['orchestrator']?.state).toBe('ready'));
    expect(appRegistry['orchestrator:Hello']).toBeDefined();
    expect(document.head.querySelector('link[data-module-lib="orchestrator"]')?.getAttribute('href')).toBe('/lib/a.css?v=1');

    rerender({ list: [...modules] });
    rerender({ list: [moduleWithLib('orchestrator', '/lib/a.mjs?v=1', '/lib/a.css?v=1')] });
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it('swaps components and stylesheet when the URL changes', async () => {
    const importer = vi.fn<LibImporter>(async (url) => ({ default: [hello(url.includes('v=2') ? 'v2' : 'v1')] }));
    const { result, rerender } = renderHook(({ list }) => useModuleLibs(list, importer), {
      initialProps: { list: [moduleWithLib('orchestrator', '/lib/a.mjs?v=1', '/lib/a.css?v=1')] },
    });
    await waitFor(() => expect(result.current['orchestrator']?.state).toBe('ready'));
    const firstGeneration = result.current['orchestrator'];

    rerender({ list: [moduleWithLib('orchestrator', '/lib/a.mjs?v=2', '/lib/a.css?v=2')] });
    await waitFor(() => expect(importer).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current['orchestrator']).not.toEqual(firstGeneration));
    await waitFor(() => expect(result.current['orchestrator']?.state).toBe('ready'));

    const links = document.head.querySelectorAll('link[data-module-lib="orchestrator"]');
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute('href')).toBe('/lib/a.css?v=2');
  });

  // Hot reload: the old components stay registered, and the status stays "ready", until the new bundle is imported: a page that renders in
  // between finds its components instead of "component not found".
  it('keeps the old components and the ready status while the bundle of the new URL is being imported', async () => {
    let release: (value: { default: unknown }) => void = () => undefined;
    const importer = vi.fn<LibImporter>((url) => (url.includes('v=2') ? new Promise((resolve) => (release = resolve)) : Promise.resolve({ default: [hello('v1')] })));
    const { result, rerender } = renderHook(({ list }) => useModuleLibs(list, importer), {
      initialProps: { list: [moduleWithLib('orchestrator', '/lib/a.mjs?v=1', '/lib/a.css?v=1')] },
    });
    await waitFor(() => expect(result.current['orchestrator']?.state).toBe('ready'));
    const first = result.current['orchestrator'];

    rerender({ list: [moduleWithLib('orchestrator', '/lib/a.mjs?v=2', '/lib/a.css?v=2')] });
    await waitFor(() => expect(importer).toHaveBeenCalledTimes(2));
    expect(appRegistry['orchestrator:Hello']).toBeDefined();
    expect(result.current['orchestrator']).toEqual(first);
    expect(document.head.querySelector('link[data-module-lib="orchestrator"]')?.getAttribute('href')).toBe('/lib/a.css?v=1');

    await act(async () => release({ default: [hello('v2')] }));
    await waitFor(() => expect(result.current['orchestrator']).not.toEqual(first));
    expect(result.current['orchestrator']?.state).toBe('ready');
    const links = document.head.querySelectorAll('link[data-module-lib="orchestrator"]');
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute('href')).toBe('/lib/a.css?v=2');
  });

  it('drops entries, stylesheet and status when the module disappears', async () => {
    const importer = vi.fn<LibImporter>(async () => ({ default: [hello('v1')] }));
    const { result, rerender } = renderHook(({ list }) => useModuleLibs(list, importer), {
      initialProps: { list: [moduleWithLib('orchestrator', '/lib/a.mjs?v=1', '/lib/a.css?v=1')] },
    });
    await waitFor(() => expect(result.current['orchestrator']?.state).toBe('ready'));

    rerender({ list: [] });
    await waitFor(() => expect(result.current['orchestrator']).toBeUndefined());
    expect(appRegistry['orchestrator:Hello']).toBeUndefined();
    expect(document.head.querySelector('link[data-module-lib]')).toBeNull();
  });

  it('says in the console and to the server log when it removes the components of a module the list no longer has', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const posted: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      posted.push(String(init?.body ?? ''));
      return new Response('{}');
    });
    const importer = vi.fn<LibImporter>(async () => ({ default: [hello('v1')] }));
    const { result, rerender } = renderHook(({ list }) => useModuleLibs(list, importer), {
      initialProps: { list: [moduleWithLib('dropme', '/lib/a.mjs?v=1')] },
    });
    await waitFor(() => expect(result.current['dropme']?.state).toBe('ready'));
    rerender({ list: [] });
    await waitFor(() => expect(result.current['dropme']).toBeUndefined());
    expect(warn.mock.calls.map((c) => String(c[0])).join('\n')).toMatch(/components of module "dropme" removed.*1 component.*no longer listed/);
    expect(posted.join('\n')).toMatch(/dropme.*no longer listed/);
    vi.restoreAllMocks();
  });

  it('reports an import failure with the module id and URL', async () => {
    const importer: LibImporter = async () => {
      throw new Error('boom');
    };
    const { result } = renderHook(() => useModuleLibs([moduleWithLib('orchestrator', '/lib/a.mjs?v=1')], importer));
    await waitFor(() => expect(result.current['orchestrator']?.state).toBe('error'));
    const status = result.current['orchestrator'];
    expect(status?.state === 'error' ? status.message : '').toMatch(/module "orchestrator".*\/lib\/a\.mjs\?v=1.*boom/);
  });

  it('reports a bundle that does not default-export component entries', async () => {
    const importer: LibImporter = async () => ({ default: { not: 'an array' } });
    const { result } = renderHook(() => useModuleLibs([moduleWithLib('orchestrator', '/lib/a.mjs?v=1')], importer));
    await waitFor(() => expect(result.current['orchestrator']?.state).toBe('error'));
    const status = result.current['orchestrator'];
    expect(status?.state === 'error' ? status.message : '').toContain('default-export an array');
    expect(appRegistry['orchestrator:Hello']).toBeUndefined();
  });

  it('rejects an entry without a render function and one whose name already has a prefix', async () => {
    const noRender: LibImporter = async () => ({ default: [{ name: 'Broken' }] });
    const first = renderHook(() => useModuleLibs([moduleWithLib('orchestrator', '/lib/a.mjs?v=1')], noRender));
    await waitFor(() => expect(first.result.current['orchestrator']?.state).toBe('error'));

    const prefixed: LibImporter = async () => ({ default: [{ ...hello('x'), name: 'orchestrator:Hello' }] });
    const second = renderHook(() => useModuleLibs([moduleWithLib('orchestrator', '/lib/b.mjs?v=1')], prefixed));
    await waitFor(() => expect(second.result.current['orchestrator']?.state).toBe('error'));
    const status = second.result.current['orchestrator'];
    expect(status?.state === 'error' ? status.message : '').toContain('without ":"');
    expect(appRegistry['orchestrator:orchestrator:Hello']).toBeUndefined();
  });

  it('injects one stylesheet when a module is dropped and re-registered with the same URL during an import', async () => {
    const resolvers: Array<() => void> = [];
    const importer: LibImporter = (url) =>
      new Promise((resolve) => {
        resolvers.push(() => resolve({ default: [hello(url)] }));
      });
    const lib = moduleWithLib('orchestrator', '/lib/a.mjs?v=1', '/lib/a.css?v=1');
    const { result, rerender } = renderHook(({ list }) => useModuleLibs(list, importer), { initialProps: { list: [lib] } });

    rerender({ list: [] });
    rerender({ list: [moduleWithLib('orchestrator', '/lib/a.mjs?v=1', '/lib/a.css?v=1')] });
    expect(resolvers).toHaveLength(2);

    await act(async () => {
      resolvers[0]?.();
      resolvers[1]?.();
    });
    await waitFor(() => expect(result.current['orchestrator']?.state).toBe('ready'));
    expect(document.head.querySelectorAll('link[data-module-lib="orchestrator"]')).toHaveLength(1);
  });
});

describe('ModuleLibGate', () => {
  const gate = (statuses: React.ComponentProps<typeof ModuleLibsProvider>['value']) =>
    render(
      <ModuleLibsProvider value={statuses}>
        <ModuleLibGate moduleId="orchestrator">
          <p>content</p>
        </ModuleLibGate>
      </ModuleLibsProvider>,
    );

  it('shows a loading state, an alert on error, and the content when ready or when the module has no lib', () => {
    gate({ orchestrator: { state: 'loading' } }).unmount();
    expect(screen.queryByText('content')).toBeNull();

    const error = gate({ orchestrator: { state: 'error', message: 'it broke' } });
    expect(screen.getByRole('alert')).toHaveTextContent('it broke');
    error.unmount();

    gate({ orchestrator: { state: 'ready', generation: 1 } }).unmount();
    expect(screen.queryByText('content')).toBeNull();
    gate({});
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('shows the content when ready', () => {
    gate({ orchestrator: { state: 'ready', generation: 1 } });
    expect(screen.getByText('content')).toBeInTheDocument();
  });
});

describe('a module component used from YAML as $type: <moduleId>:<Name>', () => {
  it('renders through the real GenericPageRunner and registry', async () => {
    registerModuleEntries('orchestrator', [hello('hi')]);
    const modules: LoadedModuleSummary[] = [
      {
        id: 'orchestrator',
        version: '1.0.0',
        extensionPoints: [
          { kind: 'page', slot: 'nav', label: 'P', view: {}, rawYaml: '$type: orchestrator:Hello\nwho: world\n' },
        ],
      },
    ];
    render(
      <MemoryRouter initialEntries={['/modules/orchestrator/0']}>
        <Routes>
          <Route path="/modules/:moduleId/:index" element={<ModulePage modules={modules} />} />
        </Routes>
      </MemoryRouter>,
    );
    await act(async () => {});
    expect(await screen.findByTestId('hello')).toHaveTextContent('hi world');
  });
});

// A page that shows "Unknown component type: other:Gauge" was never tried again: the lib of "other" failed once (the server was restarting) and
// the same URL was never imported again, or "other" was still loading when the page rendered, and the page did not look again when it was ready.
describe('useModuleLibs: a failed import is tried again', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('imports again after a delay, says it will, and ends ready once the server answers', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const importer: LibImporter = async () => {
      calls += 1;
      if (calls === 1) {
        throw new TypeError('Failed to fetch');
      }
      return { default: [hello('v1')] };
    };
    const { result } = renderHook(() => useModuleLibs([moduleWithLib('orchestrator', '/lib/a.mjs?v=1')], importer));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    const failed = result.current['orchestrator'];
    expect(failed?.state).toBe('error');
    expect(failed?.state === 'error' ? failed.message : '').toMatch(/trying again in 2 s/i);
    expect(failed?.state === 'error' ? failed.message : '').not.toContain('Failed to fetch');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(calls).toBe(2);
    expect(result.current['orchestrator']?.state).toBe('ready');
    expect(appRegistry['orchestrator:Hello']).toBeDefined();
  });

  it('waits longer each time and stops trying once the module is gone', async () => {
    vi.useFakeTimers();
    const importer = vi.fn<LibImporter>(async () => {
      throw new Error('boom');
    });
    const { result, rerender } = renderHook(({ list }) => useModuleLibs(list, importer), { initialProps: { list: [moduleWithLib('orchestrator', '/lib/a.mjs?v=1')] } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(importer).toHaveBeenCalledTimes(2);
    const second = result.current['orchestrator'];
    expect(second?.state === 'error' ? second.message : '').toMatch(/trying again in 5 s/i);

    rerender({ list: [] });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(importer).toHaveBeenCalledTimes(2);
    expect(result.current['orchestrator']).toBeUndefined();
  });
});

describe('ModuleLibGate: the components of the other modules', () => {
  function Counter({ log }: { log: string[] }): React.ReactElement {
    React.useEffect(() => {
      log.push('mount');
    }, [log]);
    return <p>content</p>;
  }

  const tree = (statuses: React.ComponentProps<typeof ModuleLibsProvider>['value'], log: string[]) => (
    <ModuleLibsProvider value={statuses}>
      <ModuleLibGate moduleId="orchestrator">
        <Counter log={log} />
      </ModuleLibGate>
    </ModuleLibsProvider>
  );

  it('waits, the first time, for the libs still loading (its page may use their components), and names them', () => {
    const log: string[] = [];
    const view = render(tree({ orchestrator: { state: 'ready', generation: 1 }, other: { state: 'loading' } }, log));
    expect(screen.queryByText('content')).toBeNull();
    expect(screen.getByText(/other/)).toBeInTheDocument();
    view.rerender(tree({ orchestrator: { state: 'ready', generation: 1 }, other: { state: 'ready', generation: 2 } }, log));
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('does not wait for a lib that failed: its error is shown elsewhere and it is tried again', () => {
    render(tree({ orchestrator: { state: 'ready', generation: 1 }, other: { state: 'error', message: 'it broke' } }, []));
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('keeps the page mounted when another lib is ready later (a retry that worked, a new version): the page is rendered again with the new registry, not mounted again (ModulePage.libSwap.test.tsx)', () => {
    const log: string[] = [];
    const view = render(tree({ orchestrator: { state: 'ready', generation: 1 }, other: { state: 'error', message: 'it broke' } }, log));
    expect(log).toEqual(['mount']);
    view.rerender(tree({ orchestrator: { state: 'ready', generation: 1 }, other: { state: 'ready', generation: 2 } }, log));
    expect(log).toEqual(['mount']);
  });

  it('does not hide a page already shown when another lib starts loading again (a new version of it)', () => {
    const log: string[] = [];
    const view = render(tree({ orchestrator: { state: 'ready', generation: 1 }, other: { state: 'ready', generation: 2 } }, log));
    view.rerender(tree({ orchestrator: { state: 'ready', generation: 1 }, other: { state: 'loading' } }, log));
    expect(screen.getByText('content')).toBeInTheDocument();
  });
});

// `app-core-cli package` bundles a lib with NODE_ENV=production, which turns the known keys of every generated entry into `[]`; the shell in
// development then called every key of every component of the module "unknown" ("Known keys: (none)", 14 times on one page).
describe('module entries whose known keys were stripped by the production build', () => {
  afterEach(() => {
    unregisterModuleEntries('other');
  });

  it('are registered without known keys, so the renderer says "keys not checked" once instead of calling every key unknown', () => {
    registerModuleEntries('other', [
      { ...hello('v1'), name: 'Stripped', knownKeys: [] },
      { ...hello('v1'), name: 'Real', knownKeys: ['who'] },
    ]);
    expect(appRegistry['other:Stripped']?.knownKeys).toBeUndefined();
    expect(appRegistry['other:Real']?.knownKeys).toEqual(['who']);
  });

  it('leaves the entry of the module untouched (the registered one is a copy)', () => {
    const entry = { ...hello('v1'), name: 'Stripped', knownKeys: [] as string[] };
    registerModuleEntries('other', [entry]);
    expect(entry.knownKeys).toEqual([]);
  });
});

// A browser keeps a failed `import(url)` in its module map: importing the same URL again fails at once, without asking the server. The retry has to
// ask for another URL (a query parameter the server ignores), or it can never succeed and the page needs a manual refresh.
describe('useModuleLibs: the retry asks for another URL', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('adds a retry parameter to the entry URL, a new one each time, and keeps the URL of the first attempt', async () => {
    vi.useFakeTimers();
    const urls: string[] = [];
    const importer: LibImporter = async (url) => {
      urls.push(url);
      throw new TypeError('Failed to fetch');
    };
    renderHook(() => useModuleLibs([moduleWithLib('orchestrator', '/lib/a.mjs?v=1')], importer));
    for (const wait of [0, 2100, 5100]) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(wait);
      });
    }
    expect(urls).toEqual(['/lib/a.mjs?v=1', '/lib/a.mjs?v=1&retry=1', '/lib/a.mjs?v=1&retry=2']);
  });

  it('adds it with "?" when the URL has no query', async () => {
    vi.useFakeTimers();
    const urls: string[] = [];
    const importer: LibImporter = async (url) => {
      urls.push(url);
      throw new Error('boom');
    };
    renderHook(() => useModuleLibs([moduleWithLib('orchestrator', '/lib/a.mjs')], importer));
    for (const wait of [0, 2100]) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(wait);
      });
    }
    expect(urls).toEqual(['/lib/a.mjs', '/lib/a.mjs?retry=1']);
  });
});

// While the server is down, a lib that is ready stays registered: only the import that failed is tried again.
describe('useModuleLibs: an outage keeps the components already registered', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the registered components of a ready lib while another lib fails and retries', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const importer: LibImporter = async (url) => {
      if (url.startsWith('/lib/b.mjs')) {
        calls += 1;
        if (calls < 3) {
          throw new TypeError('Failed to fetch');
        }
      }
      return { default: [hello('v1')] };
    };
    const list = [moduleWithLib('alpha', '/lib/a.mjs?v=1'), moduleWithLib('beta', '/lib/b.mjs?v=1')];
    const { result, rerender } = renderHook(({ l }) => useModuleLibs(l, importer), { initialProps: { l: list } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current['alpha']?.state).toBe('ready');
    expect(result.current['beta']?.state).toBe('error');
    // The module list is polled again meanwhile, with the same entries.
    rerender({ l: [...list] });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(appRegistry['alpha:Hello']).toBeDefined();
    expect(result.current['alpha']?.state).toBe('ready');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5100);
    });
    expect(result.current['beta']?.state).toBe('ready');
    expect(appRegistry['alpha:Hello']).toBeDefined();
    expect(appRegistry['beta:Hello']).toBeDefined();
  });
});
