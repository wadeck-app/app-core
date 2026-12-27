import React, { useCallback } from 'react';
import { NotifierProvider, type Notification } from '@wadeck-app/dsl-renderer';
import { useToast } from '@wadeck-app/dsl-ui';

// An error names the action and the HTTP status when there is one: the server message alone ("not-found") does not tell
// the user what failed.
export function describeNotification(n: Notification): string {
  if (n.kind === 'success') {
    return n.message;
  }
  // A failed source (transient) already says what failed ("Could not load the data: ..."): it is not an action.
  if (n.transient === true) {
    return `${n.message}${n.status === undefined ? '' : ` (HTTP ${n.status})`}`;
  }
  const what = n.action === undefined ? 'The action failed' : `Action "${n.action}" failed`;
  return `${what}${n.status === undefined ? '' : ` (HTTP ${n.status})`}: ${n.message}`;
}

// Presents the feedback of every module action (row/batch actions, forms, brains) as a toast. Mounted once, inside the
// ToastProvider, above every page and widget: without it each runner shows its own inline banner.
export function ShellNotifier({ children }: { children: React.ReactNode }): React.ReactElement {
  const toast = useToast();
  // A failed source (`transient`) is also shown by the page, which can read it in `$ctx.$sourceErrors`: its toast leaves by itself. A failed action
  // waits for a click, as before.
  const notify = useCallback(
    (n: Notification) => {
      if (n.kind === 'success') {
        toast.success(describeNotification(n));
        return;
      }
      toast.error(describeNotification(n), n.transient === true ? { autoDismiss: true } : undefined);
    },
    [toast],
  );
  return <NotifierProvider notify={notify}>{children}</NotifierProvider>;
}
