import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkTypedBindings, resolveModuleTsc } from './typedBindings.js';
import { makeModule, removeModule } from '#test-helpers/makeModule.js';

// The shell's type of a real dsl-ui component, as the generated entries of the shell give it (`Progress.value` and `Progress.max` are `number | undefined`).
// Written here, not read from public/build-info.json: that file only exists after `npm run build:full`, which CI does not run before the tests.
const SHELL = {
  Progress: "import('@wadeck-app/dsl-ui/dist/components/display/feedback/Progress.js').ProgressProps",
  DataTable: "import('@wadeck-app/dsl-ui/dist/components/table/DataTable.js').DataTableProps<Record<string, unknown>>",
  Badge: "import('@wadeck-app/dsl-ui/dist/components/display/labels/Badge.js').BadgeProps",
};

const DSL_TYPES = 'export interface Stats { count: number; label: string; rows: string[]; items: Item[] }\nexport interface Item { id: string }\n';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeModule(dir);
  }
});

interface Options {
  // Content of src/commons/dsl-types.ts; undefined leaves the file out.
  dslTypes?: string;
  // Where dslTypes is written: the old place src/dsl-types.ts instead of src/commons/dsl-types.ts.
  legacyPlace?: boolean;
  response?: string;
  // Body of the Progress node, one binding per line.
  bindings?: string;
  // Lines of the page's `$queries:` and `$actions:` blocks, written as given (two-space indented entries).
  queries?: string;
  actions?: string;
  // Files written into the module besides the view (path from the module root).
  files?: Record<string, string>;
  // The whole view, replacing the Progress node (the `$sources` block is still prepended).
  body?: string;
  typescript?: boolean;
}

// makeModule links the repo's typescript, the way it links the dsl packages; `typescript: false` removes the link.
function moduleWith(options: Options = {}): { dir: string; view: string } {
  const response = options.response === undefined ? '' : `    response: ${options.response}\n`;
  const bindings = options.bindings ?? 'value: $sources.s.count\n';
  const queries = options.queries === undefined ? '' : `$queries:\n${options.queries}`;
  const actions = options.actions === undefined ? '' : `$actions:\n${options.actions}`;
  const view = `$sources:\n  s:\n    $type: http\n    url: /api/modules/tiny/stats\n${response}${queries}${actions}${options.body ?? `$type: Progress\n${bindings}`}`;
  const files: Record<string, string | null> = { 'src/dsl-views/home.yaml': view, ...options.files };
  if (options.dslTypes !== undefined) {
    files[options.legacyPlace === true ? 'src/dsl-types.ts' : 'src/commons/dsl-types.ts'] = options.dslTypes;
  }
  const dir = makeModule(files);
  dirs.push(dir);
  if (options.typescript === false) {
    fs.rmSync(path.join(dir, 'node_modules/typescript'), { recursive: true });
  }
  return { dir, view: path.join(dir, 'src/dsl-views/home.yaml') };
}

async function problemsOf(options: Options): Promise<string[]> {
  const { dir, view } = moduleWith(options);
  return (await checkTypedBindings(dir, [view], SHELL, { id: 'tiny' })).problems;
}

describe('typedBindings: the generated page types are compiled with the typescript of the module', () => {
  it('says nothing about a numeric field of the response type bound to a numeric prop', async () => {
    expect(await problemsOf({ dslTypes: DSL_TYPES, response: 'Stats' })).toEqual([]);
  });

  it('reports a string field bound to the numeric prop of a real dsl-ui component, with the YAML path and the binding', async () => {
    const found = await problemsOf({ dslTypes: DSL_TYPES, response: 'Stats', bindings: 'value: $sources.s.label\n' });
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('src/dsl-views/home.yaml');
    expect(found[0]).toContain('value <- $sources.s.label');
    expect(found[0]).toMatch(/TS2344/);
  });

  it('reports a source with no response once, saying what to add, and judges none of its bindings', async () => {
    const found = await problemsOf({ dslTypes: DSL_TYPES, bindings: 'value: $sources.s.count\nmax: $sources.s.label\n' });
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('source "s" (/api/modules/tiny/stats) has no response type, its bindings are not judged');
    expect(found[0]).toContain('add response: <TypeName> to the source and re-export that type from src/commons/dsl-types.ts');
    expect(found[0]).not.toContain('tsc');
  });

  it('fails loudly when the source has a response and the module has no src/commons/dsl-types.ts', async () => {
    const found = await problemsOf({ response: 'Stats' });
    expect(found.join('\n')).toContain('$sources.s');
    expect(found.join('\n')).toContain('src/commons/dsl-types.ts');
    expect(found.join('\n')).toMatch(/export type \{ Stats \}/);
  });

  it('reports a response type that src/commons/dsl-types.ts does not export, keeping the YAML path', async () => {
    const found = await problemsOf({ dslTypes: DSL_TYPES, response: 'Nope' });
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('src/dsl-views/home.yaml');
    expect(found[0]).toContain('$sources.s');
    expect(found[0]).toContain('"Nope"');
    expect(found[0]).toContain('src/commons/dsl-types.ts');
  });

  it('still reads the old src/dsl-types.ts, and says once to move it to src/commons/dsl-types.ts', async () => {
    const found = await problemsOf({ dslTypes: DSL_TYPES, legacyPlace: true, response: 'Stats', bindings: 'value: $sources.s.count\nmax: $sources.s.count\n' });
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('src/dsl-types.ts is the old place');
    expect(found[0]).toContain('move it to src/commons/dsl-types.ts');
    expect(found[0]).toContain('2027-01-19');
  });

  it('reads src/commons/dsl-types.ts first when both exist, with nothing to report', async () => {
    const { dir, view } = moduleWith({ dslTypes: DSL_TYPES, response: 'Stats' });
    fs.writeFileSync(path.join(dir, 'src/dsl-types.ts'), 'export interface Stats { count: string }\n');
    expect((await checkTypedBindings(dir, [view], SHELL)).problems).toEqual([]);
  });

  it('rejects a response that is not a type name', async () => {
    const found = await problemsOf({ dslTypes: DSL_TYPES, response: "'not an id'" });
    expect(found.join('\n')).toContain('"response"');
    expect(found.join('\n')).toContain('$sources.s');
  });

  const NESTED = (label: string): string => `$type: Stack\nitems:\n  - $type: Badge\n    $if: $sources.s.label\n    label: ${label}\n`;

  it('reports an array bound to the label of a Badge nested in items under $if', async () => {
    const found = await problemsOf({ dslTypes: DSL_TYPES, response: 'Stats', body: NESTED('$sources.s.rows') });
    expect(found.join('\n')).toContain('label <- $sources.s.rows');
  });

  it('reports a property the response type does not have, in a nested Badge', async () => {
    const found = await problemsOf({ dslTypes: DSL_TYPES, response: 'Stats', body: NESTED('$sources.s.rowz') });
    expect(found.join('\n')).toContain('rowz');
  });

  it('accepts an array of interface rows for a DataTable, and rejects a string', async () => {
    const table = (rows: string): string => `$type: DataTable\nrows: ${rows}\ncolumns:\n  - { key: id, label: Id }\n`;
    expect(await problemsOf({ dslTypes: DSL_TYPES, response: 'Stats', body: table('$sources.s.items') })).toEqual([]);
    expect((await problemsOf({ dslTypes: DSL_TYPES, response: 'Stats', body: table('$sources.s.label') })).join('\n')).toContain('rows <- $sources.s.label');
  });

  // The view of a variant of an AbTest node sits under `variants.<name>.view`, not under `items`.
  it('reports an array bound to the label of a Badge inside the view of an AbTest variant', async () => {
    const body = '$type: AbTest\nid: t\nlabel: T\ninitial: a\nvariants:\n  a:\n    label: A\n    hint: h\n    view:\n      $type: Badge\n      label: $sources.s.rows\n';
    const found = await problemsOf({ dslTypes: DSL_TYPES, response: 'Stats', body });
    expect(found.join('\n')).toContain('label <- $sources.s.rows');
  });

  // A component of the module itself (`tiny:RunBars`): its props type is `RunBarsProps`, exported by src/dsl-components/RunBarsProps.ts.
  describe('a component of the module itself', () => {
    const PROPS = 'export interface RunBarsProps { count: number; label: string }\n';
    const bar = (binding: string): string => `$type: 'tiny:RunBars'\n${binding}\n`;
    const files = { 'src/dsl-components/RunBarsProps.ts': PROPS };

    it('judges its bound props against <Name>Props: a string for a number is reported with the YAML path', async () => {
      const found = await problemsOf({ dslTypes: DSL_TYPES, response: 'Stats', files, body: bar('count: $sources.s.label') });
      expect(found.join('\n')).toContain('count <- $sources.s.label');
    });

    it('says nothing when the bindings fit', async () => {
      expect(await problemsOf({ dslTypes: DSL_TYPES, response: 'Stats', files, body: bar('count: $sources.s.count\nlabel: $sources.s.label') })).toEqual([]);
    });

    it('names the file to create when the component has no <Name>Props.ts', async () => {
      const found = await problemsOf({ dslTypes: DSL_TYPES, response: 'Stats', body: bar('count: $sources.s.count') });
      expect(found.join('\n')).toContain('src/dsl-components/RunBarsProps.ts');
      expect(found.join('\n')).toContain('RunBarsProps');
    });

    it('still refuses a component of another module, saying so', async () => {
      const found = await problemsOf({ dslTypes: DSL_TYPES, response: 'Stats', files, body: "$type: 'other:Board'\ncount: $sources.s.count\n" });
      expect(found.join('\n')).toMatch(/other:Board.*another module/);
    });
  });

  // D-http-response extended (dsl-owner): `response: <Type>` on the GET actions and the `$queries`, same file, same rule, same grace date.
  describe('$queries and GET actions', () => {
    const ok = { dslTypes: DSL_TYPES, response: 'Stats' };

    it('accepts a query that declares a response type exported by src/commons/dsl-types.ts', async () => {
      expect(await problemsOf({ ...ok, queries: '  q:\n    $type: get\n    url: /api/modules/tiny/stats\n    response: Stats\n' })).toEqual([])
    });

    it('reports a query without response once, naming it, as not judged', async () => {
      const found = await problemsOf({ ...ok, queries: '  q:\n    $type: get\n    url: /api/modules/tiny/stats\n' });
      expect(found).toHaveLength(1);
      expect(found[0]).toContain('"q"');
      expect(found[0]).toContain('has no response type');
      expect(found[0]).toContain('response: <TypeName>');
    });

    it('reports a GET action without response the same way, and says nothing about a POST action', async () => {
      const found = await problemsOf({ ...ok, actions: '  load:\n    $type: get\n    url: /api/modules/tiny/stats\n  save:\n    $type: http\n    url: POST /api/modules/tiny/stats\n' });
      expect(found).toHaveLength(1);
      expect(found[0]).toContain('"load"');
    });

    it('reports a response type that the types file does not export, naming the query', async () => {
      const found = await problemsOf({ ...ok, queries: '  q:\n    $type: get\n    url: /api/modules/tiny/stats\n    response: Nope\n' });
      expect(found.join('\n')).toContain('Nope');
      expect(found.join('\n')).toContain('src/commons/dsl-types.ts');
    });

    it('rejects a response that is not a type name', async () => {
      const found = await problemsOf({ ...ok, queries: "  q:\n    $type: get\n    url: /api/modules/tiny/stats\n    response: 'not an id'\n" });
      expect(found.join('\n')).toContain('"response"');
    });
  });

  it('leaves nothing in the module tree', async () => {
    const { dir, view } = moduleWith({ dslTypes: DSL_TYPES, response: 'Stats' });
    await checkTypedBindings(dir, [view], SHELL);
    expect(fs.readdirSync(path.join(dir, 'node_modules/.cache')).filter((n) => n.startsWith('app-core-check'))).toEqual([]);
  });

  it('says so, never silently, when the module has no typescript', async () => {
    const found = await problemsOf({ dslTypes: DSL_TYPES, response: 'Stats', typescript: false });
    expect(found.join('\n')).toContain('typed binding types not compiled: typescript is not installed in');
    expect(found.join('\n')).toContain('devDependency');
  });

  describe('resolveModuleTsc', () => {
    const fakeTypescript = (dir: string, files: Record<string, string>): void => {
      for (const [rel, content] of Object.entries(files)) {
        const abs = path.join(dir, 'node_modules/typescript', rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content);
      }
    };
    const bare = (): string => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-tsc-'));
      dirs.push(dir);
      fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"m"}');
      return dir;
    };

    it('finds the compiler of a typescript whose exports map does not list ./bin/tsc (typescript 7), through its bin field', () => {
      const dir = bare();
      fakeTypescript(dir, {
        'package.json': JSON.stringify({ name: 'typescript', version: '7.0.2', exports: { '.': './lib/index.js', './package.json': './package.json' }, bin: { tsc: 'bin/tsc.js' } }),
        'bin/tsc.js': '',
      });
      expect(resolveModuleTsc(dir)).toEqual({ tsc: path.join(dir, 'node_modules/typescript/bin/tsc.js') });
    });

    it('says "not installed" only when typescript is really absent', () => {
      expect(resolveModuleTsc(bare())).toEqual({ notInstalled: true });
    });

    it('reports the real reason when typescript is there but its compiler cannot be found', () => {
      const dir = bare();
      fakeTypescript(dir, { 'package.json': JSON.stringify({ name: 'typescript', version: '7.0.2', exports: { './package.json': './package.json' } }) });
      const found = resolveModuleTsc(dir);
      expect(found).toEqual({ error: expect.stringContaining('bin') });
    });
  });
});
