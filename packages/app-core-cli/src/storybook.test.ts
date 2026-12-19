import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { STORYBOOK_DIR, parseStorybookArgs, prepareStorybook } from './storybook.js';

const dirs: string[] = [];

// A module folder with the given files (relative path -> content); node_modules packages are written as package.json stubs.
function module_(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-cli-storybook-'));
  dirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return dir;
}

const PACKAGES = {
  'node_modules/storybook/package.json': JSON.stringify({ name: 'storybook', version: '9.0.0', bin: { storybook: './bin/index.cjs' } }),
  'node_modules/storybook/bin/index.cjs': '',
  'node_modules/@storybook/react-vite/package.json': JSON.stringify({ name: '@storybook/react-vite', version: '9.0.0' }),
  'node_modules/@wadeck-app/dsl-ui/package.json': JSON.stringify({ name: '@wadeck-app/dsl-ui', version: '1.0.0', exports: { './theme.css': './theme.css' } }),
  'node_modules/@wadeck-app/dsl-ui/theme.css': ':root{}',
};

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('parseStorybookArgs', () => {
  it('defaults to 6006, takes --port, and refuses anything else by name', () => {
    expect(parseStorybookArgs([]).port).toBe(6006);
    expect(parseStorybookArgs(['--port', '7000']).port).toBe(7000);
    expect(() => parseStorybookArgs(['--port', 'x'])).toThrow(/--port needs a port number/);
    expect(() => parseStorybookArgs(['--wat'])).toThrow(/Unknown argument "--wat"/);
  });
});

describe('prepareStorybook', () => {
  it('writes main.ts with the story globs of the components and the forks, and the alias of the tsconfig', () => {
    const dir = module_({ ...PACKAGES, 'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['./src/*'] } } }) });
    const prepared = prepareStorybook(dir, '.shell{}');
    const main = fs.readFileSync(path.join(prepared.configDir, 'main.ts'), 'utf8');
    expect(prepared.configDir).toBe(path.join(dir, STORYBOOK_DIR));
    expect(main).toContain('src/dsl-components/**/*.stories.tsx');
    expect(main).toContain('src/dsl-forks/**/*.stories.tsx');
    expect(main).toContain('@storybook/react-vite');
    expect(main).toContain(JSON.stringify(path.join(dir, 'src').replace(/\\/g, '/') + '/'));
  });

  it('writes preview.ts importing the theme of dsl-ui and the stylesheet of the shell, which it saves next to it', () => {
    const dir = module_(PACKAGES);
    const prepared = prepareStorybook(dir, '.shell-rule{color:red}');
    const preview = fs.readFileSync(path.join(prepared.configDir, 'preview.ts'), 'utf8');
    expect(preview).toContain("@wadeck-app/dsl-ui/theme.css");
    expect(preview).toContain("./shell.css");
    expect(fs.readFileSync(path.join(prepared.configDir, 'shell.css'), 'utf8')).toBe('.shell-rule{color:red}');
  });

  it('uses the preview decorator of dsl-ui when the installed dsl-ui has one, and says nothing about it when not', () => {
    const without = prepareStorybook(module_(PACKAGES), '');
    expect(fs.readFileSync(path.join(without.configDir, 'preview.ts'), 'utf8')).not.toContain('storybook-preview');
    const withPreview = prepareStorybook(
      module_({
        ...PACKAGES,
        'node_modules/@wadeck-app/dsl-ui/package.json': JSON.stringify({ name: '@wadeck-app/dsl-ui', version: '2.0.0', exports: { './theme.css': './theme.css', './storybook-preview': './sp.js' } }),
      }),
      '',
    );
    expect(fs.readFileSync(path.join(withPreview.configDir, 'preview.ts'), 'utf8')).toContain('@wadeck-app/dsl-ui/storybook-preview');
  });

  it('points at the storybook binary of the module', () => {
    const dir = module_(PACKAGES);
    expect(prepareStorybook(dir, '').binary).toBe(path.join(fs.realpathSync(dir), 'node_modules', 'storybook', 'bin', 'index.cjs'));
  });

  it('says what to install when storybook is not installed in the module', () => {
    const dir = module_({ 'node_modules/@wadeck-app/dsl-ui/package.json': PACKAGES['node_modules/@wadeck-app/dsl-ui/package.json'] });
    expect(() => prepareStorybook(dir, '')).toThrow(/npm install --save-dev storybook @storybook\/react-vite/);
  });

  it('says what to install when dsl-ui is not installed in the module', () => {
    const { 'node_modules/@wadeck-app/dsl-ui/package.json': _a, 'node_modules/@wadeck-app/dsl-ui/theme.css': _b, ...rest } = PACKAGES;
    expect(() => prepareStorybook(module_(rest), '')).toThrow(/@wadeck-app\/dsl-ui/);
  });
});
