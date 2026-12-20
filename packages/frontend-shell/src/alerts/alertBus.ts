import { useEffect, useState } from 'react';
import { ALERT_EVENT, ALERT_STORE, parseAlert } from './alert.js';
import { isAlertClosed, rememberClosedAlert } from './closedAlerts.js';
import type { StackedAlert } from './alertOrder.js';

// A module pushes an alert with the SDK's pushAlert (`@wadeck-app/app-core-sdk/alerts`): it writes the alert in a map on globalThis and
// fires a window event. A module's bundle and the shell share no app-core code, only the window, so the window is the bus.

const storeOf = (): Map<string, unknown> | undefined => {
  const store: unknown = Reflect.get(globalThis, ALERT_STORE);
  return store instanceof Map ? (store as Map<string, unknown>) : undefined;
};

// One warning per alert and problem: a component that pushes a wrong value on every render must not flood the console.
const warned = new Set<string>();
function accept(id: string, raw: unknown): StackedAlert | undefined {
  // The user closed this id in this tab: a push of it does not reopen it (a new event needs a new id).
  if (isAlertClosed(id)) {
    return undefined;
  }
  const read = parseAlert(raw);
  if ('problem' in read) {
    const key = `${id}|${read.problem}`;
    if (!warned.has(key)) {
      warned.add(key);
      console.warn(`[app-core] the alert "${id}" is refused: ${read.problem}. Fix the module that calls pushAlert or useAlert.`);
    }
    return undefined;
  }
  return { ...read.alert, id };
}

// The user closes an alert: it leaves the store and the stack, and the module's `update` on it does nothing from then on. Its id is remembered for
// this tab unless `remember` is false (an alert that ended by itself, `autoDismissMs`, may come back).
export function closeAlert(id: string, remember = true): void {
  if (remember) {
    rememberClosedAlert(id);
  }
  if (storeOf()?.delete(id) === true) {
    window.dispatchEvent(new CustomEvent(ALERT_EVENT, { detail: { id, alert: null } }));
  }
}

// The alerts in the order they first appeared (an update keeps the place). Whatever was pushed before the shell listened is read from the store.
export function useAlerts(): StackedAlert[] {
  const [alerts, setAlerts] = useState<StackedAlert[]>(() => {
    const initial: StackedAlert[] = [];
    for (const [id, raw] of storeOf() ?? []) {
      const alert = accept(id, raw);
      if (alert !== undefined) {
        initial.push(alert);
      }
    }
    return initial;
  });
  useEffect(() => {
    const onAlert = (event: Event): void => {
      const detail = (event as CustomEvent<{ id?: unknown; alert?: unknown }>).detail;
      if (typeof detail?.id !== 'string' || detail.id === '') {
        console.warn('[app-core] an alert event without an id was ignored. pushAlert(spec) and dismissAlert(id) from @wadeck-app/app-core-sdk/alerts send it.');
        return;
      }
      const id = detail.id;
      const alert = detail.alert === null || detail.alert === undefined ? undefined : accept(id, detail.alert);
      setAlerts((prev) => {
        const index = prev.findIndex((existing) => existing.id === id);
        if (alert === undefined) {
          return index === -1 ? prev : prev.filter((existing) => existing.id !== id);
        }
        if (index === -1) {
          return [...prev, alert];
        }
        const next = [...prev];
        next[index] = alert;
        return next;
      });
    };
    window.addEventListener(ALERT_EVENT, onAlert);
    return () => window.removeEventListener(ALERT_EVENT, onAlert);
  }, []);
  return alerts;
}
