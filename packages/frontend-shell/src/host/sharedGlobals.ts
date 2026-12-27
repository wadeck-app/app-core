import { elevate } from '../auth/session/elevation.js';
import { fetcher } from '../http/fetcher.js';
import { getActiveScenarioFetcher } from '../scenarios/fetching/activeScenario.js';

declare global {
  // eslint-disable-next-line no-var
  var __APP_CORE_SHARED__: Record<string, unknown> | undefined;
}

// Where the shell gives `{ elevate, fetcher }` to the dsl-lib components of the modules: the SDK entry `@wadeck-app/app-core-sdk/shell`
// (packages/app-core-sdk/src/shell/shell.ts) reads this key. A test keeps the two literals equal.
export const APP_CORE_SHELL_GLOBAL = '__APP_CORE_SHELL__';

// Gives the shell's own `elevate` and `fetcher` to the dsl-lib components; ensureSharedGlobals() does it before any bundle is imported.
// While a page runs on a scenario (mock backend in the browser), its components get the scenario's fetcher and `elevate` unlocks nothing: no request
// reaches the real backend, so there is no sensitive route to unlock and no PIN dialog to open. Read at each call: the choice changes while the page lives.
export function installShellApi(): void {
  Reflect.set(globalThis, APP_CORE_SHELL_GLOBAL, {
    elevate: (): Promise<void> => (getActiveScenarioFetcher() === undefined ? elevate() : Promise.resolve()),
    fetcher: (url: string, params?: Record<string, string>, body?: unknown, extraHeaders?: Record<string, string>): Promise<unknown> =>
      Promise.resolve((getActiveScenarioFetcher() ?? fetcher)(url, params, body, extraHeaders)),
  });
}

let pending: Promise<void> | undefined;

// Module bundles (dsl-lib) are built with these packages externalized and read them from
// globalThis.__APP_CORE_SHARED__, so the shell and every module share one React, one router and
// one dsl-ui. Loaded on demand (dynamic imports keep the namespaces out of the main chunk, whose
// tree-shaking and lazy chunks they would defeat) and resolved to the very same module instances the shell
// itself uses. Must complete before any module bundle is imported.
export function ensureSharedGlobals(): Promise<void> {
  pending ??= (async () => {
    installShellApi();
    const [react, jsxRuntime, reactDom, reactDomClient, reactRouterDom, dslUi, dslRenderer] = await Promise.all([
      import('react'),
      import('react/jsx-runtime'),
      import('react-dom'),
      import('react-dom/client'),
      import('react-router-dom'),
      import('@wadeck-app/dsl-ui'),
      import('@wadeck-app/dsl-renderer'),
    ]);
    globalThis.__APP_CORE_SHARED__ = {
      react,
      'react/jsx-runtime': jsxRuntime,
      'react-dom': reactDom,
      'react-dom/client': reactDomClient,
      'react-router-dom': reactRouterDom,
      '@wadeck-app/dsl-ui': dslUi,
      '@wadeck-app/dsl-renderer': dslRenderer,
    };
  })();
  return pending;
}
