import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildPageTypesFile } from '@wadeck-app/dsl-renderer/build/pageTypesGenerator';
import { GET_ACTION, HTTP_ACTION, HTTP_SOURCE_KEYS, NAVIGATE_ACTION, httpSourceTypeOf, validateHttpSource } from '@wadeck-app/app-core-sdk/host-types';
import { shellComponentTypes } from './componentTypes.js';

// Until this day the findings of the typed binding check are warnings; from it they fail `check` (decision D-binding-check).
export const BINDING_CHECK_ERRORS_FROM = '2027-01-19';

export interface BindingFindings {
  // Failures of the generator (an unknown `$sources.x`, a component with no typed props...), worded as warnings by the caller during the grace period.
  problems: string[];
  // Bound expressions the generator could not judge.
  unchecked: string[];
}

// The typed binding check of dsl-renderer (`buildPageTypesFile`) on the views a module declares. The generated file goes to a temp folder: the module's own
// tsc step does not read it yet, so nothing is written in the module tree.
export async function checkTypedBindings(moduleDir: string, viewFiles: readonly string[], shellComponents: Readonly<Record<string, string>>): Promise<BindingFindings> {
  if (viewFiles.length === 0) {
    return { problems: [], unchecked: [] };
  }
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-bindings-'));
  try {
    const result = await buildPageTypesFile(moduleDir, {
      sourceTypes: { http: { specKeys: HTTP_SOURCE_KEYS, validate: validateHttpSource, typeOf: httpSourceTypeOf } },
      actionTypes: { http: HTTP_ACTION, get: GET_ACTION, navigate: NAVIGATE_ACTION },
      componentTypes: shellComponentTypes(shellComponents),
      pages: viewFiles,
      outFile: path.join(outDir, 'page-types.ts'),
    });
    return { problems: result.problems, unchecked: result.unchecked };
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}
