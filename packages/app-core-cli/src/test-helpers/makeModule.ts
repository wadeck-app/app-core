import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export const BASE_MANIFEST = {
  id: 'tiny',
  extensionPoints: [{ kind: 'page', slot: 'nav', label: 'Home', view: { type: 'path', value: './src/dsl-views/home.yaml' } }],
};

// A module in the decision-81 layout that passes `check` as is. Tests override or remove single files.
export function validModuleFiles(): Record<string, string> {
  return {
    'manifest.json': JSON.stringify(BASE_MANIFEST, null, 2),
    'package.json': JSON.stringify({ name: 'tiny', files: ['dist-module'] }),
    '.gitignore': 'node_modules\ndist-module\n',
    'README.md': '# tiny\n',
    'src/backend/index.ts':
      "import { GREETING } from '../commons/greeting.js';\n" +
      'export default function (ctx: { registerRoute: (m: string, p: string, h: (req: unknown, reply: { send: (b: unknown) => void }) => void) => void }): void {\n' +
      "  ctx.registerRoute('GET', '/ping', (_req, reply) => reply.send({ greeting: GREETING }));\n" +
      '}\n',
    'src/commons/greeting.ts': "export const GREETING: string = 'hello';\n",
    'src/dsl-views/home.yaml': '$type: Badge\nlabel: hi\n',
  };
}

// Writes `files` (relative path -> content; null removes a file of the base set) into a fresh temp dir.
// `withRenderer: false` leaves the module without an installed dsl-renderer (the case of a module that forgot to install it).
export function makeModule(overrides: Record<string, string | null> = {}, options: { withRenderer?: boolean } = {}): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-cli-module-'));
  const files: Record<string, string | null> = { ...validModuleFiles(), ...overrides };
  for (const [rel, content] of Object.entries(files)) {
    if (content === null) {
      continue;
    }
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  addForkStories(dir, files);
  if (options.withRenderer !== false) {
    installDslPackages(dir);
  }
  return dir;
}

// dsl-renderer's component-has-story is a warning until its date and an error after it (2026-12-19T20:20Z): a fixture must not depend on the clock, so
// every fork a test writes gets its story file (the rule looks for the file next to the fork, not at its content).
function addForkStories(dir: string, files: Record<string, string | null>): void {
  for (const [rel, content] of Object.entries(files)) {
    if (content !== null && /^src\/dsl-forks\/.+\.tsx$/.test(rel) && !rel.endsWith('.stories.tsx')) {
      const story = path.join(dir, rel.replace(/\.tsx$/, '.stories.tsx'));
      if (!fs.existsSync(story)) {
        fs.writeFileSync(story, 'export {};\n');
      }
    }
  }
}

// The dsl-renderer, dsl-ui and typescript of this repo as the module's own install of them: `check` runs the rules and generates the known keys with the
// dsl-renderer installed in the module. Idempotent (a test may link them itself).
export function installDslPackages(dir: string): void {
  const scope = path.join(dir, 'node_modules', '@wadeck-app');
  fs.mkdirSync(scope, { recursive: true });
  for (const name of ['dsl-renderer', 'dsl-ui']) {
    const link = path.join(scope, name);
    if (!fs.existsSync(link)) {
      fs.symlinkSync(fs.realpathSync(path.resolve(import.meta.dirname, '../../../../node_modules/@wadeck-app', name)), link, 'junction');
    }
  }
  // The module's own typescript compiles the generated page types (typedBindings.ts): a module of a fixture has the one of this repo.
  const ts = path.join(dir, 'node_modules', 'typescript');
  if (!fs.existsSync(ts)) {
    fs.symlinkSync(fs.realpathSync(path.resolve(import.meta.dirname, '../../../../node_modules/typescript')), ts, 'junction');
  }
}

export function removeModule(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true });
}

export const DSL_COMPONENT_FILES: Record<string, string> = {
  'manifest.json': JSON.stringify({ ...BASE_MANIFEST, dslLib: { shared: { react: '^19' } } }, null, 2),
  'src/dsl-components/Hello.tsx':
    "import { createElement } from 'react';\n" +
    "import { Badge } from '@wadeck-app/dsl-ui/dist/components/display/Badge.js';\n" +
    "interface HelloProps { who: string }\n" +
    "/** @registryCategory atomic */\n" +
    "export function Hello({ who }: HelloProps) { return createElement(Badge, { label: who }); }\n" +
    "export function Unused() { return createElement(Badge, { label: 'never referenced' }); }\n",
  'src/dsl-components/index.ts':
    "import { Hello } from './Hello.js';\n" +
    "export default [{ name: 'Hello', component: Hello }];\n",
};
