import { describe, expect, it } from 'vitest';
import { ALERT_TONES, parseAlert } from './alertSpec.js';

const ok = { tone: 'info', title: 'Deploying' } as const;

describe('parseAlert', () => {
  it('has the four tones', () => {
    expect([...ALERT_TONES]).toEqual(['info', 'success', 'warning', 'danger']);
  });

  it('accepts a full alert', () => {
    const onClick = (): void => undefined;
    const raw = { id: 'a', tone: 'warning', title: 'T', message: 'M', actions: [{ label: 'Retry', onClick }], progress: 0.5, autoDismissMs: 3000 };
    expect(parseAlert(raw)).toEqual({ alert: raw });
  });

  it('accepts the bounds of progress', () => {
    expect(parseAlert({ ...ok, progress: 0 })).toEqual({ alert: { ...ok, progress: 0 } });
    expect(parseAlert({ ...ok, progress: 1 })).toEqual({ alert: { ...ok, progress: 1 } });
  });

  it.each([
    [{ title: 'T' }, '"tone" is missing; it is one of info, success, warning, danger'],
    [{ tone: 'blue', title: 'T' }, '"tone" is "blue"; it is one of info, success, warning, danger'],
    [{ tone: 'info' }, '"title" is missing: give the short sentence that names the alert'],
    [{ tone: 'info', title: '  ' }, '"title" is "  ", not a non-empty text'],
    [{ ...ok, progress: 1.2 }, '"progress" is 1.2, not a number from 0 to 1 (0.4 for 40 %)'],
    [{ ...ok, progress: -0.1 }, '"progress" is -0.1'],
    [{ ...ok, progress: Number.NaN }, '"progress" is null'],
    [{ ...ok, actions: [{ onClick: () => undefined }] }, '"actions[0].label" is missing: give the text of the button'],
    [{ ...ok, actions: [{ label: 'Go' }] }, '"actions[0].onClick" is missing: give the function the button calls'],
    [{ ...ok, actions: 'x' }, '"actions" is "x", not a list of { label, onClick }'],
    [{ ...ok, autoDismissMs: 0 }, '"autoDismissMs" is 0, not a number of milliseconds above 0'],
    [{ ...ok, id: '' }, '"id" is "", not a non-empty text'],
    [{ ...ok, color: 'red' }, 'unknown key "color" (an alert has id, tone, title, message, actions, progress, autoDismissMs)'],
    ['x', 'an alert is an object like {"tone": "info", "title": "Saved"}, got "x"'],
  ])('refuses %j', (raw, problem) => {
    const read = parseAlert(raw);
    expect('problem' in read && read.problem).toContain(problem);
  });
});
