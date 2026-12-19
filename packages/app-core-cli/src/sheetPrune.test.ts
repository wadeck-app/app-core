import { describe, expect, it } from 'vitest';
import { pruneModuleSheet } from './sheetPrune.js';

const SHELL = ['.flex{display:flex}', '.pl-4{padding-left:1rem}', '.text-sm{font-size:.875rem;line-height:1.25rem}', '@media (min-width:768px){.md\\:flex{display:flex}}'].join('\n');

describe('pruneModuleSheet', () => {
  it('drops a rule the shell sheet already has, whatever its spacing, and keeps the module-only ones', () => {
    const module_ = '.flex { display: flex; }\n.fork-only{color:red}\n.text-sm{font-size:.875rem;line-height:1.25rem}';
    const result = pruneModuleSheet(module_, SHELL);
    expect(result.css).toContain('.fork-only');
    expect(result.css).not.toContain('.flex');
    expect(result.css).not.toContain('.text-sm');
    expect(result.removed).toBe(2);
    expect(result.kept).toBe(1);
  });

  it('keeps a rule with the same selector and other declarations (the module value must still win)', () => {
    const result = pruneModuleSheet('.flex{display:inline-flex}', SHELL);
    expect(result.css).toContain('inline-flex');
    expect(result.removed).toBe(0);
  });

  it('looks inside an at-rule with the same condition, and drops the at-rule once empty', () => {
    const same = pruneModuleSheet('@media (min-width:768px){.md\\:flex{display:flex}}', SHELL);
    expect(same.css.trim()).toBe('');
    const other = pruneModuleSheet('@media (min-width:1024px){.md\\:flex{display:flex}}', SHELL);
    expect(other.css).toContain('1024px');
  });

  // Order is the cascade: the module sheet loads after the shell's, so `pl-4` after `px-2` (module) beats it; moved to the shell's position it would lose.
  it('keeps a shell-known longhand that follows a module-only shorthand it overrides', () => {
    const module_ = '.px-2{padding-left:.5rem;padding-right:.5rem}\n.pl-4{padding-left:1rem}';
    const result = pruneModuleSheet(module_, SHELL);
    expect(result.css).toContain('.pl-4');
    expect(result.css).toContain('.px-2');
    expect(result.removed).toBe(0);
  });

  it('keeps a shell-known shorthand that follows a module-only longhand', () => {
    const shell = '.p-4{padding:1rem}';
    const result = pruneModuleSheet('.pl-9{padding-left:2rem}\n.p-4{padding:1rem}', shell);
    expect(result.css).toContain('.p-4');
  });

  it('drops a shell-known rule that follows a module-only rule on other properties', () => {
    const result = pruneModuleSheet('.fork-only{color:red}\n.pl-4{padding-left:1rem}', SHELL);
    expect(result.css).not.toContain('.pl-4');
  });

  it('leaves keyframes and font-face alone (their inner blocks are not rules of the page)', () => {
    const css = '@keyframes spin{from{transform:rotate(0)}to{transform:rotate(1turn)}}';
    expect(pruneModuleSheet(css, css).css).toContain('@keyframes spin');
  });

  it('says which css it cannot read, naming the file', () => {
    expect(() => pruneModuleSheet('.a{', SHELL, { moduleFile: 'src/dsl-components/style.css' })).toThrow(/src\/dsl-components\/style\.css/);
  });
});

describe('pruneModuleSheet: same meaning, written differently', () => {
  it('sees through spacing in values and a leading zero (rgb(0, 0, 0) / rgb(0,0,0), 0.5rem / .5rem)', () => {
    const shell = '.a{clip:rect(0,0,0,0);margin:-.25rem}';
    expect(pruneModuleSheet('.a{clip:rect(0, 0, 0, 0);margin:-0.25rem}', shell).removed).toBe(1);
  });

  it('does not take two different custom properties for one another (--tw-shadow is not a shorthand of --tw-shadow-color)', () => {
    const shell = '.shadow{--tw-shadow-color:red}';
    const result = pruneModuleSheet('.x{--tw-shadow:1px}\n.shadow{--tw-shadow-color:red}', shell);
    expect(result.removed).toBe(1);
  });

  it('keeps the value of a number that only looks alike (10.5 is not 1.5)', () => {
    expect(pruneModuleSheet('.a{margin:10.5rem}', '.a{margin:1.5rem}').removed).toBe(0);
  });
});

describe('pruneModuleSheet: shell sheet in tier layers', () => {
  it('sees through the layers of the shell sheet (a layered rule is the same rule)', () => {
    const shell = '@layer tw-base, tw-state;@layer tw-base{.flex{display:flex}}@layer tw-md{@media (min-width:768px){.md\\:flex{display:flex}}}';
    const result = pruneModuleSheet('.flex{display:flex}.only{color:red}@media (min-width:768px){.md\\:flex{display:flex}}', shell);
    expect(result.css).toContain('.only');
    expect(result.css).not.toContain('.flex{');
    expect(result.removed).toBe(2);
  });
});
