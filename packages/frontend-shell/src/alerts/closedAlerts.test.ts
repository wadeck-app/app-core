import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOSED_ALERTS_KEY, CLOSED_ALERTS_MAX, isAlertClosed, rememberClosedAlert, resetClosedAlertsWarning } from './closedAlerts.js';

describe('closed alerts memory', () => {
  beforeEach(() => {
    sessionStorage.clear();
    resetClosedAlertsWarning();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('remembers a closed id in sessionStorage under app-core.alerts.closed', () => {
    expect(isAlertClosed('a')).toBe(false);
    rememberClosedAlert('a');
    expect(isAlertClosed('a')).toBe(true);
    expect(isAlertClosed('b')).toBe(false);
    expect(CLOSED_ALERTS_KEY).toBe('app-core.alerts.closed');
    expect(JSON.parse(sessionStorage.getItem(CLOSED_ALERTS_KEY) ?? '')).toEqual(['a']);
  });

  it('does not store an id twice', () => {
    rememberClosedAlert('a');
    rememberClosedAlert('a');
    expect(JSON.parse(sessionStorage.getItem(CLOSED_ALERTS_KEY) ?? '')).toEqual(['a']);
  });

  it('keeps only the last 200 ids', () => {
    for (let i = 0; i < CLOSED_ALERTS_MAX + 5; i += 1) {
      rememberClosedAlert(`id-${i}`);
    }
    const stored = JSON.parse(sessionStorage.getItem(CLOSED_ALERTS_KEY) ?? '') as string[];
    expect(stored).toHaveLength(200);
    expect(isAlertClosed('id-0')).toBe(false);
    expect(isAlertClosed('id-204')).toBe(true);
  });

  it('treats a corrupted value as empty and says so once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    sessionStorage.setItem(CLOSED_ALERTS_KEY, '{nope');
    expect(isAlertClosed('a')).toBe(false);
    expect(isAlertClosed('a')).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain(CLOSED_ALERTS_KEY);
  });

  it('throws nothing when sessionStorage is unavailable, and warns once with the reason', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied by policy');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied by policy');
    });
    expect(() => rememberClosedAlert('a')).not.toThrow();
    expect(isAlertClosed('a')).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('denied by policy');
  });
});
