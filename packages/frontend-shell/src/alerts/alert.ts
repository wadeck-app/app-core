// violations-suppress: shared/no-duplicate-code intentional copy of app-core-sdk alerts/alertSpec.ts: a module bundle and the shell share no app-core code; a test keeps the two equal
// The words of the shell's floating alerts. Pure: the SDK (a module pushing an alert) uses this file, the shell keeps its own copy
// (frontend-shell/src/alerts/alert.ts, kept in step by a test) because a module's bundle and the shell share no app-core code, only the window.

export const ALERT_TONES = ['info', 'success', 'warning', 'danger'] as const;
export type AlertTone = (typeof ALERT_TONES)[number];

// A button (onClick) or a link (href), exactly one. href: a path of the app starting with a single "/" (the shell navigates without a reload)
// or an http(s) address; any other scheme is refused.
export type AlertAction = { label: string; onClick: () => void; href?: never } | { label: string; href: string; onClick?: never };

export interface AlertSpec {
  // Same id again: the alert is updated in place (same place in the stack), not shown twice. Unset: the SDK makes one.
  id?: string;
  tone: AlertTone;
  title: string;
  message?: string;
  actions?: AlertAction[];
  // 0 to 1: draws a progress bar.
  progress?: number;
  // The alert closes by itself after this many milliseconds. Unset: it stays until it is closed.
  autoDismissMs?: number;
}

// An alert is sent with a window event `{ id, alert }` (alert null: it is gone); the last state of every alert is also kept in a map
// on globalThis, for a shell that starts listening after a module pushed one.
export const ALERT_EVENT = 'app-core:alert';
export const ALERT_STORE = '__appCoreAlerts';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const KEYS = new Set(['id', 'tone', 'title', 'message', 'actions', 'progress', 'autoDismissMs']);
const ACTION_KEYS = new Set(['label', 'onClick', 'href']);
const isUsableHref = (href: string): boolean => (href.startsWith('/') ? !href.startsWith('//') : /^https?:\/\/\S/i.test(href));

// A value given by a module: the alert it means, or what is wrong with it and how to fix it. Never guesses (no default tone, no clamped progress).
export function parseAlert(raw: unknown): { alert: AlertSpec } | { problem: string } {
  if (!isRecord(raw)) {
    return { problem: `an alert is an object like {"tone": "info", "title": "Saved"}, got ${JSON.stringify(raw)}` };
  }
  const unknown = Object.keys(raw).filter((key) => !KEYS.has(key));
  if (unknown.length > 0) {
    return { problem: `unknown key ${unknown.map((k) => `"${k}"`).join(', ')} (an alert has ${[...KEYS].join(', ')})` };
  }
  const { id, tone, title, message, actions, progress, autoDismissMs } = raw;
  if (tone === undefined || !(ALERT_TONES as readonly unknown[]).includes(tone)) {
    return { problem: tone === undefined ? `"tone" is missing; it is one of ${ALERT_TONES.join(', ')}` : `"tone" is ${JSON.stringify(tone)}; it is one of ${ALERT_TONES.join(', ')}` };
  }
  if (title === undefined) {
    return { problem: '"title" is missing: give the short sentence that names the alert' };
  }
  if (typeof title !== 'string' || title.trim() === '') {
    return { problem: `"title" is ${JSON.stringify(title)}, not a non-empty text` };
  }
  if (id !== undefined && (typeof id !== 'string' || id.trim() === '')) {
    return { problem: `"id" is ${JSON.stringify(id)}, not a non-empty text` };
  }
  if (message !== undefined && typeof message !== 'string') {
    return { problem: `"message" is ${JSON.stringify(message)}, not a text` };
  }
  if (progress !== undefined && (typeof progress !== 'number' || !Number.isFinite(progress) || progress < 0 || progress > 1)) {
    return { problem: `"progress" is ${JSON.stringify(progress)}, not a number from 0 to 1 (0.4 for 40 %)` };
  }
  if (autoDismissMs !== undefined && (typeof autoDismissMs !== 'number' || !Number.isFinite(autoDismissMs) || autoDismissMs <= 0)) {
    return { problem: `"autoDismissMs" is ${JSON.stringify(autoDismissMs)}, not a number of milliseconds above 0` };
  }
  if (actions !== undefined) {
    if (!Array.isArray(actions)) {
      return { problem: `"actions" is ${JSON.stringify(actions)}, not a list of { label, onClick } or { label, href }` };
    }
    for (const [index, action] of actions.entries()) {
      if (!isRecord(action)) {
        return { problem: `"actions[${index}]" is ${JSON.stringify(action)}, not { label, onClick } or { label, href }` };
      }
      const extra = Object.keys(action).filter((key) => !ACTION_KEYS.has(key));
      if (extra.length > 0) {
        return { problem: `"actions[${index}]" has unknown key ${extra.map((k) => `"${k}"`).join(', ')} (an action has label, onClick, href)` };
      }
      if (action.label === undefined) {
        return { problem: `"actions[${index}].label" is missing: give the text of the button` };
      }
      if (typeof action.label !== 'string' || action.label.trim() === '') {
        return { problem: `"actions[${index}].label" is ${JSON.stringify(action.label)}, not a non-empty text` };
      }
      if (action.onClick !== undefined && action.href !== undefined) {
        return { problem: `"actions[${index}]" has both onClick and href: give exactly one (onClick for a button, href for a link)` };
      }
      if (action.onClick === undefined && action.href === undefined) {
        return { problem: `"actions[${index}]" needs onClick (a function) or href (a link), none given` };
      }
      if (action.onClick !== undefined && typeof action.onClick !== 'function') {
        return { problem: `"actions[${index}].onClick" is not a function: give the function the button calls` };
      }
      if (action.href !== undefined && (typeof action.href !== 'string' || !isUsableHref(action.href))) {
        return { problem: `"actions[${index}].href" is ${JSON.stringify(action.href)}; it is a path starting with a single "/" or an http(s) address` };
      }
    }
  }
  return { alert: raw as unknown as AlertSpec };
}
