import { describe, expect, it } from 'vitest';
import { checkerProblem } from '../src/checker/checkerGate.js';

const MIN = '2026.12.11-331';
const CLI = '2026.12.20-400-d9211728';
const TODAY = new Date('2026-12-20T10:00:00Z');
const manifest = (ratcheted: unknown, id = 'task') => ({ id, checked: { cli: CLI, layerFindings: 0, ratcheted } });

describe('checkerProblem with a ratcheted record', () => {
  it('accepts a count at or under the baseline', () => {
    expect(checkerProblem(manifest({ 'fork-native-controls': 162 }), MIN, { today: TODAY })).toBeUndefined();
    expect(checkerProblem(manifest({ 'fork-native-controls': 0 }), MIN, { today: TODAY })).toBeUndefined();
  });
  it('refuses a count over the baseline', () => {
    const problem = checkerProblem(manifest({ 'fork-native-controls': 163 }), MIN, { today: TODAY });
    expect(problem).toContain('163');
    expect(problem).toContain('162');
  });
  it('refuses after the date', () => {
    expect(checkerProblem(manifest({ 'fork-native-controls': 1 }), MIN, { today: new Date('2027-01-20T00:00:00Z') })).toContain('2027-01-19');
  });
  it('refuses a module with no baseline', () => {
    expect(checkerProblem(manifest({ 'fork-native-controls': 1 }, 'other'), MIN, { today: TODAY })).toContain('"other"');
  });
  it('refuses more than the build already loaded, accepts equal or less', () => {
    const previous = { 'fork-native-controls': 120 };
    expect(checkerProblem(manifest({ 'fork-native-controls': 121 }), MIN, { today: TODAY, previousRatcheted: previous })).toContain('120');
    expect(checkerProblem(manifest({ 'fork-native-controls': 120 }), MIN, { today: TODAY, previousRatcheted: previous })).toBeUndefined();
    expect(checkerProblem(manifest({ 'fork-native-controls': 5 }), MIN, { today: TODAY, previousRatcheted: previous })).toBeUndefined();
  });
  it('refuses another rule, a bad count and a bad shape, with a message naming the record', () => {
    expect(checkerProblem(manifest({ 'fork-contract': 1 }), MIN, { today: TODAY })).toContain('fork-contract');
    expect(checkerProblem(manifest({ 'fork-native-controls': -1 }), MIN, { today: TODAY })).toContain('ratcheted');
    expect(checkerProblem(manifest({ 'fork-native-controls': 1.5 }), MIN, { today: TODAY })).toContain('ratcheted');
    expect(checkerProblem(manifest('x'), MIN, { today: TODAY })).toContain('ratcheted');
  });
  it('still refuses layerFindings != 0 and works without options', () => {
    expect(checkerProblem({ id: 'task', checked: { cli: CLI, layerFindings: 2, ratcheted: { 'fork-native-controls': 1 } } }, MIN, { today: TODAY })).toContain('2 finding');
    expect(checkerProblem({ id: 'task', checked: { cli: CLI, layerFindings: 0 } }, MIN)).toBeUndefined();
  });
});
