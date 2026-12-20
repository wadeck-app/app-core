import React from 'react';
import { AlertCard, ButtonAction } from '@wadeck-app/dsl-ui';
import { Link, useInRouterContext } from 'react-router-dom';
import type { AlertAction } from './alert.js';
import type { StackedAlert } from './alertOrder.js';

// dsl-ui's ButtonAction has no href, so a link action is a real anchor. A path of the app goes through the router (no reload; a modified or
// middle click keeps the browser's behaviour, react-router's Link does that); an http(s) address is a plain anchor. The shell is always in a
// router; without one (a test) the path is a plain anchor too.
const LINK_CLASS = 'inline-flex items-center rounded px-2 py-1 text-xs font-medium text-primary underline-offset-2 hover:underline';
function ActionLink({ label, href }: { label: string; href: string }): React.ReactElement {
  const inRouter = useInRouterContext();
  return href.startsWith('/') && inRouter ? (
    <Link to={href} className={LINK_CLASS}>
      {label}
    </Link>
  ) : (
    <a href={href} className={LINK_CLASS}>
      {label}
    </a>
  );
}

const actionKey = (action: AlertAction, index: number): string => `${index}:${action.label}`;

// ONE notice: dsl-ui's AlertCard draws it (tone, title, close, progress), the shell adds the live-region role (AlertCard has none, by design)
// and composes the message and the actions as its children. AlertStack only gives this component the alert and what to do on close.
export function AlertNotice({ alert, onClose }: { alert: StackedAlert; onClose: () => void }): React.ReactElement {
  // warning and danger are alerts, the others are status messages; both stay polite live regions (nothing is announced over the user's reading).
  const urgent = alert.tone === 'warning' || alert.tone === 'danger';
  const hasActions = alert.actions !== undefined && alert.actions.length > 0;
  return (
    <div role={urgent ? 'alert' : 'status'} aria-live="polite" data-alert-tone={alert.tone}>
      <AlertCard tone={alert.tone} title={alert.title} onClose={onClose} closeLabel="Close" {...(alert.progress === undefined ? {} : { progress: alert.progress })}>
        <div className="flex flex-col gap-2">
          {alert.message === undefined ? null : <p>{alert.message}</p>}
          {!hasActions ? null : (
            <div className="flex flex-wrap gap-2">
              {alert.actions?.map((action, index) =>
                action.href === undefined ? (
                  <ButtonAction key={actionKey(action, index)} label={action.label} variant="secondary" size="xs" onClick={action.onClick} />
                ) : (
                  <ActionLink key={actionKey(action, index)} label={action.label} href={action.href} />
                ),
              )}
            </div>
          )}
        </div>
      </AlertCard>
    </div>
  );
}
