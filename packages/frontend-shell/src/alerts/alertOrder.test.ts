import { describe, expect, it } from 'vitest';
import type { AlertTone } from './alert.js';
import { ALERT_CORNER, ALERT_MAX_VISIBLE, stackAlerts, type StackedAlert } from './alertOrder.js';

const a = (id: string, tone: AlertTone = 'info'): StackedAlert => ({ id, tone, title: id });
const ids = (list: StackedAlert[]): string[] => list.map((x) => x.id);

describe('stackAlerts', () => {
  it('has one corner and a cap of 4', () => {
    expect(ALERT_CORNER).toBe('bottom-right');
    expect(ALERT_MAX_VISIBLE).toBe(4);
  });

  it('shows everything up to the cap, oldest on top so the newest is nearest the corner', () => {
    const { shown, hidden } = stackAlerts([a('1'), a('2'), a('3')], false);
    expect(ids(shown)).toEqual(['1', '2', '3']);
    expect(hidden).toBe(0);
  });

  it('keeps the newest ones past the cap and counts the rest', () => {
    const { shown, hidden } = stackAlerts([a('1'), a('2'), a('3'), a('4'), a('5'), a('6')], false);
    expect(ids(shown)).toEqual(['3', '4', '5', '6']);
    expect(hidden).toBe(2);
  });

  it('puts danger above the others, and keeps it visible past the cap', () => {
    const { shown, hidden } = stackAlerts([a('d', 'danger'), a('1'), a('2'), a('3'), a('4'), a('5')], false);
    expect(ids(shown)).toEqual(['d', '3', '4', '5']);
    expect(hidden).toBe(2);
  });

  it('puts a warning with the others', () => {
    expect(ids(stackAlerts([a('w', 'warning'), a('i'), a('d', 'danger')], false).shown)).toEqual(['d', 'w', 'i']);
  });

  it('with more dangers than the cap, shows the newest dangers', () => {
    const { shown, hidden } = stackAlerts([a('1', 'danger'), a('2', 'danger'), a('3', 'danger'), a('4', 'danger'), a('5', 'danger'), a('i')], false);
    expect(ids(shown)).toEqual(['2', '3', '4', '5']);
    expect(hidden).toBe(2);
  });

  it('shows all of them, in the same order, when expanded', () => {
    const { shown, hidden } = stackAlerts([a('d', 'danger'), a('1'), a('2'), a('3'), a('4'), a('5')], true);
    expect(ids(shown)).toEqual(['d', '1', '2', '3', '4', '5']);
    expect(hidden).toBe(0);
  });

  it('is empty for no alert', () => {
    expect(stackAlerts([], false)).toEqual({ shown: [], hidden: 0 });
  });
});
