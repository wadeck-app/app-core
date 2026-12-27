import React from 'react';

// A separated, small and muted block under a form, so the reset is findable but never competes with the main action.
export function HintBlock({ children }: { children: React.ReactNode }): React.ReactElement {
  return <div className="mt-4 min-w-0 space-y-1.5 border-t border-border pt-3 text-xs leading-relaxed text-muted">{children}</div>;
}
