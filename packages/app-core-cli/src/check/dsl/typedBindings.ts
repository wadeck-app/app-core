import * as fs from 'node:fs';
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { buildPageTypesFile } from '@wadeck-app/dsl-renderer/build/pageTypesGenerator';
import { getErrorMessage } from '@wadeck-app/app-core-server/errors';
import { GET_ACTION, HTTP_ACTION, HTTP_SOURCE_KEYS, NAVIGATE_ACTION, SSE_SOURCE_KEYS, sseSourceTypeOf, validateHttpSource, validateSseSource } from '@wadeck-app/app-core-sdk/host-types';
import { shellComponentTypes } from '../views/componentTypes.js';

// Until this day the findings of the typed binding check are warnings; from it they fail `check` (decision D-binding-check).
export const BINDING_CHECK_ERRORS_FROM = '2027-01-19';

export interface BindingFindings {
  // Failures of the generator (an unknown `$sources.x`, a component with no typed props...), worded as warnings by the caller during the grace period.
  problems: string[];
  // Bound expressions the generator could not judge.
  unchecked: string[];
}

// Cap on the module's own tsc run: a hung compiler is a finding, never a check that waits for ever.
const TSC_TIMEOUT_MS = 60_000;
const CACHE_PARENT = path.join('node_modules', '.cache');
const CACHE_PREFIX = 'app-core-check-';

// The typed binding check of dsl-renderer (`buildPageTypesFile`) on the views a module declares. The generated file goes to a hidden folder inside the module
// (`node_modules/.cache/app-core-check-*`, gitignored, removed after) so that its `@wadeck-app/dsl-ui/...` imports resolve from the module's node_modules,
// and the module's own typescript compiles it: the prop type assertions are enforced, not only the generator's structural problems.
// The data of an http source is typed by its `response: <TypeName>`, exported by the module's `src/dsl-types.ts`; a source without it is not judged, and says so.
export async function checkTypedBindings(
  moduleDir: string,
  viewFiles: readonly string[],
  shellComponents: Readonly<Record<string, string>>,
  own?: { id: string },
): Promise<BindingFindings> {
  if (viewFiles.length === 0) {
    return { problems: [], unchecked: [] };
  }
  const cacheDir = path.join(moduleDir, CACHE_PARENT);
  fs.mkdirSync(cacheDir, { recursive: true });
  const outDir = fs.mkdtempSync(path.join(cacheDir, CACHE_PREFIX));
  try {
    const outFile = path.join(outDir, 'page-types.ts');
    const notJudged = new Map<string, string>();
    const responseImports = new Map<string, string[]>();
    const legacyUsed = new Set<string>();
    const result = await buildPageTypesFile(moduleDir, {
      sourceTypes: { http: { specKeys: HTTP_SOURCE_KEYS, validate: validateHttpSource, typeOf: httpSourceTypeOf(moduleDir, notJudged, responseImports, legacyUsed) }, sse: { specKeys: SSE_SOURCE_KEYS, validate: validateSseSource, typeOf: sseSourceTypeOf } },
      actionTypes: { http: HTTP_ACTION, get: getActionFor(moduleDir, notJudged, responseImports, legacyUsed), navigate: NAVIGATE_ACTION },
      componentTypes: shellComponentTypes(shellComponents, own === undefined ? undefined : { id: own.id, dir: moduleDir }),
      pages: viewFiles,
      outFile,
    });
    const problems = [...result.problems, ...notJudged.values(), ...legacyUsed];
    if (result.file !== null) {
      problems.push(...(await compileWithModuleTypescript(moduleDir, outDir, result.file, responseImports)));
    }
    return { problems, unchecked: result.unchecked };
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}

// The one file that names the response types of the http sources (decision D-dsl-types of dsl-owner): it only re-exports the types the backend routes declare.
export const DSL_TYPES_FILE = 'src/commons/dsl-types.ts';
// Where the first modules put it (CLI 478-481): read, with a finding asking to move it, until LEGACY_DSL_TYPES_UNTIL.
export const LEGACY_DSL_TYPES_FILE = 'src/dsl-types.ts';
export const LEGACY_DSL_TYPES_UNTIL = '2027-01-19';

// The file to import the response types from: the commons one, else the legacy one (once reported in `legacyUsed`), else undefined.
function resolveDslTypesFile(moduleDir: string, legacyUsed: Set<string>): string | undefined {
  const current = path.join(moduleDir, DSL_TYPES_FILE);
  if (fs.existsSync(current)) {
    return current;
  }
  const legacy = path.join(moduleDir, LEGACY_DSL_TYPES_FILE);
  if (fs.existsSync(legacy)) {
    legacyUsed.add(
      `${LEGACY_DSL_TYPES_FILE} is the old place of the response types (accepted until ${LEGACY_DSL_TYPES_UNTIL}, then refused): move it to ${DSL_TYPES_FILE} (it only re-exports the types of the backend routes: export type { Board } from '../backend/...') and fix its relative paths.`,
    );
    return legacy;
  }
  return undefined;
}

// `typeOf` of the http source for this module. `notJudged` collects one finding per distinct source (name + url) without `response`; `responseImports` maps the import
// line written in the generated file to the sources it types, to name them when tsc rejects it.
function httpSourceTypeOf(moduleDir: string, notJudged: Map<string, string>, responseImports: Map<string, string[]>, legacyUsed: Set<string>) {
  return (name: string, spec: Readonly<Record<string, unknown>>): { typeExpr: string; imports?: readonly string[] } | { error: string } => {
    const response = spec['response'];
    if (response === undefined) {
      const url = String(spec['url']);
      notJudged.set(
        `${name}\n${url}`,
        `source "${name}" (${url}) has no response type, its bindings are not judged: add response: <TypeName> to the source and re-export that type from ${DSL_TYPES_FILE} (the type the backend route declares).`,
      );
      // Never a silent `unknown`: `any` judges nothing, and the finding above says so.
      return { typeExpr: 'any' };
    }
    const invalid = validateHttpSource(name, spec).find((p) => p.message.includes('"response"'));
    if (invalid !== undefined) {
      return { error: invalid.message };
    }
    return importResponseType(moduleDir, name, String(response), responseImports, legacyUsed);
  };
}

// The import of the response type `response` from the types file of the module, or why it cannot be had.
function importResponseType(moduleDir: string, name: string, response: string, responseImports: Map<string, string[]>, legacyUsed: Set<string>): { typeExpr: string; imports: string[] } | { error: string } {
  const typesFile = resolveDslTypesFile(moduleDir, legacyUsed);
  if (typesFile === undefined) {
    return { error: `response: ${response} needs ${DSL_TYPES_FILE} (${path.join(moduleDir, DSL_TYPES_FILE)}), which does not exist: create it and re-export the type the backend route declares (export type { ${response} } from '../backend/...').` };
  }
  // `.js` is how every moduleResolution (node16, bundler) reaches the .ts file; the folder of the generated file is not the module's.
  const importLine = `import type { ${response} } from '${typesFile.replace(/\\/g, '/').replace(/\.ts$/, '.js')}';`;
  responseImports.set(importLine, [...(responseImports.get(importLine) ?? []), name]);
  return { typeExpr: response, imports: [importLine] };
}

// The `get` action type of this module (`$queries` and GET `$actions`): the same `response: <Type>` as an http source, same file, same rule. One finding per entry without it.
function getActionFor(moduleDir: string, notJudged: Map<string, string>, responseImports: Map<string, string[]>, legacyUsed: Set<string>): typeof GET_ACTION {
  return {
    ...GET_ACTION,
    typeOf: (name, spec) => {
      const response = spec['response'];
      if (response === undefined) {
        const url = String(spec['url']);
        notJudged.set(`get\n${name}\n${url}`, `query or GET action "${name}" (${url}) has no response type: add response: <TypeName> and re-export that type from ${DSL_TYPES_FILE} (the type the backend route declares).`);
        return { response: { typeExpr: 'unknown' } };
      }
      const invalid = GET_ACTION.validate(name, spec, []).find((p) => p.message.includes('"response"'));
      if (invalid !== undefined) {
        return { error: invalid.message } as never;
      }
      const imported = importResponseType(moduleDir, name, String(response), responseImports, legacyUsed);
      return ('error' in imported ? imported : { response: imported }) as never;
    },
  };
}

// The compiler of the typescript installed for the module. Resolves `typescript/package.json` (always exported) and joins its `bin.tsc`: typescript 7 has an
// `exports` map without ./bin/tsc, so resolving the bin file directly fails although typescript is installed.
export type ModuleTsc = { tsc: string } | { notInstalled: true } | { error: string };
export function resolveModuleTsc(moduleDir: string): ModuleTsc {
  let packageJson: string;
  try {
    packageJson = createRequire(path.join(moduleDir, 'package.json')).resolve('typescript/package.json');
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'MODULE_NOT_FOUND' ? { notInstalled: true } : { error: `typescript cannot be resolved from ${moduleDir}: ${getErrorMessage(err)}` };
  }
  try {
    const bin = (JSON.parse(fs.readFileSync(packageJson, 'utf8')) as { bin?: string | Record<string, string> }).bin;
    const tsc = typeof bin === 'string' ? bin : bin?.['tsc'];
    if (tsc === undefined) {
      return { error: `the typescript at ${packageJson} declares no "bin.tsc": its compiler cannot be run` };
    }
    return { tsc: path.resolve(path.dirname(packageJson), tsc) };
  } catch (err) {
    return { error: `cannot read ${packageJson}: ${getErrorMessage(err)}` };
  }
}

// Compiles the generated file with the typescript installed in the module. Findings: one per failing assertion, plus an explicit one when the compiler is missing or crashes.
async function compileWithModuleTypescript(moduleDir: string, outDir: string, generatedFile: string, responseImports: ReadonlyMap<string, string[]>): Promise<string[]> {
  const compiler = resolveModuleTsc(moduleDir);
  if ('notInstalled' in compiler) {
    return [`typed binding types not compiled: typescript is not installed in ${moduleDir}: add it as a devDependency (npm install --save-dev typescript).`];
  }
  if ('error' in compiler) {
    return [`typed binding types not compiled: ${compiler.error}`];
  }
  const tsc = compiler.tsc;
  const moduleTsconfig = path.join(moduleDir, 'tsconfig.json');
  const config = {
    ...(fs.existsSync(moduleTsconfig) ? { extends: path.relative(outDir, moduleTsconfig).replace(/\\/g, '/') } : {}),
    compilerOptions: {
      ...(fs.existsSync(moduleTsconfig) ? {} : { target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', strict: true, jsx: 'react-jsx' }),
      noEmit: true,
      skipLibCheck: true,
      composite: false,
      incremental: false,
      declaration: false,
      declarationMap: false,
      noUnusedLocals: false,
    },
    files: [generatedFile],
    include: [],
  };
  const tsconfig = path.join(outDir, 'tsconfig.json');
  fs.writeFileSync(tsconfig, JSON.stringify(config, null, 2));
  const run = await new Promise<{ code: string | number | null; output: string; failure?: string }>((resolve) => {
    execFile(process.execPath, [tsc, '-p', tsconfig, '--pretty', 'false'], { cwd: moduleDir, timeout: TSC_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      const output = `${stdout}${stderr}`.trim();
      if (error === null) {
        resolve({ code: 0, output });
      } else if ('killed' in error && error.killed === true) {
        resolve({ code: null, output, failure: `timed out after ${TSC_TIMEOUT_MS / 1000} s` });
      } else {
        resolve({ code: (error as { code?: string | number }).code ?? null, output });
      }
    });
  });
  if (run.failure !== undefined) {
    return [`typed binding types not compiled: the typescript of ${moduleDir} ${run.failure}.${run.output === '' ? '' : ` Output: ${run.output}`}`];
  }
  const found = parseTscOutput(run.output, fs.readFileSync(generatedFile, 'utf8').split(/\r?\n/), responseImports);
  if (run.code !== 0 && !found.sawDiagnostic) {
    return [`typed binding types not compiled: the typescript of ${moduleDir} exited with ${String(run.code)} and no diagnostic. Output: ${run.output === '' ? '(none)' : run.output}`];
  }
  return found.findings;
}

const TSC_LINE = /^(.+)\((\d+),(\d+)\): error (TS\d+): (.*)$/;

// `file(line,col): error TSxxxx: msg` lines (indented lines continue the message). A line of an assertion becomes "<view> <node>.<prop> <- <raw>: ..." from the
// comment the generator writes above it; TS2578 (unused @ts-expect-error) is the generator's own problem marker, already reported by it.
function parseTscOutput(output: string, generated: readonly string[], responseImports: ReadonlyMap<string, string[]>): { findings: string[]; sawDiagnostic: boolean } {
  const findings: string[] = [];
  let sawDiagnostic = false;
  let current: { code: string; line: number; message: string[] } | undefined;
  const flush = (): void => {
    if (current === undefined || current.code === 'TS2578') {
      return;
    }
    const text = current.message.join(' ');
    // The import line of a response type tsc cannot resolve carries no binding comment: name the YAML page and the sources through the generated file.
    const imported = responseImports.get(generated[current.line - 1] ?? '');
    if (imported !== undefined) {
      const page = pageOf(generated, imported[0]!);
      const type = /\{ (\w+) \}/.exec(generated[current.line - 1] ?? '')?.[1] ?? '?';
      findings.push(`${page === undefined ? '' : `${page}: `}${imported.map((n) => `$sources.${n}`).join(', ')}: the response type "${type}" is not exported by ${DSL_TYPES_FILE}: export it (tsc ${current.code}: ${text})`);
      return;
    }
    const above = generated[current.line - 2] ?? '';
    const where = above.startsWith('// ') && !above.startsWith('// ERROR') ? above.slice(3) : undefined;
    findings.push(where === undefined ? `tsc ${current.code}: ${text}` : `${where}: the binding does not type-check against the prop (tsc ${current.code}: ${text})`);
  };
  for (const raw of output.split(/\r?\n/)) {
    const match = TSC_LINE.exec(raw);
    if (match !== null) {
      flush();
      sawDiagnostic = true;
      current = { code: match[4]!, line: Number(match[2]), message: [match[5]!] };
    } else if (current !== undefined && /^\s+/.test(raw)) {
      current.message.push(raw.trim());
    }
  }
  flush();
  return { findings, sawDiagnostic };
}

// The view file of the page that declares a source, read in the generated file.
function pageOf(generated: readonly string[], source: string): string | undefined {
  // A binding comment of the source carries the view path (`src/dsl-views/home.yaml $.value <- $sources.s.n`); a source nobody binds only has the page slug.
  const bound = generated.find((l) => l.startsWith('// ') && new RegExp(`<- \\$sources\\.${source}\\b`).test(l));
  if (bound !== undefined) {
    return bound.slice(3).split(' ')[0];
  }
  const at = generated.findIndex((l) => l.includes(`_source_${source} =`));
  for (let i = at; i >= 0; i--) {
    const header = /^\/\/ \u2500{3} Page: (.+) \u2500{3}$/.exec(generated[i]!);
    if (header !== null) {
      return header[1];
    }
  }
  return undefined;
}
