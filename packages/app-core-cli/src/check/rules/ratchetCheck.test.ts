import { describe, expect, it } from 'vitest';
import { applyRatchet } from './ratchetCheck.js';
import type { ModuleViolation } from './moduleViolations.js';

const TODAY = new Date('2026-12-20T10:00:00Z');
const found = (rule: string, n: number): ModuleViolation[] =>
  Array.from({ length: n }, (_, index) => ({ rule, severity: 'error' as const, file: `src/dsl-components/f${index % 3}.tsx`, line: index + 1, message: 'm' }));
const NATIVE = 'dsl-renderer/fork-native-controls';

describe('applyRatchet', () => {
  it('turns the findings of the rule into one warning while the count is at or under the baseline', () => {
    const result = applyRatchet([...found(NATIVE, 150)], 'task', TODAY);
    expect(result.blocking).toEqual([]);
    expect(result.ratcheted).toEqual({ 'fork-native-controls': 150 });
    expect(result.warnings).toHaveLength(1);
    for (const part of ['150', '162', '2027-01-19', 'may only go down', 'new finding is refused']) {
      expect(result.warnings[0]).toContain(part);
    }
  });
  it('keeps every finding blocking over the baseline, with one line saying by how many', () => {
    const result = applyRatchet(found(NATIVE, 165), 'task', TODAY);
    expect(result.blocking).toHaveLength(165);
    expect(result.ratcheted).toBeUndefined();
    expect(result.overBaseline).toEqual(['dsl-renderer/fork-native-controls: 165 finding(s), 3 over the baseline of 162 for module "task" (until 2027-01-19)']);
  });
  it('softens nothing else', () => {
    const others = found('dsl-renderer/fork-contract', 2);
    const result = applyRatchet([...others, ...found(NATIVE, 5)], 'task', TODAY);
    expect(result.blocking).toEqual(others);
    expect(result.ratcheted).toEqual({ 'fork-native-controls': 5 });
  });
  it('is strict for a module with no baseline and after the date', () => {
    expect(applyRatchet(found(NATIVE, 1), 'other', TODAY).blocking).toHaveLength(1);
    expect(applyRatchet(found(NATIVE, 1), 'task', new Date('2027-01-20T00:00:00Z')).blocking).toHaveLength(1);
    expect(applyRatchet(found(NATIVE, 1), undefined, TODAY).blocking).toHaveLength(1);
  });
  it('writes no record when the module has none of the rule', () => {
    const result = applyRatchet(found('dsl-renderer/fork-contract', 1), 'task', TODAY);
    expect(result.ratcheted).toBeUndefined();
    expect(result.warnings).toEqual([]);
  });

  it('ratchets two rules at once, each against its own baseline', () => {
    const STORY = 'dsl-renderer/component-has-story';
    const ok = applyRatchet([...found(NATIVE, 10), ...found(STORY, 46)], 'task', TODAY);
    expect(ok.blocking).toHaveLength(0);
    expect(ok.ratcheted).toEqual({ 'fork-native-controls': 10, 'component-has-story': 46 });
    const over = applyRatchet([...found(NATIVE, 10), ...found(STORY, 47)], 'task', TODAY);
    expect(over.overBaseline).toHaveLength(1);
    expect(over.blocking.filter((v) => v.rule === STORY)).toHaveLength(47);
    expect(over.blocking.filter((v) => v.rule === NATIVE)).toHaveLength(0);
  });
});
