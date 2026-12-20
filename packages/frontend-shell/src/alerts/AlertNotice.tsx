import React from 'react';
import { X } from 'lucide-react';
import { ButtonAction, Card, IconButton, Progress } from '@wadeck-app/dsl-ui';
import type { AlertTone } from './alert.js';
import type { StackedAlert } from './alertOrder.js';

// PLACEHOLDER look of ONE notice, composed from today's dsl-ui parts (Card, Progress, IconButton, ButtonAction). dsl-ui will ship its own
// header / close / progress sub-components for a notice: replace the body of this component and nothing else (AlertStack only gives it
// the alert and what to do on close).

// Whole class names, so that Tailwind sees them. The tone is a theme token, never a fixed color.
const TONE_BORDER: Record<AlertTone, string> = {
  info: 'border-info',
  success: 'border-success',
  warning: 'border-warning',
  danger: 'border-danger',
};
const TONE_BAR: Record<AlertTone, 'default' | 'success' | 'warning' | 'danger'> = {
  info: 'default',
  success: 'success',
  warning: 'warning',
  danger: 'danger',
};

export function AlertNotice({ alert, onClose }: { alert: StackedAlert; onClose: () => void }): React.ReactElement {
  // warning and danger are alerts, the others are status messages; both stay polite live regions (nothing is announced over the user's reading).
  const urgent = alert.tone === 'warning' || alert.tone === 'danger';
  return (
    <div role={urgent ? 'alert' : 'status'} aria-live="polite" data-alert-tone={alert.tone} className={`rounded-md border-l-4 ${TONE_BORDER[alert.tone]}`}>
      <Card
        padding="sm"
        shadow
        header={
          <div className="flex items-start justify-between gap-2">
            <strong>{alert.title}</strong>
            <IconButton icon={<X size={14} />} aria-label={`Close: ${alert.title}`} variant="ghost" size="icon-xs" tooltip={false} onClick={onClose} />
          </div>
        }
      >
        <div className="flex flex-col gap-2">
          {alert.message === undefined ? null : <p>{alert.message}</p>}
          {alert.progress === undefined ? null : <Progress value={Math.round(alert.progress * 100)} max={100} variant={TONE_BAR[alert.tone]} size="sm" label={`${alert.title} progress`} showValue />}
          {alert.actions === undefined || alert.actions.length === 0 ? null : (
            <div className="flex flex-wrap gap-2">
              {alert.actions.map((action) => (
                <ButtonAction key={action.label} label={action.label} variant="secondary" size="xs" onClick={action.onClick} />
              ))}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
