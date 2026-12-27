import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkModule, type CheckIssue } from './check.js';
import { DSL_COMPONENT_FILES, makeModule, removeModule } from '#test-helpers/makeModule.js';

// `check` compiles every view of src/dsl-views against what dsl-ui knows (its known-keys manifest) and what the shell provides
// (`providedContexts` of its build-info.json): what would fail on a user's page fails the module's build instead.
const SHELL = ['AbExperimentsContext', 'HeaderActionsContext', 'RouterContext', 'ToastContext', 'UrlParamContext'];

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeModule(dir);
  }
});

async function check(view: string, providedContexts: string[] = SHELL, extra: Record<string, string | null> = {}, options: { withRenderer?: boolean } = {}) {
  const dir = makeModule({ 'src/dsl-views/home.yaml': view, ...extra }, options);
  dirs.push(dir);
  return checkModule(dir, { viewCheck: { providedContexts } });
}

const viewIssues = (issues: CheckIssue[]): CheckIssue[] => issues.filter((i) => i.file === 'src/dsl-views/home.yaml');

describe('check: the views are compiled', () => {
  it('passes a view that uses known components with known keys', async () => {
    const result = await check('$type: Badge\nlabel: hi\n');
    expect(result.issues).toEqual([]);
  });

  it('fails a component that needs one of several props and has none (SearchBar: urlParam, or value and onChange)', async () => {
    const issues = viewIssues((await check('$type: SearchBar\nsize: sm\n')).issues);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.problem).toContain('missing-prop-group');
    expect(issues[0]?.problem).toContain('SearchBar');
    expect(issues[0]?.problem).toContain('$');
    expect(issues[0]?.fix).not.toBe('');
  });

  it('fails a key the component does not know, naming the node', async () => {
    const issues = viewIssues((await check('$type: Badge\nlabel: hi\nlabell: oops\n')).issues);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.problem).toContain('labell');
  });

  it('fails a component that needs a context the shell does not provide, and passes once the shell provides it', async () => {
    const view = '$type: PageHeader\ntitle: Hello\nplacement: trail\n';
    const without = viewIssues((await check(view, SHELL.filter((c) => c !== 'HeaderActionsContext'))).issues);
    expect(without).toHaveLength(1);
    expect(without[0]?.problem).toContain('missing-host-context');
    expect(without[0]?.problem).toContain('HeaderActionsContext');
    expect(viewIssues((await check(view)).issues)).toEqual([]);
  });

  // Judged with the keys the provider packaged, reported when it cannot be: see providerKeys.test.ts.
  it('fails a component of a module it does not declare, instead of skipping it', async () => {
    expect(viewIssues((await check('$type: other:Gauge\nvalue: 3\n')).issues)[0]?.problem).toContain('does not declare');
  });

  // The known keys of the components of the module are computed from them (generateKnownKeysManifest of the dsl-renderer installed in the module): no file
  // to write, none to forget, none stale. The views write them "<moduleId>:<Name>".
  describe('with the components of the module', () => {
    const GENERATED = { Hello: { knownKeys: ['who'], category: 'atomic' } };

    it('checks a component of the module with no known-keys file, and no longer says its keys are not checked', async () => {
      const result = await check('$type: tiny:Hello\nwho: me\n', SHELL, DSL_COMPONENT_FILES);
      expect(viewIssues(result.issues)).toEqual([]);
      expect(result.warnings.join('\n')).not.toContain('not checked');
    });

    it('fails a key the component does not know, naming the node', async () => {
      const issues = viewIssues((await check('$type: tiny:Hello\nwho: me\nwhoo: oops\n', SHELL, DSL_COMPONENT_FILES)).issues);
      expect(issues).toHaveLength(1);
      expect(issues[0]?.problem).toContain('whoo');
    });

    it('fails a component of the module that does not exist, instead of letting a typo through', async () => {
      const issues = viewIssues((await check('$type: tiny:Helo\nwho: me\n', SHELL, DSL_COMPONENT_FILES)).issues);
      expect(issues).toHaveLength(1);
      expect(issues[0]?.problem).toContain('tiny:Helo');
    });

    it('still reports the components of undeclared modules', async () => {
      expect(viewIssues((await check('$type: other:Gauge\nvalue: 3\n', SHELL, DSL_COMPONENT_FILES)).issues)[0]?.problem).toContain('does not declare');
    });

    it('accepts a committed known-keys.json equal to the computed one', async () => {
      const result = await check('$type: tiny:Hello\nwho: me\n', SHELL, { ...DSL_COMPONENT_FILES, 'src/dsl-components/known-keys.json': JSON.stringify(GENERATED) });
      expect(result.issues).toEqual([]);
    });

    it('fails a committed known-keys.json that differs from the components, saying to delete it or regenerate it', async () => {
      const stale = { Hello: { knownKeys: ['whoo'], category: 'atomic' } };
      const result = await check('$type: tiny:Hello\nwho: me\n', SHELL, { ...DSL_COMPONENT_FILES, 'src/dsl-components/known-keys.json': JSON.stringify(stale) });
      const issue = result.issues.find((found) => found.file === 'src/dsl-components/known-keys.json');
      expect(issue?.problem).toContain('out of date');
      expect(issue?.fix).toContain('Delete');
    });

    it('fails with the file and the way out when the committed file is not valid JSON', async () => {
      const result = await check('$type: tiny:Hello\nwho: me\n', SHELL, { ...DSL_COMPONENT_FILES, 'src/dsl-components/known-keys.json': '{ nope' });
      const issue = result.issues.find((found) => found.problem.includes('known-keys.json'));
      expect(issue?.problem).toContain('not valid JSON');
      expect(issue?.fix).toContain('Delete');
    });

    it('fails components that carry no @registryCategory, instead of leaving the keys of the views unchecked', async () => {
      const untagged = { 'src/dsl-components/Hello.tsx': 'export function Hello({ who }: { who: string }) { return <div>{who}</div>; }\n' };
      const result = await check('$type: tiny:Hello\nwho: me\n', SHELL, { ...DSL_COMPONENT_FILES, ...untagged });
      const issue = result.issues.find((found) => found.file === 'src/dsl-components');
      expect(issue?.problem).toContain('registryCategory');
      expect(issue?.fix).toContain('@registryCategory');
    });

    it('fails a module whose dsl-renderer is not installed, saying what to install', async () => {
      const dir = makeModule({ 'src/dsl-views/home.yaml': '$type: tiny:Hello\nwho: me\n', ...DSL_COMPONENT_FILES }, { withRenderer: false });
      dirs.push(dir);
      const result = await checkModule(dir, { viewCheck: { providedContexts: SHELL } });
      const issue = result.issues.find((found) => found.file === 'src/dsl-components');
      expect(issue?.problem).toContain('@wadeck-app/dsl-renderer');
      expect(issue?.fix).toContain('Install');
    });
  });

  it('compiles an inline view of the manifest too, and names the manifest entry', async () => {
    const manifest = JSON.stringify({
      id: 'tiny',
      extensionPoints: [{ kind: 'widget', slot: 'dashboard', view: { type: 'inline', value: { $type: 'Card', children: [] } } }],
    });
    const result = await check('$type: Badge\nlabel: hi\n', SHELL, { 'manifest.json': manifest, 'src/dsl-views/home.yaml': null });
    const issues = result.issues.filter((i) => i.file === 'manifest.json');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.problem).toContain('extensionPoints[0] (inline view)');
    expect(issues[0]?.problem).toContain('children');
  });

  it('reports a type nobody knows when the module has no components of its own', async () => {
    const issues = viewIssues((await check('$type: Badgee\nlabel: hi\n')).issues);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.problem).toContain('Badgee');
  });
});

// The names of the icons come from the dsl-ui installed in the module (ICON_NAMES): `check` imports them from there, so the module is judged by the
// icons its own dsl-ui draws. A name outside the list is drawn as text or not at all, which only shows on the page.
describe('check: the icon names of the views', () => {
  const dslUi = (): string => fs.realpathSync(path.resolve(import.meta.dirname, '../../../../node_modules/@wadeck-app/dsl-ui'));
  const withDslUi = (view: string, extra: Record<string, string | null> = {}) => {
    const dir = makeModule({ 'src/dsl-views/home.yaml': view, ...extra }, { withRenderer: false });
    dirs.push(dir);
    fs.mkdirSync(path.join(dir, 'node_modules', '@wadeck-app'), { recursive: true });
    fs.symlinkSync(dslUi(), path.join(dir, 'node_modules', '@wadeck-app', 'dsl-ui'), 'junction');
    return checkModule(dir, { viewCheck: { providedContexts: SHELL } });
  };

  it('passes a known icon name', async () => {
    expect(viewIssues((await withDslUi('$type: ButtonAction\nlabel: Add\nicon: plus\n')).issues)).toEqual([]);
  });

  it('fails an unknown icon name with the node, the closest names and the rule about case', async () => {
    const issues = viewIssues((await withDslUi('$type: ButtonAction\nlabel: Add\nicon: Plus\n')).issues);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.problem).toContain('[unknown-icon]');
    expect(issues[0]?.problem).toContain('icon "Plus"');
    expect(issues[0]?.problem).toContain('Did you mean: plus');
    expect(issues[0]?.problem).toContain('lowercase');
    expect(issues[0]?.fix).toContain('icon');
  });

  it('does not judge an icon given by an expression', async () => {
    expect(viewIssues((await withDslUi('$type: ButtonAction\nlabel: Add\nicon: $sources.row.icon\n')).issues)).toEqual([]);
  });

  it('says the icons were not checked when the module has no dsl-ui to read the names from, and does not stop the module for it', async () => {
    const result = await check('$type: ButtonAction\nlabel: Add\nicon: Plus\n', SHELL, {}, { withRenderer: false });
    expect(viewIssues(result.issues)).toEqual([]);
    const warning = result.warnings.find((text) => text.includes('icon names are not checked'));
    expect(warning).toContain('@wadeck-app/dsl-ui');
    expect(warning).toContain('Install');
  });
});
