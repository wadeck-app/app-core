import { describe, expect, it } from 'vitest';
import { composeTitle } from './titleCompose.js';

describe('composeTitle', () => {
  it('is the prefix, one space, the title', () => {
    expect(composeTitle('[dev]', 'app-core')).toBe('[dev] app-core');
    expect(composeTitle('dev ·', 'Tasks')).toBe('dev · Tasks');
  });

  it('leaves the title alone without a prefix', () => {
    expect(composeTitle(undefined, 'Tasks')).toBe('Tasks');
    expect(composeTitle('', 'Tasks')).toBe('Tasks');
  });
});
