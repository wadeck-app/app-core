import React, { useEffect, useState } from 'react';
import { useServerLink } from './serverLink.js';

// A blip shorter than this shows nothing.
export const NOTICE_AFTER_MS = 1500;

// Mounted once in App: tells the user the shell is waiting for app-core (a restart) instead of leaving pages to fail.
export function ServerLinkNotice(): React.ReactElement | null {
  const link = useServerLink();
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (link !== 'reconnecting') {
      setLate(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setLate(true), NOTICE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [link]);
  if (link === 'ok' || (link === 'reconnecting' && !late)) {
    return null;
  }
  return (
    <div role="status" className="fixed bottom-[calc(1rem+var(--floating-bottom-offset,0px))] left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded border border-warning bg-surface px-4 py-2 text-warning shadow-lg">
      {link === 'reconnecting' ? (
        <span>Reconnecting to app-core...</span>
      ) : (
        <span>app-core is not answering at {window.location.origin}: check that it is running (its log says why); this page retries by itself.</span>
      )}
    </div>
  );
}
