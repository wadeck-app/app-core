export type RestartDecision =
  | { action: 'none' }
  | { action: 'restart'; attempt: number; of: number }
  | { action: 'give-up'; of: number }
  | { action: 'recovered' };

export function createRestartPolicy(options: { graceMs: number; maxAttempts: number; backoffMs: readonly number[] }): {
  check(probe: { listening: boolean; now: number }): RestartDecision;
};
