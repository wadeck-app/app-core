import React, { createContext, useContext, useEffect, useState } from 'react';
import { getErrorMessage } from '../errors.js';
import { fetchWithRetry } from '../fetchRetry.js';
import { resolve, useOverrides, type Effective } from './instanceSettings.js';

export interface Instance {
  label: string;
  color?: string;
  titlePrefix?: string;
}

// `loading` and a refused file both draw today's look (label "app-core", nothing else); a refused file is also said by <InstanceNotice>.
export type InstanceState = { state: 'loading' } | { state: 'ready'; instance: Instance } | { state: 'error'; message: string };

export const DEFAULT_INSTANCE: Instance = { label: 'app-core' };

async function fetchInstance(): Promise<InstanceState> {
  const res = await fetchWithRetry('/api/instance', {});
  if (res.status === 422) {
    const body = (await res.json().catch(() => undefined)) as { message?: unknown } | undefined;
    return { state: 'error', message: typeof body?.message === 'string' ? body.message : 'GET /api/instance answered 422 without a message' };
  }
  if (!res.ok) {
    throw new Error(`GET /api/instance answered ${res.status}${res.status === 404 ? ' (this server is older than the shell: restart it)' : ''}`);
  }
  const body = (await res.json()) as Partial<Instance> | null;
  if (typeof body !== 'object' || body === null || typeof body.label !== 'string') {
    throw new Error('GET /api/instance has no "label"; the server does not match this shell');
  }
  return { state: 'ready', instance: { label: body.label, ...(typeof body.color === 'string' ? { color: body.color } : {}), ...(typeof body.titlePrefix === 'string' ? { titlePrefix: body.titlePrefix } : {}) } };
}

const InstanceContext = createContext<InstanceState>({ state: 'loading' });

export const instanceOf = (s: InstanceState): Instance => (s.state === 'ready' ? s.instance : DEFAULT_INSTANCE);
// What the page shows: the user's choices of this browser over the defaults of instance.json.
export function useEffectiveInstance(): Effective {
  const defaults = instanceOf(useContext(InstanceContext));
  return resolve(defaults, useOverrides());
}
export const useInstanceState = (): InstanceState => useContext(InstanceContext);

// Read at load and again when the tab gets the focus back (the file is edited on disk, the server reads it on every request).
export function InstanceProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [value, setValue] = useState<InstanceState>({ state: 'loading' });
  useEffect(() => {
    let cancelled = false;
    const load = (): void => {
      fetchInstance().then(
        (next) => {
          if (!cancelled) {
            setValue(next);
          }
        },
        (err: unknown) => {
          // Unreachable server or old server: the default look, said in the console (ServerLinkNotice covers an outage).
          console.warn(`[shell] cannot read the instance settings, the default look is kept: ${getErrorMessage(err)}`);
        },
      );
    };
    load();
    window.addEventListener('focus', load);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', load);
    };
  }, []);
  return <InstanceContext.Provider value={value}>{children}</InstanceContext.Provider>;
}

// The visible error of a refused instance.json: not a blank page, not the default look in silence.
export function InstanceNotice(): React.ReactElement | null {
  const state = useInstanceState();
  if (state.state !== 'error') {
    return null;
  }
  return (
    <p role="alert" data-instance-error className="px-4 py-3 text-danger">
      The instance file is refused, the default look is used until it is fixed: {state.message}
    </p>
  );
}
