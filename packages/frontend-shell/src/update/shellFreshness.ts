import { getErrorMessage } from '../http/errors.js';
// A tab that stays open keeps the shell it loaded. This watches the build the server serves (/build-info.json) and, when it is not the one the tab runs,
// applies the stale policy (`onStale`, `visibilityChanged`, `reloadGuarded`): the only part meant to change.

export const BUILD_INFO_URL = '/build-info.json';
export const CHECK_EVERY_MS = 60_000;
export const RELOAD_GUARD_MS = 30_000;
export const RELOAD_AT_KEY = 'app-core.shell-reload-at';
export const RELOADED_FOR_KEY = 'app-core.shell-reloaded-for';

export interface FreshnessDeps {
  /** Id of the running shell; empty in development: nothing is checked. */
  buildId: string;
  fetchImpl: typeof fetch;
  reload: () => void;
  isHidden: () => boolean;
  now: () => number;
  storage: Pick<Storage, 'getItem' | 'setItem'>;
  /** Called once: show the notice (a visible tab is not reloaded under the user's hands). */
  showNotice: (serverId: string) => void;
}

export interface Freshness {
  check: () => Promise<void>;
  /** Call on `visibilitychange`. */
  visibilityChanged: () => void;
}

export function createFreshness(deps: FreshnessDeps): Freshness {
  let staleFor: string | undefined;
  let warned = false;
  let noticed = false;
  let blocked = false;

  // Never twice within 30 s, and never again for a build already reloaded for: a reload that did not help is said once, not repeated.
  function reloadGuarded(serverId: string): void {
    if (deps.storage.getItem(RELOADED_FOR_KEY) === serverId) {
      if (!blocked) {
        blocked = true;
        console.error(`[app-core] the shell still runs build ${deps.buildId} after a reload, the server serves ${serverId}: not reloading again. Reload by hand or restart app-core.`);
      }
      return;
    }
    const last = Number(deps.storage.getItem(RELOAD_AT_KEY) ?? '0');
    if (deps.now() - last < RELOAD_GUARD_MS) {
      return;
    }
    deps.storage.setItem(RELOAD_AT_KEY, String(deps.now()));
    deps.storage.setItem(RELOADED_FOR_KEY, serverId);
    deps.reload();
  }

  // Policy: a hidden tab reloads at once (nobody sees it); a visible one gets the notice and reloads as soon as it goes hidden.
  function onStale(serverId: string): void {
    staleFor = serverId;
    if (deps.isHidden()) {
      reloadGuarded(serverId);
    } else if (!noticed) {
      noticed = true;
      deps.showNotice(serverId);
    }
  }

  async function check(): Promise<void> {
    if (deps.buildId === '') {
      return;
    }
    try {
      const res = await deps.fetchImpl(BUILD_INFO_URL, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const served = ((await res.json()) as { builtAt?: unknown }).builtAt;
      if (typeof served !== 'string') {
        throw new Error('no "builtAt" in the answer');
      }
      if (served !== deps.buildId) {
        onStale(served);
      }
    } catch (err) {
      if (!warned) {
        warned = true;
        console.warn(`[app-core] cannot tell whether the shell is up to date (GET ${BUILD_INFO_URL}): ${getErrorMessage(err)}`);
      }
    }
  }

  function visibilityChanged(): void {
    if (deps.isHidden()) {
      if (staleFor !== undefined) {
        reloadGuarded(staleFor);
      }
    } else {
      void check();
    }
  }

  return { check, visibilityChanged };
}
