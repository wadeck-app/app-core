import { useSyncExternalStore } from 'react';
import type { Instance } from './useInstance.js';

// What the user chose in this browser (localStorage), over the defaults of <configDir>/instance.json. Dev (5173) and prod (4850) are
// different origins, so their choices are separate. Limits are the server's (server/src/config/instance.ts).
export const SETTINGS_KEY = 'app-core.instance';
export const LIMITS = { label: 24, titlePrefix: 16 } as const;

export const SIZES = ['S', 'M', 'L', 'XL'] as const;
export type Size = (typeof SIZES)[number];
// Relative to the size of the brand text of the top bar (M is today's).
export const SIZE_EM: Record<Size, string> = { S: '0.85em', M: '1em', L: '1.25em', XL: '1.5em' };

export interface Overrides {
  label?: string;
  titlePrefix?: string;
  // `#rgb`, `#rrggbb`, `primary` (follow the current primary color) or `none` (the text color of the theme).
  color?: string;
  size?: Size;
  bold?: boolean;
}
export interface Effective {
  label: string;
  titlePrefix: string | undefined;
  color: string | undefined;
  size: Size;
  bold: boolean;
}
export type Field = keyof Overrides;

const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
export const isHex = (value: string): boolean => HEX.test(value);

// The message of a field, or undefined when it is valid. Never clamps: the form shows it and does not store the value.
export function validateField(field: Field, value: unknown): string | undefined {
  switch (field) {
    case 'label':
      if (typeof value !== 'string' || value.trim() === '') {
        return `Label: required, 1 to ${LIMITS.label} characters.`;
      }
      return value.length > LIMITS.label ? `Label: at most ${LIMITS.label} characters (${value.length} typed).` : undefined;
    case 'titlePrefix':
      if (typeof value !== 'string') {
        return 'Title prefix: must be text.';
      }
      return value.length > LIMITS.titlePrefix ? `Title prefix: at most ${LIMITS.titlePrefix} characters (${value.length} typed).` : undefined;
    case 'color':
      return typeof value === 'string' && (value === 'primary' || value === 'none' || isHex(value)) ? undefined : `Colour: must be #rgb or #rrggbb, "primary" or "none", got ${JSON.stringify(value)}.`;
    case 'size':
      return (SIZES as readonly unknown[]).includes(value) ? undefined : `Size: one of ${SIZES.join(', ')}, got ${JSON.stringify(value)}.`;
    case 'bold':
      return typeof value === 'boolean' ? undefined : 'Bold: must be on or off.';
  }
}

export function resolve(defaults: Instance, o: Overrides): Effective {
  const color = o.color ?? defaults.color;
  const prefix = o.titlePrefix ?? defaults.titlePrefix;
  return {
    label: o.label ?? defaults.label,
    titlePrefix: prefix === undefined || prefix === '' ? undefined : prefix,
    color: color === 'none' ? undefined : color,
    size: o.size ?? 'M',
    bold: o.bold ?? true,
  };
}

const FIELDS: readonly string[] = ['label', 'titlePrefix', 'color', 'size', 'bold'];
const listeners = new Set<() => void>();
const warned = new Set<string>();
const warnOnce = (message: string): void => {
  if (!warned.has(message)) {
    warned.add(message);
    console.warn(message);
  }
};

let cache: { raw: string | null; value: Overrides } = { raw: null, value: {} };

function parse(raw: string | null): Overrides {
  if (raw === null) {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    warnOnce(`[instance] localStorage "${SETTINGS_KEY}" is not valid JSON: ignored. Use "Reset to the defaults" in the instance control to replace it.`);
    return {};
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    warnOnce(`[instance] localStorage "${SETTINGS_KEY}" is not an object: ignored.`);
    return {};
  }
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (!FIELDS.includes(key)) {
      warnOnce(`[instance] localStorage "${SETTINGS_KEY}": unknown key "${key}" ignored.`);
      continue;
    }
    const problem = validateField(key as Field, value);
    if (problem === undefined) {
      out[key] = value;
    } else {
      warnOnce(`[instance] localStorage "${SETTINGS_KEY}": ${key} ignored. ${problem}`);
    }
  }
  return out as Overrides;
}

export function readOverrides(): Overrides {
  const raw = localStorage.getItem(SETTINGS_KEY);
  if (raw !== cache.raw) {
    cache = { raw, value: parse(raw) };
  }
  return cache.value;
}

const notify = (): void => {
  for (const listener of listeners) {
    listener();
  }
};

export function patchOverrides(patch: Overrides): void {
  for (const [key, value] of Object.entries(patch)) {
    const problem = validateField(key as Field, value);
    if (problem !== undefined) {
      throw new Error(problem);
    }
  }
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...readOverrides(), ...patch }));
  notify();
}

export function resetOverrides(): void {
  localStorage.removeItem(SETTINGS_KEY);
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent): void => {
    if (e.key === SETTINGS_KEY) {
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export const useOverrides = (): Overrides => useSyncExternalStore(subscribe, readOverrides);
