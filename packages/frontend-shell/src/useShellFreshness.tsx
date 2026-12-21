import React, { useEffect, useState } from 'react';
import { ButtonAction } from '@wadeck-app/dsl-ui';
import { CHECK_EVERY_MS, createFreshness } from './shellFreshness.js';

// Mounted once in App: notices that app-core was updated under an open tab (shellFreshness.ts) and shows the notice while the tab is visible.
export function ShellFreshness(): React.ReactElement | null {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    // The dev server has no build id: nothing to compare.
    if (__SHELL_BUILD_ID__ === '') {
      return undefined;
    }
    const freshness = createFreshness({
      buildId: __SHELL_BUILD_ID__,
      fetchImpl: (...args) => fetch(...args),
      reload: () => window.location.reload(),
      isHidden: () => document.visibilityState === 'hidden',
      now: () => Date.now(),
      storage: window.sessionStorage,
      showNotice: () => setStale(true),
    });
    const onVisibility = (): void => freshness.visibilityChanged();
    document.addEventListener('visibilitychange', onVisibility);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void freshness.check();
      }
    }, CHECK_EVERY_MS);
    void freshness.check();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(timer);
    };
  }, []);
  if (!stale) {
    return null;
  }
  return (
    <div role="status" className="fixed bottom-[calc(1rem+var(--floating-bottom-offset,0px))] left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded border border-warning bg-surface px-4 py-2 text-warning shadow-lg">
      <span>app-core was updated: reload to use the new version.</span>
      <ButtonAction label="Reload" variant="primary" onClick={() => window.location.reload()} />
    </div>
  );
}
