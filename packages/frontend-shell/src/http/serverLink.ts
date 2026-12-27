import { useSyncExternalStore } from 'react';

// Can the shell reach app-core right now? Shared by every request (fetchRetry.ts) and read by the notice (ServerLinkNotice.tsx).
// `reconnecting`: a request failed the way a restart does and is being tried again. `down`: the retry budget of a request ran out.
export type ServerLinkState = 'ok' | 'reconnecting' | 'down';

let state: ServerLinkState = 'ok';
const listeners = new Set<() => void>();

function set(next: ServerLinkState): void {
  if (state !== next) {
    state = next;
    listeners.forEach((listener) => listener());
  }
}

export const getServerLink = (): ServerLinkState => state;

export function subscribeServerLink(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// A retry starts. A link already declared down stays down until an answer comes.
export function markReconnecting(): void {
  if (state === 'ok') {
    set('reconnecting');
  }
}

// The server answered (any status below 502, 503 and 504 counts: it is there).
export function markReachable(): void {
  set('ok');
}

// A request used its whole budget.
export function markDown(): void {
  set('down');
}

export function useServerLink(): ServerLinkState {
  return useSyncExternalStore(subscribeServerLink, getServerLink, getServerLink);
}

// For tests.
export function resetServerLink(): void {
  set('ok');
}
