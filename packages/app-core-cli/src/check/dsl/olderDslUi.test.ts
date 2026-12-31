import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { explainOlderDslUi } from '../check.js';

const SHELL = '2026.12.29-813-b7101337';
const MISSING = "v.yaml $.value: tsc TS2307: Cannot find module '@wadeck-app/dsl-ui/dist/components/display/text/Text.js'";
let root: string;

const moduleWith = (version: string): string => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'older-dsl-ui-'));
  const dir = path.join(root, 'node_modules', '@wadeck-app', 'dsl-ui');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version }));
  return root;
};

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('explainOlderDslUi', () => {
  it('replaces the TS2307 findings of an older dsl-ui by one finding naming the version to install', () => {
    const found = explainOlderDslUi(moduleWith('2026.12.24-723-960b070c'), [MISSING, MISSING, 'other'], SHELL);
    expect(found).toHaveLength(2);
    expect(found[0]).toContain('npm install @wadeck-app/dsl-ui@' + SHELL);
    expect(found[1]).toBe('other');
  });

  it('keeps the findings as they are when the dsl-ui of the module is the one of the shell', () => {
    expect(explainOlderDslUi(moduleWith(SHELL), [MISSING], SHELL)).toEqual([MISSING]);
  });
});
