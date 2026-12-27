import React, { useEffect, useRef, useState } from 'react';
import { usePublishedHeight } from '../layout/trail/usePublishedHeight.js';
import { ButtonAction } from '@wadeck-app/dsl-ui';
import { AlertNotice } from './AlertNotice.js';
import { closeAlert, useAlerts } from './alertBus.js';
import { ALERT_CORNER, ALERT_MAX_VISIBLE, stackAlerts } from './alertOrder.js';

// The stack's height, on <html>: the page leaves that room at its bottom (index.css), so its last row can always be scrolled above the stack.
// The bottom corners keep their 1rem margin as padding, so the published height includes it.
export const ALERT_STACK_HEIGHT_VARIABLE = '--alert-stack-height';

// Classes of each corner (whole names, for Tailwind). Only ALERT_CORNER is used; the others make a move a one-line change.
const CORNER_CLASS: Record<typeof ALERT_CORNER | 'bottom-left' | 'top-right' | 'top-left', string> = {
  'bottom-right': 'bottom-0 right-4 pb-4 items-end',
  'bottom-left': 'bottom-0 left-4 pb-4 items-start',
  'top-right': 'top-4 right-4 items-end',
  'top-left': 'top-4 left-4 items-start',
};

// Mounted once in App: the floating alerts the modules push with `@wadeck-app/app-core-sdk/alerts`. The shell owns the corner, the cap,
// the order and the close button; a notice closes by itself only when its alert has `autoDismissMs`.
export function AlertStack(): React.ReactElement | null {
  const alerts = useAlerts();
  const stackRef = usePublishedHeight<HTMLDivElement>(ALERT_STACK_HEIGHT_VARIABLE);
  const [expanded, setExpanded] = useState(false);
  const timers = useRef(new Map<string, { ms: number; handle: number }>());

  // One timer per alert that asks for one, restarted only when its delay changes (a progress update does not extend its life).
  useEffect(() => {
    const wanted = new Map(alerts.flatMap((alert) => (alert.autoDismissMs === undefined ? [] : [[alert.id, alert.autoDismissMs] as const])));
    for (const [id, timer] of [...timers.current]) {
      if (wanted.get(id) !== timer.ms) {
        window.clearTimeout(timer.handle);
        timers.current.delete(id);
      }
    }
    for (const [id, ms] of wanted) {
      if (!timers.current.has(id)) {
        timers.current.set(id, {
          ms,
          handle: window.setTimeout(() => {
            timers.current.delete(id);
            closeAlert(id, false);
          }, ms),
        });
      }
    }
  }, [alerts]);
  useEffect(
    () => () => {
      for (const timer of timers.current.values()) {
        window.clearTimeout(timer.handle);
      }
      timers.current.clear();
    },
    [],
  );

  // Nothing left to fold: the next overflow starts folded again.
  const canFold = alerts.length > ALERT_MAX_VISIBLE;
  useEffect(() => {
    if (!canFold) {
      setExpanded(false);
    }
  }, [canFold]);

  const { shown, hidden } = stackAlerts(alerts, expanded);
  const folded = hidden > 0;
  if (alerts.length === 0) {
    return null;
  }
  return (
    <div ref={stackRef} data-testid="alert-stack" className={`fixed z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 ${CORNER_CLASS[ALERT_CORNER]}`}>
      {folded || (expanded && canFold) || alerts.length >= 2 ? (
        <div data-testid="alert-controls" className="flex flex-wrap justify-end gap-2">
          {folded ? <ButtonAction label={`+${hidden} more`} variant="neutral" size="xs" onClick={() => setExpanded(true)} /> : null}
          {expanded && canFold ? <ButtonAction label="Show fewer" variant="neutral" size="xs" onClick={() => setExpanded(false)} /> : null}
          {/* Every notice, folded ones included, closes through closeAlert like its own close button. */}
          {alerts.length >= 2 ? <ButtonAction label="Dismiss all" variant="neutral" size="xs" onClick={() => alerts.forEach((alert) => closeAlert(alert.id))} /> : null}
        </div>
      ) : null}
      {shown.map((alert) => (
        <div key={alert.id} className="w-full">
          <AlertNotice alert={alert} onClose={() => closeAlert(alert.id)} />
        </div>
      ))}
    </div>
  );
}
