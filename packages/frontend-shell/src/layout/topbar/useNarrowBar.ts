import { useSyncExternalStore } from 'react';

// Below this width the icon buttons of the top bar do not fit next to the module tabs (at 390 px the last ones were out of view).
export const NARROW_BAR_QUERY = '(max-width: 639px)';

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(NARROW_BAR_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

export function useNarrowBar(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(NARROW_BAR_QUERY).matches);
}
