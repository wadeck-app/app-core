import { useSyncExternalStore } from 'react';

// The density of the whole app: one setting of the host (the Theme popup), never a setting of a module. It scales the text sizes, and the
// controls that follow the line heights, through the tokens dsl-ui reads with its own values as fallbacks (`--text-xs/-sm/-base`,
// `--leading-xs/-sm/-base`): the "default" level defines none, so dsl-ui keeps Tailwind's values and nothing depends on the version of either side.
// Paddings and gaps are not scaled (fixed spacing in dsl-ui).
export const DENSITY_KEY = 'app-core.theme.density';
export const DENSITY_LEVELS = ['compact', 'default', 'comfortable'] as const;
export type Density = (typeof DENSITY_LEVELS)[number];
export const DEFAULT_DENSITY: Density = 'default';

// About 0.9x and 1.12x of Tailwind's xs .75rem/1rem, sm .875rem/1.25rem, base 1rem/1.5rem, on whole pixels.
export const DENSITY_TOKENS: Record<Density, Record<string, string>> = {
  compact: {
    '--text-xs': '0.6875rem',
    '--leading-xs': '0.9375rem',
    '--text-sm': '0.8125rem',
    '--leading-sm': '1.125rem',
    '--text-base': '0.9375rem',
    '--leading-base': '1.375rem',
  },
  default: {},
  comfortable: {
    '--text-xs': '0.8125rem',
    '--leading-xs': '1.125rem',
    '--text-sm': '0.9375rem',
    '--leading-sm': '1.375rem',
    '--text-base': '1.125rem',
    '--leading-base': '1.625rem',
  },
};

const listeners = new Set<() => void>();
const warned = new Set<string>();

const isDensity = (value: string): value is Density => (DENSITY_LEVELS as readonly string[]).includes(value);

// The stored level. One that does not exist is said once and the default applies: never used silently.
export function readDensity(): Density {
  const stored = localStorage.getItem(DENSITY_KEY);
  if (stored === null) {
    return DEFAULT_DENSITY;
  }
  if (isDensity(stored)) {
    return stored;
  }
  if (!warned.has(stored)) {
    warned.add(stored);
    console.warn(`[theme] Ignoring density "${stored}" in localStorage "${DENSITY_KEY}": expected ${DENSITY_LEVELS.join(', ')}. The default (${DEFAULT_DENSITY}) is used; choose a level in the Theme popup to replace it.`);
  }
  return DEFAULT_DENSITY;
}

export function writeDensity(level: Density): void {
  if (!isDensity(level)) {
    throw new Error(`The density is one of ${DENSITY_LEVELS.join(', ')}, got "${String(level)}".`);
  }
  localStorage.setItem(DENSITY_KEY, level);
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // A change made in another tab.
  const onStorage = (e: StorageEvent): void => {
    if (e.key === DENSITY_KEY) {
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useDensity(): [Density, (level: Density) => void] {
  const level = useSyncExternalStore(subscribe, readDensity);
  return [level, writeDensity];
}
