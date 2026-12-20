import type { AlertSpec } from './alert.js';

// Where the stack sits: one place for every module (a user setting may come later; change it here only).
export const ALERT_CORNER = 'bottom-right';
// How many notices are drawn before the rest folds into a "+N more" row.
export const ALERT_MAX_VISIBLE = 4;

export type StackedAlert = AlertSpec & { id: string };

// `alerts` is in the order they first appeared (oldest first). Returns what to draw from the top of the stack down to the corner:
// the dangers first (they stay above the others), then the others with the newest nearest the corner. Past the cap the dangers are
// kept first, then the newest of the others; the rest is counted in `hidden` (all drawn when `expanded`).
export function stackAlerts(alerts: readonly StackedAlert[], expanded: boolean, max: number = ALERT_MAX_VISIBLE): { shown: StackedAlert[]; hidden: number } {
  const dangers = alerts.filter((alert) => alert.tone === 'danger');
  const others = alerts.filter((alert) => alert.tone !== 'danger');
  if (expanded || alerts.length <= max) {
    return { shown: [...dangers, ...others], hidden: 0 };
  }
  const shownDangers = dangers.slice(-max);
  const shownOthers = others.slice(others.length - Math.min(others.length, max - shownDangers.length));
  return { shown: [...shownDangers, ...shownOthers], hidden: alerts.length - shownDangers.length - shownOthers.length };
}
