// For a module (a page component, a brain): show a floating alert in the shell, in the one corner and stack the shell owns (max visible,
// "+N more", order, close button, announcement). Browser code; React is the shell's (a module's bundle leaves it external).
//
//   const copy = pushAlert({ tone: 'info', title: 'Copying files', progress: 0 });
//   copy.update({ progress: 0.4 });
//   copy.update({ tone: 'success', title: 'Copied', progress: undefined, autoDismissMs: 4000 });
//
//   useAlert(failed ? { id: 'sync', tone: 'danger', title: 'Sync failed', actions: [{ label: 'Retry', onClick: retry }] } : null);
//
// A wrong value (unknown tone, empty title, progress outside 0..1, an action without label or without exactly one of onClick and href, an href that is not a "/" path or http(s)) throws here, where it is given.
// An alert the user closed stays closed: `update` on it does nothing (push it again to show it again).
import { useEffect, useRef } from 'react';
import { ALERT_EVENT, ALERT_STORE, parseAlert, type AlertSpec } from './alertSpec.js';

export type { AlertAction, AlertSpec, AlertTone } from './alertSpec.js';

export interface AlertHandle {
  id: string;
  // Changes some fields of the alert (a field set to undefined is removed). Does nothing once the alert is closed.
  update(patch: Partial<Omit<AlertSpec, 'id'>>): void;
  dismiss(): void;
}

const SEQ = '__appCoreAlertSeq';

function storeOf(): Map<string, AlertSpec> {
  const existing: unknown = Reflect.get(globalThis, ALERT_STORE);
  const store: Map<string, AlertSpec> = existing instanceof Map ? existing : new Map();
  Reflect.set(globalThis, ALERT_STORE, store);
  return store;
}

// Counter on globalThis: every module's bundle has its own copy of this file, the ids must not collide.
function nextId(): string {
  const seq = Number(Reflect.get(globalThis, SEQ) ?? 0) + 1;
  Reflect.set(globalThis, SEQ, seq);
  return `alert-${seq}`;
}

function publish(id: string, alert: AlertSpec | null): void {
  window.dispatchEvent(new CustomEvent(ALERT_EVENT, { detail: { id, alert } }));
}

function check(where: string, raw: unknown): void {
  const read = parseAlert(raw);
  if ('problem' in read) {
    throw new Error(`${where}: ${read.problem}.`);
  }
}

// Shows the alert, or updates the one with the same id in place.
export function pushAlert(spec: AlertSpec): AlertHandle {
  check('pushAlert', spec);
  const id = spec.id ?? nextId();
  const alert: AlertSpec = { ...spec, id };
  storeOf().set(id, alert);
  publish(id, alert);
  return {
    id,
    update(patch) {
      const current = storeOf().get(id);
      if (current === undefined) {
        return;
      }
      const merged: AlertSpec = { ...current, ...patch, id };
      for (const key of Object.keys(merged) as Array<keyof AlertSpec>) {
        if (merged[key] === undefined) {
          delete merged[key];
        }
      }
      check(`pushAlert("${id}")`, merged);
      storeOf().set(id, merged);
      publish(id, merged);
    },
    dismiss: () => dismissAlert(id),
  };
}

export function dismissAlert(id: string): void {
  if (id.trim() === '') {
    throw new Error('dismissAlert needs the id of the alert: the `id` given to pushAlert, or the one it returned.');
  }
  if (storeOf().delete(id)) {
    publish(id, null);
  }
}

// The alert is shown while the component is mounted and `spec` is not null; its content follows `spec`. The buttons call the latest
// `onClick`, so a closure that changes at each render is fine. Give an `id` if the alert must be the same one across components.
export function useAlert(spec: AlertSpec | null): void {
  const latest = useRef(spec);
  latest.current = spec;
  const ownId = useRef<string | undefined>(undefined);
  const shown = useRef<string | undefined>(undefined);
  // Content without the functions: the effect runs when the alert changes, not at each render.
  const key = JSON.stringify(spec);
  useEffect(() => {
    const current = latest.current;
    if (current === null) {
      if (shown.current !== undefined) {
        dismissAlert(shown.current);
        shown.current = undefined;
      }
      return;
    }
    ownId.current ??= current.id ?? nextId();
    const id = current.id ?? ownId.current;
    // The user closed it: it stays closed until `spec` goes null and comes back.
    if (shown.current === id && !storeOf().has(id)) {
      return;
    }
    const actions = current.actions?.map((action, index) =>
      action.href === undefined ? { label: action.label, onClick: () => latest.current?.actions?.[index]?.onClick?.() } : action,
    );
    pushAlert({ ...current, id, ...(actions === undefined ? {} : { actions }) });
    shown.current = id;
    // `key` stands for the content of `spec`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(
    () => () => {
      if (shown.current !== undefined) {
        dismissAlert(shown.current);
        shown.current = undefined;
      }
    },
    [],
  );
}
