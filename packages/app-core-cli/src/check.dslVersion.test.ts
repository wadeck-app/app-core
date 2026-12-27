import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkModule } from './check.js';
import { loadViewCheckContext } from './check/views/viewDiagnostics.js';

const example = path.resolve(import.meta.dirname, '../../test-app-modules/app-module-example');

describe('check refuses a module built with a dsl-ui newer than the shell serves', () => {
  it('the bundled shell publishes its dsl-ui version to the check', () => {
    expect(loadViewCheckContext().dslUi).toMatch(/^\d{4}\.\d{1,2}\.\d{1,2}-\d+-[0-9a-f]+$/);
  });

  it('fails with the two versions and the way out when the shell is older', async () => {
    const context = loadViewCheckContext();
    const result = await checkModule(example, { viewCheck: { ...context, dslUi: '2020.01.01-1-aaaaaaaa' } });
    const issue = result.issues.find((found) => found.problem.includes('is newer than the one the shell serves'));
    expect(issue, JSON.stringify(result.issues)).toBeDefined();
    expect(issue?.fix).toContain('app-core-cli update');
  });

  it('passes when the shell serves the dsl-ui of the module', async () => {
    const result = await checkModule(example, { viewCheck: loadViewCheckContext() });
    expect(result.issues.filter((found) => found.problem.includes('dsl-ui'))).toEqual([]);
  });
});
