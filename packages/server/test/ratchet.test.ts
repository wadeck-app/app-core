import { describe, expect, it } from 'vitest';
import { RATCHET, ratchetBaseline, ratchetVerdict } from '../src/ratchet.js';

const BEFORE = new Date('2026-12-20T10:00:00Z');
const LAST_DAY = new Date('2027-01-19T23:00:00Z');
const AFTER = new Date('2027-01-20T00:30:00Z');

describe('ratchet table', () => {
  it('has the one rule, its date and the task baseline', () => {
    expect(RATCHET.rule).toBe('fork-native-controls');
    expect(RATCHET.until).toBe('2027-01-19');
    expect(RATCHET.baselines.task).toBe(162);
  });
});

describe('ratchetBaseline', () => {
  it('is the baseline of the module until the date included', () => {
    expect(ratchetBaseline('task', BEFORE)).toBe(162);
    expect(ratchetBaseline('task', LAST_DAY)).toBe(162);
  });
  it('is 0 after the date and for a module with no baseline', () => {
    expect(ratchetBaseline('task', AFTER)).toBe(0);
    expect(ratchetBaseline('other', BEFORE)).toBe(0);
  });
});

describe('ratchetVerdict', () => {
  it('accepts a count at or under the baseline and the previous build', () => {
    expect(ratchetVerdict({ moduleId: 'task', count: 162, today: BEFORE })).toEqual({ ok: true });
    expect(ratchetVerdict({ moduleId: 'task', count: 100, previousCount: 120, today: BEFORE })).toEqual({ ok: true });
    expect(ratchetVerdict({ moduleId: 'task', count: 120, previousCount: 120, today: BEFORE })).toEqual({ ok: true });
  });
  it('refuses over the baseline, naming module, rule, count, baseline, date and the fix', () => {
    const verdict = ratchetVerdict({ moduleId: 'task', count: 163, today: BEFORE });
    expect(verdict.ok).toBe(false);
    const message = verdict.ok ? '' : verdict.message;
    for (const part of ['task', 'fork-native-controls', '163', '162', '2027-01-19', 'native control']) {
      expect(message).toContain(part);
    }
  });
  it('refuses more than the previous build, naming its count', () => {
    const verdict = ratchetVerdict({ moduleId: 'task', count: 130, previousCount: 120, today: BEFORE });
    expect(verdict.ok).toBe(false);
    const message = verdict.ok ? '' : verdict.message;
    expect(message).toContain('130');
    expect(message).toContain('120');
    expect(message).toContain('previous');
  });
  it('refuses any count after the date and for an unknown module', () => {
    expect(ratchetVerdict({ moduleId: 'task', count: 1, today: AFTER }).ok).toBe(false);
    expect(ratchetVerdict({ moduleId: 'other', count: 1, today: BEFORE }).ok).toBe(false);
    expect(ratchetVerdict({ moduleId: 'task', count: 0, today: AFTER })).toEqual({ ok: true });
  });
});
