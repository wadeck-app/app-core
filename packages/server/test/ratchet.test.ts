import { describe, expect, it } from 'vitest';
import { RATCHETS, ratchetBaseline, ratchetOf, ratchetVerdict } from '../src/checker/ratchet.js';

const BEFORE = new Date('2026-12-20T10:00:00Z');
const LAST_DAY = new Date('2027-01-19T23:00:00Z');
const AFTER = new Date('2027-01-20T00:30:00Z');

describe('ratchet table', () => {
  it('has the two rules, their date and the task baselines', () => {
    expect(RATCHETS.map((r) => r.rule)).toEqual(['fork-native-controls', 'component-has-story']);
    expect(ratchetOf('fork-native-controls')?.until).toBe('2027-01-19');
    expect(ratchetOf('fork-native-controls')?.baselines.task).toBe(162);
    expect(ratchetOf('component-has-story')?.until).toBe('2027-01-19');
    expect(ratchetOf('component-has-story')?.baselines.task).toBe(46);
  });
});

describe('ratchetBaseline', () => {
  it('is the baseline of the module until the date included', () => {
    expect(ratchetBaseline('task', BEFORE, 'fork-native-controls')).toBe(162);
    expect(ratchetBaseline('task', LAST_DAY, 'fork-native-controls')).toBe(162);
  });
  it('is 0 after the date and for a module with no baseline', () => {
    expect(ratchetBaseline('task', AFTER, 'fork-native-controls')).toBe(0);
    expect(ratchetBaseline('other', BEFORE, 'fork-native-controls')).toBe(0);
  });
});

describe('ratchetVerdict', () => {
  it('accepts a count at or under the baseline and the previous build', () => {
    expect(ratchetVerdict({ rule: 'fork-native-controls', moduleId: 'task', count: 162, today: BEFORE })).toEqual({ ok: true });
    expect(ratchetVerdict({ rule: 'fork-native-controls', moduleId: 'task', count: 100, previousCount: 120, today: BEFORE })).toEqual({ ok: true });
    expect(ratchetVerdict({ rule: 'fork-native-controls', moduleId: 'task', count: 120, previousCount: 120, today: BEFORE })).toEqual({ ok: true });
  });
  it('refuses over the baseline, naming module, rule, count, baseline, date and the fix', () => {
    const verdict = ratchetVerdict({ rule: 'fork-native-controls', moduleId: 'task', count: 163, today: BEFORE });
    expect(verdict.ok).toBe(false);
    const message = verdict.ok ? '' : verdict.message;
    for (const part of ['task', 'fork-native-controls', '163', '162', '2027-01-19', 'native control']) {
      expect(message).toContain(part);
    }
  });
  it('refuses more than the previous build, naming its count', () => {
    const verdict = ratchetVerdict({ rule: 'fork-native-controls', moduleId: 'task', count: 130, previousCount: 120, today: BEFORE });
    expect(verdict.ok).toBe(false);
    const message = verdict.ok ? '' : verdict.message;
    expect(message).toContain('130');
    expect(message).toContain('120');
    expect(message).toContain('previous');
  });
  it('refuses any count after the date and for an unknown module', () => {
    expect(ratchetVerdict({ rule: 'fork-native-controls', moduleId: 'task', count: 1, today: AFTER }).ok).toBe(false);
    expect(ratchetVerdict({ rule: 'fork-native-controls', moduleId: 'other', count: 1, today: BEFORE }).ok).toBe(false);
    expect(ratchetVerdict({ rule: 'fork-native-controls', moduleId: 'task', count: 0, today: AFTER })).toEqual({ ok: true });
  });
});

describe('second rule: component-has-story', () => {
  it('lets task keep 46, refuses 47, and refuses a rule without ratchet', () => {
    expect(ratchetBaseline('task', BEFORE, 'component-has-story')).toBe(46);
    expect(ratchetBaseline('other', BEFORE, 'component-has-story')).toBe(0);
    expect(ratchetVerdict({ rule: 'component-has-story', moduleId: 'task', count: 46, today: BEFORE })).toEqual({ ok: true });
    const over = ratchetVerdict({ rule: 'component-has-story', moduleId: 'task', count: 47, today: BEFORE });
    expect(over.ok).toBe(false);
    expect(over.ok === false && over.message).toContain('stories');
    const unknown = ratchetVerdict({ rule: 'fork-budget', moduleId: 'task', count: 1, today: BEFORE });
    expect(unknown.ok === false && unknown.message).toContain('fork-budget');
  });
});
