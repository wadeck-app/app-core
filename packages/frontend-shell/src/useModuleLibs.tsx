import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRegistryEntry } from '@wadeck-app/dsl-renderer';
import { moduleComponentCount, registerModuleEntries, unregisterModuleEntries } from './registry.js';
import { getErrorMessage } from './errors.js';
import { reportClientError } from './clientReport.js';
import { ensureSharedGlobals } from './sharedGlobals.js';
import type { LoadedModuleSummary } from './types.js';

export type ModuleLibStatus =
  | { state: 'loading' }
  // `generation` changes every time the module's components are (re)registered, so views remount.
  | { state: 'ready'; generation: number }
  | { state: 'error'; message: string };

export type ModuleLibStatuses = Record<string, ModuleLibStatus>;

export type LibImporter = (url: string) => Promise<{ default?: unknown }>;

const defaultImporter: LibImporter = async (url) => {
  await ensureSharedGlobals();
  return (await import(/* @vite-ignore */ url)) as { default?: unknown };
};

interface LoadedLib {
  entryUrl: string;
  cssUrl?: string;
  link?: HTMLLinkElement;
}

function injectCss(moduleId: string, href: string): HTMLLinkElement {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.dataset['moduleLib'] = moduleId;
  document.head.appendChild(link);
  return link;
}

function isEntryList(value: unknown): value is ComponentRegistryEntry[] {
  return (
    Array.isArray(value) &&
    value.every((v) => {
      if (typeof v !== 'object' || v === null) {
        return false;
      }
      const candidate = v as { name?: unknown; render?: unknown };
      return typeof candidate.name === 'string' && typeof candidate.render === 'function';
    })
  );
}

// The shell adds the "<moduleId>:" prefix itself; a name already containing ":" would be double-prefixed.
function checkEntryNames(entries: ComponentRegistryEntry[]): void {
  const bad = entries.find((entry) => entry.name.includes(':') || entry.name === '');
  if (bad) {
    throw new Error(`the component name "${bad.name}" must be a plain name without ":" (app-core registers it as "<moduleId>:<name>")`);
  }
}

// A lib whose import failed (the server was restarting, a network blip) is imported again after a growing delay, for as long as the module is
// listed: the same URL would otherwise never be tried again and its components stay unknown on every page that uses them.
const RETRY_DELAYS_MS = [2000, 5000, 15_000, 30_000, 60_000];

// A browser keeps a failed `import(url)` in its module map: the same URL fails again without asking the server. A retry asks for another one, with a
// parameter the server ignores.
const retryUrl = (url: string, failures: number): string => (failures === 0 ? url : `${url}${url.includes('?') ? '&' : '?'}retry=${failures}`);

// Keeps the registry in step with the polled module list: loads the dsl-lib of every module that
// declares one (once per entry URL), and drops the components and stylesheet of modules that
// disappeared or whose URL changed (hot-swap). Statuses drive the per-module render gate.
export function useModuleLibs(modules: LoadedModuleSummary[], importer: LibImporter = defaultImporter): ModuleLibStatuses {
  const [statuses, setStatuses] = useState<ModuleLibStatuses>({});
  const loaded = useRef(new Map<string, LoadedLib>());
  const attempts = useRef(new Map<string, string>());
  const generation = useRef(0);
  const failures = useRef(new Map<string, number>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const [retryTick, setRetryTick] = useState(0);

  useEffect(
    () => () => {
      timers.current.forEach((timer) => clearTimeout(timer));
      timers.current.clear();
    },
    [],
  );

  useEffect(() => {
    const desired = new Map(modules.filter((m) => m.dslLib !== undefined).map((m) => [m.id, m.dslLib!]));

    const setStatus = (id: string, status: ModuleLibStatus | undefined): void => {
      setStatuses((prev) => {
        const next = { ...prev };
        if (status === undefined) {
          delete next[id];
        } else {
          next[id] = status;
        }
        return next;
      });
    };

    const drop = (id: string): void => {
      // The pages that still show a component of this module say "Unknown component type" from now on: leave the reason in the console and in
      // the server log (a module absent from one answer of GET /api/modules, a failed update...), so an "Unknown component" is never unexplained.
      const removed = moduleComponentCount(id);
      if (removed > 0) {
        const why = `components of module "${id}" removed (${removed} component${removed === 1 ? '' : 's'}): the module is no longer listed by GET /api/modules`;
        console.warn(`[app-core] ${why}. Pages that use them show "Unknown component type" until it is listed again.`);
        reportClientError('lib-load', why, id);
      }
      loaded.current.get(id)?.link?.remove();
      loaded.current.delete(id);
      attempts.current.delete(id);
      failures.current.delete(id);
      clearTimeout(timers.current.get(id));
      timers.current.delete(id);
      unregisterModuleEntries(id);
      setStatus(id, undefined);
    };

    for (const id of [...loaded.current.keys(), ...attempts.current.keys()]) {
      const want = desired.get(id);
      const have = loaded.current.get(id);
      const attempted = attempts.current.get(id);
      if (want === undefined) {
        drop(id);
      } else if (have !== undefined && (have.entryUrl !== want.entryUrl || have.cssUrl !== want.cssUrl)) {
        // A new URL (hot reload): the components and the stylesheet in place stay until the new bundle is imported, so a page that renders
        // meanwhile finds its components instead of "component not found". The failed attempts of the old URL are forgotten.
        failures.current.delete(id);
        clearTimeout(timers.current.get(id));
        timers.current.delete(id);
      } else if (have === undefined && attempted !== undefined && attempted !== want.entryUrl) {
        drop(id);
      }
    }

    for (const [id, want] of desired) {
      if (loaded.current.get(id)?.entryUrl === want.entryUrl || attempts.current.get(id) === want.entryUrl) {
        continue;
      }
      attempts.current.set(id, want.entryUrl);
      // A retry keeps showing the failure (and the time of the next try) instead of flashing back to loading.
      if (!failures.current.has(id) && !loaded.current.has(id)) {
        setStatus(id, { state: 'loading' });
      }
      void importer(retryUrl(want.entryUrl, failures.current.get(id) ?? 0))
        .then((mod) => {
          // A module dropped and re-registered with the same URL while this import was in flight has a
          // second import pending: only the first to finish may register and inject the stylesheet.
          if (attempts.current.get(id) !== want.entryUrl || loaded.current.get(id)?.entryUrl === want.entryUrl) {
            return;
          }
          if (!isEntryList(mod.default)) {
            throw new Error('the bundle must default-export an array of component registry entries ({ name, render, ... })');
          }
          checkEntryNames(mod.default);
          registerModuleEntries(id, mod.default);
          loaded.current.get(id)?.link?.remove();
          const link = want.cssUrl === undefined ? undefined : injectCss(id, want.cssUrl);
          loaded.current.set(id, { entryUrl: want.entryUrl, cssUrl: want.cssUrl, link });
          failures.current.delete(id);
          generation.current += 1;
          setStatus(id, { state: 'ready', generation: generation.current });
        })
        .catch((err: unknown) => {
          if (attempts.current.get(id) !== want.entryUrl) {
            return;
          }
          const count = failures.current.get(id) ?? 0;
          reportClientError('lib-load', `Failed to load the components of module "${id}" from ${want.entryUrl} (attempt ${count + 1}): ${getErrorMessage(err)}`, id);
          failures.current.set(id, count + 1);
          const delay = RETRY_DELAYS_MS[Math.min(count, RETRY_DELAYS_MS.length - 1)]!;
          setStatus(id, {
            state: 'error',
            message: `Failed to load the components of module "${id}" from ${want.entryUrl}: ${getErrorMessage(err)}. Trying again in ${delay / 1000} s.`,
          });
          timers.current.set(
            id,
            setTimeout(() => {
              timers.current.delete(id);
              // Only if this is still the attempt that failed (the module may have a new URL or be gone by now).
              if (attempts.current.get(id) === want.entryUrl && loaded.current.get(id)?.entryUrl !== want.entryUrl) {
                attempts.current.delete(id);
                setRetryTick((tick) => tick + 1);
              }
            }, delay),
          );
        });
    }
  }, [modules, importer, retryTick]);

  // A module that declares a dsl-lib is loading from the first render, not from the moment the effect above says so: without this the page of a
  // module is drawn once with no status at all (so, with no components), then replaced by "Loading..." and drawn again when the lib is ready.
  return useMemo(() => {
    const merged: ModuleLibStatuses = { ...statuses };
    for (const m of modules) {
      if (m.dslLib !== undefined && merged[m.id] === undefined) {
        merged[m.id] = { state: 'loading' };
      }
    }
    return merged;
  }, [statuses, modules]);
}

const ModuleLibsContext = createContext<ModuleLibStatuses>({});

export const ModuleLibsProvider = ModuleLibsContext.Provider;

export const useModuleLibStatuses = (): ModuleLibStatuses => useContext(ModuleLibsContext);

// Renders `children` only once the module's components are registered; modules without a
// dsl-lib have no status and render immediately. `quiet` (for widgets in the navbar or overlay, where a
// paragraph would break the layout) renders nothing while loading or failed: a failure is still shown by
// the shell's "Components that failed to load" banner.
// The ids of the modules whose components a view writes (`$type: <id>:<Name>`), found in its YAML text.
export function modulesUsedBy(rawYaml: string): string[] {
  const ids = new Set<string>();
  for (const match of rawYaml.matchAll(/\$type["']?\s*:\s*["']?([A-Za-z0-9][A-Za-z0-9_-]*):/g)) {
    ids.add(match[1] as string);
  }
  return [...ids];
}

export function ModuleLibGate({
  moduleId,
  quiet = false,
  uses = [],
  children,
}: {
  moduleId: string;
  quiet?: boolean;
  // The other modules whose components the children use (see modulesUsedBy): their libs becoming ready show the children again.
  uses?: readonly string[];
  children: React.ReactNode;
}): React.ReactElement {
  const statuses = useContext(ModuleLibsContext);
  const status = statuses[moduleId];
  const shown = useRef(false);
  // The libs that were not ready when the children were first shown: their components were unknown then, so their becoming ready shows the children again.
  const waitedFor = useRef<Set<string>>(new Set());
  // The page of this module may use the components of the others (`<module>:<Name>`): the first time, wait for the libs still loading, or the
  // page would say "Unknown component type" for a component that is a moment away. A lib that failed does not hold it back (its error is shown
  // by the banner, and it is imported again).
  const others = Object.entries(statuses).filter(([id, other]) => id !== moduleId && other.state === 'loading');
  if (!shown.current && others.length > 0 && status?.state !== 'error') {
    return quiet ? <></> : <p className="p-4 text-muted">Loading the components of {others.map(([id]) => `"${id}"`).join(', ')}...</p>;
  }
  if (!shown.current) {
    for (const [id, other] of Object.entries(statuses)) {
      if (id !== moduleId && other.state !== 'ready') {
        waitedFor.current.add(id);
      }
    }
  }
  // The lib of the module itself, the ones its children use and the ones that were not ready at first show: each becoming ready (a retry that
  // worked, a new version) shows the children again from scratch, their unknown components are looked up again. The lib of any other module does
  // not: it would remount every page (and fire its source loads again) each time a module that has nothing to do with it finishes loading.
  const registryGeneration = Math.max(
    0,
    ...[moduleId, ...uses, ...waitedFor.current].map((id) => {
      const lib = statuses[id];
      return lib?.state === 'ready' ? lib.generation : 0;
    }),
  );
  if (status === undefined) {
    shown.current = true;
    return <React.Fragment key={registryGeneration}>{children}</React.Fragment>;
  }
  if (status.state === 'loading') {
    return quiet ? <></> : <p className="p-4 text-muted">Loading the components of "{moduleId}"...</p>;
  }
  if (status.state === 'error') {
    return quiet ? (
      <></>
    ) : (
      <p role="alert" className="p-4 text-danger">
        {status.message}
      </p>
    );
  }
  shown.current = true;
  return <React.Fragment key={registryGeneration}>{children}</React.Fragment>;
}
