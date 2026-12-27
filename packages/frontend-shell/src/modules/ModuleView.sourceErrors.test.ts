import { describe, expect, it } from 'vitest';
import { pageReadsSourceError } from './ModuleView.js';

describe('pageReadsSourceError: a page that shows the error of a source itself gets no second toast for it', () => {
  const yaml = `$sources:\n  sessions: GET /api/modules/m/sessions\n  other: GET /api/modules/m/other\n$type: Notice\n$if: "$ctx.$sourceErrors.sessions"\nmessage: "$ctx.$sourceErrors.sessions.message"\n`;

  it('is true for the source whose error the page reads', () => {
    expect(pageReadsSourceError(yaml, 'sessions')).toBe(true);
  });

  it('is false for a source whose error the page does not read (its failure is still notified)', () => {
    expect(pageReadsSourceError(yaml, 'other')).toBe(false);
  });

  it('does not take a longer name for the source', () => {
    expect(pageReadsSourceError(yaml, 'session')).toBe(false);
  });

  it('is false when the failure is tied to no source, and when the page reads no error at all', () => {
    expect(pageReadsSourceError(yaml, undefined)).toBe(false);
    expect(pageReadsSourceError('$type: Badge\nlabel: x\n', 'sessions')).toBe(false);
  });

  it('is true for every source when the page hands the whole $ctx.$sourceErrors to a component', () => {
    const whole = '$type: machine:CandidaciesTable\nsourceErrors: $ctx.$sourceErrors\n';
    expect(pageReadsSourceError(whole, 'candidacies')).toBe(true);
    expect(pageReadsSourceError(whole, undefined)).toBe(true);
  });
});
