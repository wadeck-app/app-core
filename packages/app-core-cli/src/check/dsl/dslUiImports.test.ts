import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkModule } from '../../check.js';
import { checkDslUiImports } from './dslUiImports.js';
import { loadViewCheckContext } from '../views/viewDiagnostics.js';

const example = path.resolve(import.meta.dirname, '../../../../test-app-modules/app-module-example');

// A lib imports `{ Foo } from '@wadeck-app/dsl-ui'` and the shell's copy has no Foo: the page fails at run time with "Element type is invalid ... undefined".
describe('named imports of the components of a module against the dsl-ui exports of the shell', () => {
  const folders: string[] = [];
  const moduleWith = (files: Record<string, string>): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-imports-'));
    folders.push(dir);
    for (const [name, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), content);
    }
    return dir;
  };
  afterEach(() => {
    for (const dir of folders.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('names the file, the missing import and the way out', () => {
    const dir = moduleWith({ 'src/dsl-components/Card.tsx': "import { Button, Ghost } from '@wadeck-app/dsl-ui';\nexport const x = [Button, Ghost];\n" });
    const result = checkDslUiImports(dir, ['Button']);
    expect(result.warnings).toEqual([]);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]?.file).toBe('src/dsl-components/Card.tsx');
    expect(result.issues[0]?.problem).toContain('"Ghost"');
    expect(result.issues[0]?.problem).not.toContain('"Button"');
    expect(result.issues[0]?.fix).toContain('app-core-cli update');
  });

  it('reads the forks of src/dsl-forks like the components', () => {
    const dir = moduleWith({ 'src/dsl-forks/Fork.tsx': "import { Ghost } from '@wadeck-app/dsl-ui';\nexport const x = Ghost;\n" });
    expect(checkDslUiImports(dir, ['Button']).issues[0]?.file).toBe('src/dsl-forks/Fork.tsx');
  });

  it('ignores type imports, aliases count by their original name, and other packages are left alone', () => {
    const dir = moduleWith({
      'src/dsl-components/a.tsx': [
        "import type { Nope } from '@wadeck-app/dsl-ui';",
        "import { type AlsoNope, Button as B } from '@wadeck-app/dsl-ui';",
        "import { Other } from 'somewhere-else';",
        "import {\n  Icon,\n} from '@wadeck-app/dsl-ui';",
      ].join('\n'),
    });
    expect(checkDslUiImports(dir, ['Button', 'Icon'])).toEqual({ issues: [], warnings: [] });
  });

  it('warns that nothing was checked when the shell does not publish its exports', () => {
    const dir = moduleWith({ 'src/dsl-components/Card.tsx': "import { Ghost } from '@wadeck-app/dsl-ui';\n" });
    const result = checkDslUiImports(dir, undefined);
    expect(result.issues).toEqual([]);
    expect(result.warnings.join('\n')).toContain('not checked');
    expect(result.warnings.join('\n')).toContain('app-core-cli update');
  });

  it('says nothing for a module without components', () => {
    expect(checkDslUiImports(moduleWith({ 'manifest.json': '{}' }), undefined)).toEqual({ issues: [], warnings: [] });
  });

  it('is part of `check`', async () => {
    const context = loadViewCheckContext();
    expect(context.dslUiExports?.length ?? 0).toBeGreaterThan(100);
    const result = await checkModule(example, { viewCheck: context });
    expect(result.issues.filter((found) => found.problem.includes('@wadeck-app/dsl-ui'))).toEqual([]);
  });
});
