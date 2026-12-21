import { describe, expect, it } from 'vitest';
import { composeTitle, TITLE_VARIANTS } from './titleCompose.js';

describe('composeTitle', () => {
  const cases: Array<[(typeof TITLE_VARIANTS)[number], string]> = [
    ['bracket', '[dev] app-core'],
    ['paren', '(dev) app-core'],
    ['dot', 'dev · app-core'],
    ['emoji', '🛠️ dev app-core'],
    ['suffix', 'app-core [dev]'],
  ];
  for (const [variant, expected] of cases) {
    it(`${variant}: ${expected}`, () => {
      expect(composeTitle(variant, 'dev', 'app-core')).toBe(expected);
    });
  }

  it('leaves the title alone without a prefix, whatever the variant', () => {
    for (const variant of TITLE_VARIANTS) {
      expect(composeTitle(variant, undefined, 'Tasks')).toBe('Tasks');
    }
  });
});
