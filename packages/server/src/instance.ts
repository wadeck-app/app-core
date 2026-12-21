import * as fs from 'node:fs';
import * as path from 'node:path';

// What tells this app-core from another one (dev from prod): `<configDir>/instance.json`, read on every request.
export interface Instance {
  label: string;
  color?: string;
  titlePrefix?: string;
}

export type InstanceResult = { ok: true; instance: Instance } | { ok: false; error: string };

export const DEFAULT_INSTANCE_LABEL = 'app-core';
export const MAX_LABEL = 24;
export const MAX_PREFIX = 16;
const KEYS = ['label', 'color', 'titlePrefix'];

export const instanceFile = (configDir: string): string => path.join(configDir, 'instance.json');

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export function readInstance(configDir: string): InstanceResult {
  const file = instanceFile(configDir);
  const fail = (problem: string): InstanceResult => ({ ok: false, error: `${file}: ${problem}` });
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { ok: true, instance: { label: DEFAULT_INSTANCE_LABEL } };
    }
    return fail(`cannot be read (${messageOf(err)})`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return fail(`is not valid JSON (${messageOf(err)})`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return fail('must be a JSON object like {"label": "DEV", "color": "#d97706", "titlePrefix": "dev"}');
  }
  const obj = parsed as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!KEYS.includes(key)) {
      return fail(`unknown key "${key}" (allowed: ${KEYS.map((k) => `"${k}"`).join(', ')})`);
    }
  }
  const bounded = (key: 'label' | 'titlePrefix', max: number): { value?: string; problem?: string } => {
    const value = obj[key];
    if (value === undefined) {
      return {};
    }
    if (typeof value !== 'string' || value.trim() === '' || value.length > max) {
      return { problem: `"${key}" must be a non-empty string of at most ${max} characters (remove the key to use the default)` };
    }
    return { value };
  };
  const label = bounded('label', MAX_LABEL);
  const prefix = bounded('titlePrefix', MAX_PREFIX);
  const problem = label.problem ?? prefix.problem;
  if (problem !== undefined) {
    return fail(problem);
  }
  const color = obj['color'];
  if (color !== undefined && (typeof color !== 'string' || !/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color))) {
    return fail(`"color" must be a hex color like #d97706 or #f80, got ${JSON.stringify(color)}`);
  }
  return {
    ok: true,
    instance: {
      label: label.value ?? DEFAULT_INSTANCE_LABEL,
      ...(color === undefined ? {} : { color: color as string }),
      ...(prefix.value === undefined ? {} : { titlePrefix: prefix.value }),
    },
  };
}
