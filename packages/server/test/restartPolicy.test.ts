import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs next to the dev scripts, typed by its .d.mts
import { createRestartPolicy } from '../dev/restartPolicy.mjs';

const GRACE = 20_000;

describe('createRestartPolicy', () => {
  it('does nothing while the port listens', () => {
    const policy = createRestartPolicy({ graceMs: GRACE, maxAttempts: 3, backoffMs: [1000, 2000, 4000] });
    expect(policy.check({ listening: true, now: 0 })).toEqual({ action: 'none' });
  });

  it('waits for the grace period of a port that is down (tsx watch reloads on a file change)', () => {
    const policy = createRestartPolicy({ graceMs: GRACE, maxAttempts: 3, backoffMs: [1000, 2000, 4000] });
    expect(policy.check({ listening: false, now: 0 })).toEqual({ action: 'none' });
    expect(policy.check({ listening: false, now: GRACE - 1 })).toEqual({ action: 'none' });
  });

  it('asks for a restart once the port has been down for the grace period, with the attempt number', () => {
    const policy = createRestartPolicy({ graceMs: GRACE, maxAttempts: 3, backoffMs: [1000, 2000, 4000] });
    policy.check({ listening: false, now: 0 });
    expect(policy.check({ listening: false, now: GRACE })).toEqual({ action: 'restart', attempt: 1, of: 3 });
  });

  it('waits the backoff of the attempt before asking again, and the grace counts again after a restart', () => {
    const policy = createRestartPolicy({ graceMs: GRACE, maxAttempts: 3, backoffMs: [1000, 2000, 4000] });
    policy.check({ listening: false, now: 0 });
    policy.check({ listening: false, now: GRACE });
    expect(policy.check({ listening: false, now: GRACE + 1 })).toEqual({ action: 'none' });
    expect(policy.check({ listening: false, now: GRACE + GRACE + 1000 })).toEqual({ action: 'restart', attempt: 2, of: 3 });
  });

  it('gives up after the attempts, once, saying so', () => {
    const policy = createRestartPolicy({ graceMs: GRACE, maxAttempts: 2, backoffMs: [0, 0] });
    let now = 0;
    policy.check({ listening: false, now });
    now += GRACE;
    expect(policy.check({ listening: false, now })).toEqual({ action: 'restart', attempt: 1, of: 2 });
    now += GRACE;
    expect(policy.check({ listening: false, now })).toEqual({ action: 'restart', attempt: 2, of: 2 });
    now += GRACE;
    expect(policy.check({ listening: false, now })).toEqual({ action: 'give-up', of: 2 });
    now += GRACE;
    expect(policy.check({ listening: false, now })).toEqual({ action: 'none' });
  });

  it('forgets the attempts when the port listens again', () => {
    const policy = createRestartPolicy({ graceMs: GRACE, maxAttempts: 2, backoffMs: [0, 0] });
    policy.check({ listening: false, now: 0 });
    expect(policy.check({ listening: false, now: GRACE })).toEqual({ action: 'restart', attempt: 1, of: 2 });
    expect(policy.check({ listening: true, now: GRACE + 10 })).toEqual({ action: 'recovered' });
    policy.check({ listening: false, now: GRACE + 20 });
    expect(policy.check({ listening: false, now: GRACE * 2 + 20 })).toEqual({ action: 'restart', attempt: 1, of: 2 });
  });
});
