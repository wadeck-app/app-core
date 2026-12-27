import React from 'react';
import { HeaderActionsProvider } from '@wadeck-app/dsl-ui';
import { AppLayoutBody } from './AppLayoutBody.js';
import type { LayoutProps } from './types.js';

// The app layout: adapts app-core's module model and the router to the generic AppShell. Top bar = brand + one tab per
// module (colored 2-letter logo and name, in the order the user chose); left = the pages of the active module in an
// always-visible menu, or the quick-launch list of modules on the dashboard; above the page, the trail of nested pages.
// The accent color (dsl-ui's --color-primary*) follows the module being viewed; the dashboard keeps the default.
// The provider of the header actions wraps the shell once: a page puts its status chip into HeaderActions, the sticky row of the trail shows it.
export function AppLayout(props: LayoutProps): React.ReactElement {
  return (
    <HeaderActionsProvider>
      <AppLayoutBody {...props} />
    </HeaderActionsProvider>
  );
}
