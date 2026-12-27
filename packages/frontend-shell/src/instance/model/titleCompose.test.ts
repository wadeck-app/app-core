import { describe, expect, it } from 'vitest';
import { composeTitle } from './titleCompose.js';

describe('composeTitle', () => {
  it('is the prefix, one space, the title', () => {
    expect(composeTitle('[dev]', 'app-core')).toBe('[dev] app-core');
    // \u00b7 is a middle dot: a prefix may end with a typographic separator.
    expect(composeTitle('dev \u00b7', 'Tasks')).toBe('dev \u00b7 Tasks');
  });

  it('leaves the title alone without a prefix', () => {
    expect(composeTitle(undefined, 'Tasks')).toBe('Tasks');
    expect(composeTitle('', 'Tasks')).toBe('Tasks');
  });
});
