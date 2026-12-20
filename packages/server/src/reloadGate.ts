// How long a request to a module that is reloading waits for the reload to end before it is answered 503. One constant for the whole
// server; a reload (teardown, migrate, setup) is normally well under it, and the hook timeout (30 s by default) bounds the worst case.
export const RELOAD_WAIT_MS = 10_000;

export type ReloadOutcome = { status: 'none' } | { status: 'ready' } | { status: 'failed'; reason: string } | { status: 'timeout'; waitedMs: number };

interface Reload<P> {
  // What the module was before the reload (still listed by GET /api/modules until the reload ends).
  previous: P;
  waiters: Set<(outcome: ReloadOutcome) => void>;
}

// The modules being reloaded right now: a request for one of them waits here instead of meeting a half-loaded module.
export class ReloadGate<P = unknown> {
  private readonly reloads = new Map<string, Reload<P>>();

  begin(id: string, previous: P): void {
    this.reloads.set(id, { previous, waiters: new Set() });
  }

  // `failure` is the reason the new version did not start; absent when it did. No-op when `id` is not reloading.
  end(id: string, failure?: string): void {
    const reload = this.reloads.get(id);
    if (reload === undefined) {
      return;
    }
    this.reloads.delete(id);
    const outcome: ReloadOutcome = failure === undefined ? { status: 'ready' } : { status: 'failed', reason: failure };
    for (const waiter of reload.waiters) {
      waiter(outcome);
    }
  }

  isReloading(id: string): boolean {
    return this.reloads.has(id);
  }

  // The previous version of every module being reloaded.
  previousVersions(): Array<{ id: string; previous: P }> {
    return [...this.reloads].map(([id, reload]) => ({ id, previous: reload.previous }));
  }

  // 'none' at once when the module is not reloading; otherwise when the reload ends, or 'timeout' after `maxWaitMs`.
  wait(id: string, maxWaitMs: number): Promise<ReloadOutcome> {
    const reload = this.reloads.get(id);
    if (reload === undefined) {
      return Promise.resolve({ status: 'none' });
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        reload.waiters.delete(settle);
        resolve({ status: 'timeout', waitedMs: maxWaitMs });
      }, maxWaitMs);
      const settle = (outcome: ReloadOutcome): void => {
        clearTimeout(timer);
        resolve(outcome);
      };
      reload.waiters.add(settle);
    });
  }
}

// The 503 body for a request that cannot be served after waiting; undefined when it can proceed (none, ready).
export function reloadRefusal(id: string, outcome: ReloadOutcome): { error: string; module: string; reason: string } | undefined {
  if (outcome.status === 'failed') {
    return {
      error: `Module "${id}" was being reloaded and the new version did not start: ${outcome.reason.replace(/\.?\s*$/, '')}. Fix the module and register it again.`,
      module: id,
      reason: outcome.reason,
    };
  }
  if (outcome.status === 'timeout') {
    const reason = `still reloading after ${outcome.waitedMs} ms`;
    return { error: `Module "${id}" is being reloaded and was not ready in time (${reason}). Retry shortly.`, module: id, reason };
  }
  return undefined;
}
