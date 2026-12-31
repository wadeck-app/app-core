import * as fs from 'node:fs';
import * as path from 'node:path';
import { builtinModules } from 'node:module';
import { build, transform } from 'esbuild';
import { load as parseYaml } from 'js-yaml';
import type { SourceManifest } from '@wadeck-app/app-core-sdk';
import { getErrorMessage } from '@wadeck-app/app-core-server/errors';
import { evaluateOptionalContributions, rootTypeOf, validateContributions } from '@wadeck-app/app-core-server/contributions';
import { tabContributionsOf } from '@wadeck-app/app-core-server/manifest';
import { menuSlotProvider, splitCustomSlot } from '@wadeck-app/app-core-server/slotIds';
import { OUTPUT_DIR } from '#common/outputDir.js';
import { findProvider, type Links } from '#providers/providers.js';
import { validateSourceManifestFile } from '#common/validate.js';
import { checkDslUiVersion, compareDslVersions, installedDslUiVersion } from './dsl/dslVersion.js';
import { loadIconCheck } from './views/iconNames.js';
import { checkDslUiImports } from './dsl/dslUiImports.js';
import { unusedStylesheetWarning } from './views/unusedStylesheet.js';
import { BINDING_CHECK_ERRORS_FROM, checkTypedBindings, DSL_TYPES_FILE, LEGACY_DSL_TYPES_FILE, LEGACY_DSL_TYPES_UNTIL } from './dsl/typedBindings.js';
import { isRecord, loadViewCheckContext, viewProblems, type OwnComponents, type ViewCheckContext } from './views/viewDiagnostics.js';
import { loadOwnKeys } from './rules/libKnownKeys.js';
import { dependencyLoader, type DependencyKeys } from '#providers/providerKeys.js';
import { committedKeysProblem, generateOwnKeys, type OwnKeysResult } from './rules/ownKeys.js';
import { applyRatchet } from './rules/ratchetCheck.js';
import { moduleViolations, summariseViolations, VIOLATIONS_CONFIG } from './rules/moduleViolations.js';

export { OUTPUT_DIR };

export interface CheckOptions {
  // Package name -> folder, to find a provider module that is not installed in node_modules (see providers.ts).
  links?: Links;
  // What the views are compiled against; absent: read from the bundled shell (viewDiagnostics.ts), which fails when it cannot be found.
  viewCheck?: ViewCheckContext;
  // The clock of the ratchet (server/src/checker/ratchet.ts), for tests.
  today?: Date;
}

export interface CheckIssue {
  // Path relative to the module folder, with forward slashes.
  file: string;
  problem: string;
  fix: string;
}

export interface CheckResult {
  issues: CheckIssue[];
  // Not failures: an optional provider that could not be found, so what contributes to it was not validated.
  warnings: string[];
  // Present when manifest.json parsed as a valid source manifest.
  manifest?: SourceManifest;
  // Findings of the ratcheted rule let through (count at or under the baseline of the module): `package` writes them in `checked.ratcheted`.
  ratcheted?: Record<string, number>;
}

// `dsl-forks`: the hand-written components that draw (each file carries an @fork block); business components import them, a fork never imports a business component.
// True before LEGACY_DSL_TYPES_UNTIL (UTC); `now` is a parameter for the tests.
export function legacyDslTypesAccepted(now: Date = new Date()): boolean {
  return now.toISOString().slice(0, 10) < LEGACY_DSL_TYPES_UNTIL;
}

export const SRC_DIRS = ['backend', 'dsl-views', 'dsl-components', 'dsl-forks', 'dsl-scenarios', 'commons'] as const;
type SrcDir = (typeof SRC_DIRS)[number];

export const TYPES_OUTPUT = 'types/index.d.ts';
export const BACKEND_ENTRY = 'src/backend/index.ts';
export const DSL_COMPONENTS_ENTRY = 'src/dsl-components/index.ts';
export const DSL_SCENARIOS_ENTRY = 'src/dsl-scenarios/index.ts';
const VIEWS_DIR = 'src/dsl-views';

const ROOT_DIRS = new Set(['src', OUTPUT_DIR, 'node_modules']);
const ROOT_FILES = new Set(['manifest.json', 'package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock']);
const ROOT_FILE_PATTERNS = [/^README(\..+)?$/i, /^LICENSE(\..+)?$/i, /^CHANGELOG(\..+)?$/i, /^tsconfig(\..+)?\.json$/, /\.config\.(?:[cm]?[jt]s|json)$/];
const VIEW_EXTENSIONS = new Set(['.yaml', '.yml', '.json']);

// Any .md file is documentation (the user's ruling: README.md, CODEMAP.md, notes): allowed in src and in every folder under it, never a source file or a view.
export function isMarkdownDoc(fileName: string): boolean {
  return fileName.toLowerCase().endsWith('.md');
}
const CODE_EXTENSION = /\.[cm]?[jt]sx?$/;
const JSX_EXTENSION = /\.[jt]sx$/;
const NODE_BUILTINS = new Set(builtinModules);

// Dependencies the forbidden-import rules guard: which source folder may not import which.
const FORBIDDEN_FOLDER_IMPORTS: Record<SrcDir, SrcDir[]> = {
  backend: ['dsl-components', 'dsl-forks', 'dsl-scenarios'],
  commons: ['backend', 'dsl-components', 'dsl-forks', 'dsl-scenarios'],
  'dsl-components': ['backend', 'dsl-scenarios'],
  'dsl-forks': ['backend', 'dsl-components', 'dsl-scenarios'],
  'dsl-scenarios': ['backend'],
  'dsl-views': [],
};

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

function isRootEntryAllowed(name: string, isDir: boolean): boolean {
  if (name.startsWith('.')) {
    return true;
  }
  if (isDir) {
    return ROOT_DIRS.has(name);
  }
  return ROOT_FILES.has(name) || ROOT_FILE_PATTERNS.some((pattern) => pattern.test(name));
}

function listFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFiles(abs));
    } else {
      files.push(abs);
    }
  }
  return files.sort();
}

function isReactSpecifier(spec: string): boolean {
  return spec === 'react' || spec === 'react-dom' || spec.startsWith('react/') || spec.startsWith('react-dom/');
}

function isNodeSpecifier(spec: string): boolean {
  return spec.startsWith('node:') || NODE_BUILTINS.has(spec);
}

interface ScannedFile {
  imports: string[];
  exports: string[];
}

async function buildMetafile(moduleDir: string, files: string[]): Promise<Map<string, ScannedFile>> {
  const result = await build({
    absWorkingDir: moduleDir,
    entryPoints: files,
    bundle: false,
    write: false,
    metafile: true,
    format: 'esm',
    outdir: path.join(moduleDir, '.check-out'),
    outbase: moduleDir,
    logLevel: 'silent',
    tsconfigRaw: JSON.stringify({ compilerOptions: { verbatimModuleSyntax: true } }),
  });
  const scanned = new Map<string, ScannedFile>();
  for (const output of Object.values(result.metafile.outputs)) {
    if (output.entryPoint !== undefined) {
      scanned.set(path.resolve(moduleDir, output.entryPoint), { imports: output.imports.map((i) => i.path), exports: output.exports });
    }
  }
  return scanned;
}

// Lists the import specifiers and export names of source files using esbuild's own parser, so comments and
// strings are never mistaken for imports. verbatimModuleSyntax keeps unused imports that esbuild would
// otherwise drop from TypeScript files: an unused import is still a layout violation. One build covers all
// files; only when it fails are files built one by one, to name the ones that do not parse.
async function scanFiles(moduleDir: string, files: string[]): Promise<{ scanned: Map<string, ScannedFile>; failures: Map<string, string> }> {
  const failures = new Map<string, string>();
  if (files.length === 0) {
    return { scanned: new Map(), failures };
  }
  try {
    return { scanned: await buildMetafile(moduleDir, files), failures };
  } catch {
    const scanned = new Map<string, ScannedFile>();
    for (const file of files) {
      try {
        for (const [key, value] of await buildMetafile(moduleDir, [file])) {
          scanned.set(key, value);
        }
      } catch (err) {
        failures.set(file, getErrorMessage(err).split('\n').slice(0, 3).join(' '));
      }
    }
    return { scanned, failures };
  }
}

function srcFolderOf(moduleDir: string, absolute: string): SrcDir | undefined {
  const rel = toPosix(path.relative(path.join(moduleDir, 'src'), absolute));
  return SRC_DIRS.find((dir) => rel === dir || rel.startsWith(`${dir}/`));
}

// tsconfig.json allows comments and trailing commas. Removed outside the strings only: "@/*" holds a slash and a star that open nothing.
export function stripJsonComments(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const char = text[i] as string;
    const next = text[i + 1];
    if (char === '"') {
      let end = i + 1;
      while (end < text.length && text[end] !== '"') {
        end += text[end] === '\\' ? 2 : 1;
      }
      out += text.slice(i, end + 1);
      i = end + 1;
    } else if (char === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') {
        i += 1;
      }
    } else if (char === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end === -1 ? text.length : end + 2;
    } else {
      out += char;
      i += 1;
    }
  }
  // A comma before a closing bracket (outside strings, the strings having no such pattern worth keeping in a tsconfig).
  return out.replace(/,(\s*[}\]])/g, '$1');
}

interface PathAlias {
  prefix: string;
  suffix: string;
  // A pattern without "*" matches its specifier only, not every specifier that starts with it.
  exact: boolean;
  targets: string[];
}

function tsconfigAliases(moduleDir: string): PathAlias[] {
  const file = path.join(moduleDir, 'tsconfig.json');
  if (!fs.existsSync(file)) {
    return [];
  }
  let parsed: { compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> } };
  try {
    parsed = JSON.parse(stripJsonComments(fs.readFileSync(file, 'utf8')));
  } catch (err) {
    throw new Error(`Cannot read ${file} to follow its "paths" aliases in the layer checks (${getErrorMessage(err)}). Fix its syntax, or remove the "paths" option and use relative imports.`);
  }
  const base = path.resolve(moduleDir, parsed.compilerOptions?.baseUrl ?? '.');
  return Object.entries(parsed.compilerOptions?.paths ?? {}).map(([pattern, targets]) => alias(pattern, targets.map((target) => path.resolve(base, target))));
}

function alias(pattern: string, targets: string[]): PathAlias {
  const star = pattern.indexOf('*');
  return {
    prefix: star === -1 ? pattern : pattern.slice(0, star),
    suffix: star === -1 ? '' : pattern.slice(star + 1),
    exact: star === -1,
    targets,
  };
}

// The target of one entry of the "imports" map: a string, or a conditions object read in the order "source", then "default" (what `package`
// builds with; the "source" target is the one that exists in a module that does not emit). undefined for a target that is no path of the module.
function importsTarget(file: string, key: string, value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value)) {
    return importsTarget(file, key, value[0]);
  }
  if (typeof value === 'object' && value !== null) {
    const conditions = new Map(Object.entries(value));
    for (const name of ['source', 'default']) {
      if (conditions.has(name)) {
        return importsTarget(file, key, conditions.get(name));
      }
    }
    throw new Error(`Cannot follow "${key}" in the "imports" of ${file}: its conditions (${[...conditions.keys()].join(', ') || 'none'}) hold neither "source" nor "default". Add \`"source": "./src/<folder>/*.ts"\` (what \`package\` and the layer checks read) and a "default".`);
  }
  throw new Error(`Cannot follow "${key}" in the "imports" of ${file}: its value must be a string or an object of conditions ("source", "default"). Write \`"${key}": "./src/<folder>/*.ts"\`.`);
}

// The "imports" of the module's package.json (LAYOUT-6: "#folder/*.js"; esbuild, so `package`, follows them with the "source" condition).
function packageImportAliases(moduleDir: string): PathAlias[] {
  const file = path.join(moduleDir, 'package.json');
  if (!fs.existsSync(file)) {
    return [];
  }
  let parsed: { imports?: unknown };
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`Cannot read ${file} to follow its "imports" in the layer checks (${getErrorMessage(err)}). Fix its syntax.`);
  }
  if (parsed.imports === undefined) {
    return [];
  }
  if (typeof parsed.imports !== 'object' || parsed.imports === null || Array.isArray(parsed.imports)) {
    throw new Error(`The "imports" of ${file} must be an object: \`"imports": { "#commons/*.js": { "source": "./src/commons/*.ts", "default": "./dist/commons/*.js" } }\`.`);
  }
  const aliases: PathAlias[] = [];
  for (const [key, value] of Object.entries(parsed.imports)) {
    if (!key.startsWith('#')) {
      throw new Error(`The key "${key}" in the "imports" of ${file} must start with "#" (Node refuses it otherwise). Rename it, e.g. "#commons/*.js".`);
    }
    const target = importsTarget(file, key, value);
    // A target that is no relative path points at another package: no folder of the module.
    if (target !== undefined && target.startsWith('./')) {
      aliases.push(alias(key, [path.resolve(moduleDir, target)]));
    }
  }
  return aliases;
}

// The aliases of the module, tsconfig `compilerOptions.paths` and package.json `imports`: an import through one is a folder import like a relative
// one, and must not slip past the layer rules. Absolute target patterns; none when the module has neither.
function loadPathAliases(moduleDir: string): PathAlias[] {
  return [...tsconfigAliases(moduleDir), ...packageImportAliases(moduleDir)];
}

// The absolute path an aliased import points at, or undefined when the specifier is no alias of the module.
function aliasedPath(aliases: PathAlias[], spec: string): string | undefined {
  for (const alias of aliases) {
    const matches = alias.exact ? spec === alias.prefix : spec.startsWith(alias.prefix) && spec.endsWith(alias.suffix) && spec.length >= alias.prefix.length + alias.suffix.length;
    const first = alias.targets[0];
    if (matches && first !== undefined) {
      return first.replace('*', spec.slice(alias.prefix.length, spec.length - alias.suffix.length));
    }
  }
  return undefined;
}

function checkSourceFile(moduleDir: string, folder: SrcDir, abs: string, scanned: ScannedFile, issues: CheckIssue[]): void {
  const aliases = loadPathAliases(moduleDir);
  const rel = toPosix(path.relative(moduleDir, abs));

  for (const spec of scanned.imports) {
    if ((folder === 'backend' || folder === 'commons') && isReactSpecifier(spec)) {
      issues.push({
        file: rel,
        problem: `imports React ("${spec}"), which is not allowed in src/${folder}`,
        fix: 'Move the React code to src/dsl-components, or remove the import. Backend and commons code runs without React.',
      });
    }
    if (folder === 'commons' && isNodeSpecifier(spec)) {
      issues.push({
        file: rel,
        problem: `imports the Node builtin "${spec}", which is not allowed in src/commons (it is shared with the browser-side dsl-components)`,
        fix: 'Move the code that needs Node to src/backend, or remove the import.',
      });
    }
    if (folder === 'dsl-scenarios' && isNodeSpecifier(spec)) {
      issues.push({
        file: rel,
        problem: `imports the Node builtin "${spec}", which is not allowed in src/dsl-scenarios (it runs in the browser)`,
        fix: 'Keep the mock backend free of Node: plain objects and the browser APIs only. Shared types and data go through src/commons.',
      });
    }
    const pointsAt = spec.startsWith('.') ? path.resolve(path.dirname(abs), spec) : aliasedPath(aliases, spec);
    if (pointsAt !== undefined) {
      const target = srcFolderOf(moduleDir, pointsAt);
      if (target !== undefined && FORBIDDEN_FOLDER_IMPORTS[folder].includes(target)) {
        issues.push({
          file: rel,
          problem: `src/${folder} must not import from src/${target} ("${spec}")`,
          fix: `Move what both sides need to src/commons and import it from there.`,
        });
      }
    }
  }

  if (rel === DSL_SCENARIOS_ENTRY && !scanned.exports.includes('default')) {
    issues.push({
      file: rel,
      problem: 'the scenarios entry has no default export',
      fix: "Add `export default defineScenarios([...])` (defineScenarios comes from '@wadeck-app/app-core-sdk/scenarios'): app-core loads the default export.",
    });
  }

  if (rel === BACKEND_ENTRY && !scanned.exports.includes('default')) {
    issues.push({
      file: rel,
      problem: 'the backend entry has no default export',
      fix: 'Add `export default function (ctx) { ... }`: app-core calls it with the module context when the module loads.',
    });
  }
}

function checkRoot(moduleDir: string, issues: CheckIssue[]): void {
  for (const entry of fs.readdirSync(moduleDir, { withFileTypes: true })) {
    if (!isRootEntryAllowed(entry.name, entry.isDirectory())) {
      issues.push({
        file: entry.name,
        problem: `${entry.isDirectory() ? 'folder' : 'file'} "${entry.name}" is not allowed at the module root`,
        fix: entry.isDirectory()
          ? `Move the sources into src/{${SRC_DIRS.join(',')}}. Only src, ${OUTPUT_DIR}, node_modules and dot folders are allowed at the root.`
          : 'Remove it, or move it under src/. Allowed at the root: manifest.json, package.json, README*, LICENSE*, tsconfig*.json, *.config.* and dotfiles.',
      });
    }
  }
}

// Returns what was scanned in each code file (empty when src is missing), so later checks reuse it.
async function checkSrc(moduleDir: string, issues: CheckIssue[]): Promise<Map<string, ScannedFile>> {
  const codeFiles: Array<{ folder: SrcDir; abs: string }> = [];
  const srcDir = path.join(moduleDir, 'src');
  if (!fs.existsSync(srcDir) || !fs.statSync(srcDir).isDirectory()) {
    issues.push({ file: 'src', problem: 'the src folder is missing', fix: `Create src/ with the folders you need among ${SRC_DIRS.join(', ')}.` });
    return new Map();
  }

  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const rel = `src/${entry.name}`;
    // The old place of the response types of the http sources (now src/commons/dsl-types.ts): accepted until LEGACY_DSL_TYPES_UNTIL; the typed binding check asks to move it.
    if (!entry.isDirectory() && rel === LEGACY_DSL_TYPES_FILE && legacyDslTypesAccepted()) {
      continue;
    }
    if (!entry.isDirectory() && rel === LEGACY_DSL_TYPES_FILE) {
      issues.push({ file: rel, problem: `${LEGACY_DSL_TYPES_FILE} is no longer accepted since ${LEGACY_DSL_TYPES_UNTIL}`, fix: `Move it to ${DSL_TYPES_FILE} (it re-exports the types the backend routes declare) and fix its relative paths.` });
    } else if (!entry.isDirectory() && isMarkdownDoc(entry.name)) {
      continue;
    } else if (!entry.isDirectory()) {
      issues.push({ file: rel, problem: 'files are not allowed directly under src', fix: `Move it into one of src/${SRC_DIRS.join(', src/')}.` });
    } else if (!(SRC_DIRS as readonly string[]).includes(entry.name)) {
      issues.push({
        file: rel,
        problem: `"${entry.name}" is not a known source folder`,
        fix: `Use only ${SRC_DIRS.join(', ')} under src (shared code goes to src/commons).`,
      });
    }
  }

  for (const folder of SRC_DIRS) {
    const folderDir = path.join(srcDir, folder);
    if (!fs.existsSync(folderDir) || !fs.statSync(folderDir).isDirectory()) {
      continue;
    }
    for (const abs of listFiles(folderDir)) {
      const rel = toPosix(path.relative(moduleDir, abs));
      const ext = path.extname(abs).toLowerCase();
      if (isMarkdownDoc(path.basename(abs))) {
        continue;
      }
      if (folder === 'dsl-views' && !VIEW_EXTENSIONS.has(ext)) {
        issues.push({ file: rel, problem: `only .yaml, .yml and .json files are allowed in src/dsl-views, got "${ext || '(no extension)'}"`, fix: 'Move code to src/dsl-components (React) or src/backend, or delete the file.' });
        continue;
      }
      if (folder !== 'dsl-components' && folder !== 'dsl-forks' && folder !== 'dsl-views' && JSX_EXTENSION.test(abs)) {
        issues.push({ file: rel, problem: `${ext} files are only allowed in src/dsl-components and src/dsl-forks`, fix: 'Move the component to src/dsl-components, or rename the file to .ts/.js if it has no JSX.' });
      }
      if (folder !== 'dsl-views' && CODE_EXTENSION.test(abs)) {
        codeFiles.push({ folder, abs });
      }
    }
  }

  const { scanned, failures } = await scanFiles(
    moduleDir,
    codeFiles.map((f) => f.abs),
  );
  for (const { folder, abs } of codeFiles) {
    const result = scanned.get(abs);
    if (result !== undefined) {
      checkSourceFile(moduleDir, folder, abs, result, issues);
    } else {
      issues.push({
        file: toPosix(path.relative(moduleDir, abs)),
        problem: `cannot be parsed: ${failures.get(abs) ?? 'unknown error'}`,
        fix: 'Fix the syntax error; the file cannot be bundled.',
      });
    }
  }

  if (!fs.existsSync(path.join(moduleDir, BACKEND_ENTRY))) {
    issues.push({
      file: BACKEND_ENTRY,
      problem: 'the backend entry is missing (the backend entry is always src/backend/index.ts)',
      fix: 'Create it with `export default function (ctx) { ... }`.',
    });
  }
  return scanned;
}

function checkViewFile(moduleDir: string, viewValue: string, index: number, seen: Set<string>, issues: CheckIssue[], viewCheck: ViewCheckContext, notes: string[], own: OwnComponents | undefined, deps: DependencyKeys): void {
  const abs = path.resolve(moduleDir, viewValue);
  const rel = toPosix(path.relative(moduleDir, abs));
  if (seen.has(abs)) {
    return;
  }
  seen.add(abs);
  const insideViews = toPosix(path.relative(path.join(moduleDir, VIEWS_DIR), abs));
  if (insideViews.startsWith('..') || path.isAbsolute(insideViews)) {
    issues.push({
      file: rel,
      problem: `extensionPoints[${index}].view.value "${viewValue}" is not inside ${VIEWS_DIR}`,
      fix: `Move the view file to ${VIEWS_DIR}/ and reference it as "./${VIEWS_DIR}/<file>.yaml".`,
    });
    return;
  }
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    issues.push({
      file: rel,
      problem: `referenced by manifest.json (extensionPoints[${index}]) but does not exist`,
      fix: `Create ${rel}, or fix the path in manifest.json.`,
    });
    return;
  }
  try {
    const parsed = parseYaml(fs.readFileSync(abs, 'utf8'));
    if (!isRecord(parsed)) {
      issues.push({ file: rel, problem: 'a view must be a YAML/JSON object (with a $type), got something else', fix: 'Start the file with `$type: <Component>`.' });
    } else {
      for (const found of viewProblems(parsed, viewCheck, own, notes, { ...deps, view: rel })) {
        issues.push({ file: rel, ...found });
      }
    }
  } catch (err) {
    issues.push({ file: rel, problem: `is not valid YAML: ${(err as Error).message.split('\n')[0]}`, fix: 'Fix the YAML syntax.' });
  }
}

function checkManifest(moduleDir: string, issues: CheckIssue[], warnings: string[], viewCheck: ViewCheckContext, generated: OwnKeysResult | undefined, links: Links): SourceManifest | undefined {
  const result = validateSourceManifestFile(path.join(moduleDir, 'manifest.json'));
  if (!result.ok) {
    issues.push({
      file: 'manifest.json',
      problem: result.reason,
      fix: 'The source manifest holds only id, extensionPoints, dslLib.shared, fonts, requires, optionalRequires, expose and lifecycle. `package` writes version, backendEntryPath and dslLib.entry/css into dist-module/manifest.json.',
    });
    return undefined;
  }
  const manifest = result.manifest;
  warnings.push(...result.warnings);

  const componentsDir = path.join(moduleDir, 'src', 'dsl-components');
  const hasComponents = fs.existsSync(componentsDir) && listFiles(componentsDir).length > 0;
  let own: OwnComponents | undefined;
  if (hasComponents) {
    // The keys of the module's own components are computed (ownKeys.ts): never missing, never stale. What stops them from being computed stops the module.
    if (generated !== undefined && !generated.ok) {
      issues.push({ file: 'src/dsl-components', problem: generated.problem, fix: generated.fix });
    }
    if (generated?.ok === true) {
      const stale = committedKeysProblem(moduleDir, generated.manifest);
      if (stale !== undefined) {
        issues.push({ file: 'src/dsl-components/known-keys.json', problem: stale.problem, fix: stale.fix });
      }
    }
    try {
      const keys = loadOwnKeys(moduleDir, manifest.id, generated?.ok === true ? generated.manifest : {});
      own = { id: manifest.id, ...(keys === undefined ? {} : { keys: keys.manifest }) };
    } catch (err) {
      own = { id: manifest.id };
      issues.push({ file: 'src/dsl-components', problem: (err as Error).message, fix: 'Regenerate it with the generate-entries script of the lib (generateKnownKeysManifest of @wadeck-app/dsl-renderer) and commit it.' });
    }
  }
  const deps: DependencyKeys = {
    ownId: manifest.id,
    requires: Object.keys(manifest.requires ?? {}),
    optionalRequires: Object.keys(manifest.optionalRequires ?? {}),
    load: dependencyLoader(moduleDir, links),
  };
  const seen = new Set<string>();
  manifest.extensionPoints.forEach((ep, index) => {
    if (ep.view.type === 'path') {
      checkViewFile(moduleDir, String(ep.view.value), index, seen, issues, viewCheck, warnings, own, deps);
    } else if (isRecord(ep.view.value)) {
      for (const found of viewProblems(ep.view.value, viewCheck, own, warnings, { ...deps, view: `manifest.json extensionPoints[${index}] (inline view)` })) {
        issues.push({ file: 'manifest.json', problem: `extensionPoints[${index}] (inline view): ${found.problem}`, fix: found.fix });
      }
    }
  });
  if (manifest.dslLib !== undefined && !fs.existsSync(path.join(moduleDir, DSL_COMPONENTS_ENTRY))) {
    issues.push({
      file: DSL_COMPONENTS_ENTRY,
      problem: 'manifest.json declares dslLib but the dsl-components entry is missing',
      fix: `Create ${DSL_COMPONENTS_ENTRY} default-exporting the ComponentRegistryEntry[], or remove dslLib from manifest.json.`,
    });
  }
  const scenariosDir = path.join(moduleDir, 'src', 'dsl-scenarios');
  if (fs.existsSync(scenariosDir) && listFiles(scenariosDir).length > 0 && !fs.existsSync(path.join(moduleDir, DSL_SCENARIOS_ENTRY))) {
    issues.push({
      file: DSL_SCENARIOS_ENTRY,
      problem: 'src/dsl-scenarios has files but its entry is missing, so they would not be packaged',
      fix: `Create ${DSL_SCENARIOS_ENTRY} default-exporting defineScenarios([...]) (from '@wadeck-app/app-core-sdk/scenarios'), or delete src/dsl-scenarios.`,
    });
  }
  if (manifest.dslLib === undefined && hasComponents) {
    issues.push({
      file: 'manifest.json',
      problem: 'src/dsl-components has files but manifest.json has no dslLib, so they would not be packaged',
      fix: 'Add `"dslLib": { "shared": { "react": "^19" } }` (the shared singleton ranges the components were built for), or delete src/dsl-components.',
    });
  }
  return manifest;
}

function checkPublishing(moduleDir: string, issues: CheckIssue[]): void {
  const gitignore = path.join(moduleDir, '.gitignore');
  if (!fs.existsSync(gitignore)) {
    issues.push({ file: '.gitignore', problem: `missing; ${OUTPUT_DIR} must be gitignored`, fix: `Create .gitignore containing the line "${OUTPUT_DIR}".` });
  } else {
    const lines = fs.readFileSync(gitignore, 'utf8').split(/\r?\n/).map((l) => l.trim());
    if (!lines.some((line) => /^\/?dist-module\/?$/.test(line))) {
      issues.push({ file: '.gitignore', problem: `does not ignore ${OUTPUT_DIR}, which is generated`, fix: `Add the line "${OUTPUT_DIR}" to .gitignore.` });
    }
  }

  const packageJson = path.join(moduleDir, 'package.json');
  if (!fs.existsSync(packageJson)) {
    return;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(packageJson, 'utf8'));
  } catch (err) {
    issues.push({ file: 'package.json', problem: `is not valid JSON: ${(err as Error).message}`, fix: 'Fix the JSON syntax.' });
    return;
  }
  const files = typeof parsed === 'object' && parsed !== null ? (parsed as { files?: unknown }).files : undefined;
  if (!Array.isArray(files) || files.length !== 1 || files[0] !== OUTPUT_DIR) {
    issues.push({
      file: 'package.json',
      problem: `"files" is ${JSON.stringify(files)}, but only ${OUTPUT_DIR} may be published`,
      fix: `Set "files": ["${OUTPUT_DIR}"] in package.json.`,
    });
  }
}

const HOOK_NAMES = ['teardown', 'migrate'] as const;
const BACKEND_SOURCE_DIR = 'src/backend';

// Lifecycle hooks (decision 84): each is a code file under src/backend whose default export is the function.
function checkLifecycle(moduleDir: string, manifest: SourceManifest, scanned: Map<string, ScannedFile>, issues: CheckIssue[]): void {
  for (const hook of HOOK_NAMES) {
    const declared = manifest.lifecycle?.[hook];
    if (declared === undefined) {
      continue;
    }
    const abs = path.resolve(moduleDir, declared);
    const rel = toPosix(path.relative(moduleDir, abs));
    const insideBackend = toPosix(path.relative(path.join(moduleDir, BACKEND_SOURCE_DIR), abs));
    if (insideBackend.startsWith('..') || path.isAbsolute(insideBackend) || !CODE_EXTENSION.test(abs) || JSX_EXTENSION.test(abs)) {
      issues.push({
        file: 'manifest.json',
        problem: `lifecycle.${hook} "${declared}" must be a .ts or .js file inside ${BACKEND_SOURCE_DIR}`,
        fix: `Move the hook to ${BACKEND_SOURCE_DIR}/${hook}.ts and set "lifecycle": { "${hook}": "./${BACKEND_SOURCE_DIR}/${hook}.ts" }.`,
      });
      continue;
    }
    if (rel === BACKEND_ENTRY) {
      issues.push({
        file: 'manifest.json',
        problem: `lifecycle.${hook} points at the backend entry ${BACKEND_ENTRY}, whose default export is the setup function`,
        fix: `Put the ${hook} hook in its own file, e.g. ${BACKEND_SOURCE_DIR}/${hook}.ts.`,
      });
      continue;
    }
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      issues.push({
        file: rel,
        problem: `referenced by manifest.json (lifecycle.${hook}) but does not exist`,
        fix: `Create ${rel} with \`export default async function (ctx) { ... }\`, or remove lifecycle.${hook} from manifest.json.`,
      });
      continue;
    }
    // A file that does not parse is already reported by checkSrc.
    const exportedNames = scanned.get(abs)?.exports;
    if (exportedNames !== undefined && !exportedNames.includes('default')) {
      issues.push({
        file: rel,
        problem: `the ${hook} hook has no default export`,
        fix: 'Add `export default async function (ctx) { ... }`: app-core calls it with { id, version, previousVersion, dataDir }.',
      });
    }
  }
}

const TYPES_SOURCE_DIR = 'src/commons';
const RELATIVE_TYPE_IMPORT = /\b(?:from|import)\s*\(?\s*['"]\.{1,2}\//;

// The types file is copied alone to dist-module/types/index.d.ts and consumed as types only: any emitted
// code means a runtime value (const, function, class, enum, value import) that would never exist there.
async function checkExposedTypes(moduleDir: string, manifest: SourceManifest, issues: CheckIssue[]): Promise<void> {
  const declared = manifest.expose?.types;
  if (declared === undefined) {
    return;
  }
  const abs = path.resolve(moduleDir, declared);
  const rel = toPosix(path.relative(moduleDir, abs));
  const insideCommons = toPosix(path.relative(path.join(moduleDir, TYPES_SOURCE_DIR), abs));
  if (insideCommons.startsWith('..') || path.isAbsolute(insideCommons) || !/\.ts$/.test(abs)) {
    issues.push({
      file: 'manifest.json',
      problem: `expose.types "${declared}" must be a .ts or .d.ts file inside ${TYPES_SOURCE_DIR}`,
      fix: `Move the types to ${TYPES_SOURCE_DIR}/types.ts and set "expose": { "types": "./${TYPES_SOURCE_DIR}/types.ts" }.`,
    });
    return;
  }
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    issues.push({ file: rel, problem: `referenced by manifest.json (expose.types) but does not exist`, fix: `Create ${rel} with the exported types, or remove expose.types from manifest.json.` });
    return;
  }

  const source = fs.readFileSync(abs, 'utf8');
  try {
    const { code } = await transform(source, {
      loader: 'ts',
      format: 'esm',
      sourcefile: rel,
      logLevel: 'silent',
      // Keeps value imports (only `import type` is erased), so a runtime dependency is not mistaken for a type.
      tsconfigRaw: JSON.stringify({ compilerOptions: { verbatimModuleSyntax: true } }),
    });
    const runtime = code.replace(/^\s*export\s*\{\s*\}\s*;?\s*$/gm, '').trim();
    if (runtime !== '') {
      issues.push({
        file: rel,
        problem: `contains runtime code, but expose.types must hold types only (it is published as a .d.ts); it compiles to: ${runtime.split('\n')[0]}`,
        fix: 'Keep only interface/type declarations and `import type`. Move values (const, function, class, enum) to src/backend or src/commons and export only their types.',
      });
    }
  } catch (err) {
    issues.push({ file: rel, problem: `cannot be parsed: ${getErrorMessage(err).split('\n').slice(0, 3).join(' ')}`, fix: 'Fix the syntax error.' });
    return;
  }
  if (RELATIVE_TYPE_IMPORT.test(source)) {
    issues.push({
      file: rel,
      problem: 'has a relative import of another file, but the types file is copied alone to dist-module/types/index.d.ts, so the import would not resolve there',
      fix: 'Put every exposed type in this one file, or import from an installed package instead of a relative path.',
    });
  }

  const packageJson = path.join(moduleDir, 'package.json');
  if (!fs.existsSync(packageJson)) {
    issues.push({ file: 'package.json', problem: 'is missing, but expose.types needs its exports["./types"]', fix: `Create package.json with "exports": { "./types": { "types": "./${OUTPUT_DIR}/${TYPES_OUTPUT}" } }.` });
    return;
  }
  let exportsField: unknown;
  try {
    exportsField = (JSON.parse(fs.readFileSync(packageJson, 'utf8')) as { exports?: unknown }).exports;
  } catch {
    // Invalid JSON is already reported by checkPublishing.
    return;
  }
  const typesExport = typeof exportsField === 'object' && exportsField !== null ? (exportsField as { './types'?: unknown })['./types'] : undefined;
  const typesPath = typeof typesExport === 'object' && typesExport !== null ? (typesExport as { types?: unknown }).types : undefined;
  if (typesPath !== `./${OUTPUT_DIR}/${TYPES_OUTPUT}`) {
    issues.push({
      file: 'package.json',
      problem: `exports["./types"].types is ${JSON.stringify(typesPath)}, but expose.types is published as ./${OUTPUT_DIR}/${TYPES_OUTPUT}`,
      fix: `Set "exports": { "./types": { "types": "./${OUTPUT_DIR}/${TYPES_OUTPUT}" } } in package.json, so contributors can import the types.`,
    });
  }
}

// The root $type of the view of an extension point, read the same way the server reads it at load.
function viewRootType(moduleDir: string, view: SourceManifest['extensionPoints'][number]['view']): { file: string | undefined; rootType: string | undefined } {
  if (view.type === 'inline') {
    return { file: undefined, rootType: rootTypeOf(view.value) };
  }
  const abs = path.resolve(moduleDir, String(view.value));
  const file = toPosix(path.relative(moduleDir, abs));
  try {
    return { file, rootType: rootTypeOf(parseYaml(fs.readFileSync(abs, 'utf8'))) };
  } catch {
    // A missing or invalid view file is reported by checkViewFile; no root type to compare here.
    return { file, rootType: undefined };
  }
}

// requires + contributions to custom slots (decision 82), against the provider found among the dependencies. Returns the
// warnings: an optional provider that cannot be found is not an error, what contributes to it is just not validated.
function checkContributions(moduleDir: string, manifest: SourceManifest, links: Links, issues: CheckIssue[]): string[] {
  const views = manifest.extensionPoints.map((ep) => viewRootType(moduleDir, ep.view));
  const input = {
    moduleId: manifest.id,
    requires: manifest.requires,
    optionalRequires: manifest.optionalRequires,
    contributions: manifest.extensionPoints.map((ep, index) => ({ index, slot: ep.slot, rootType: views[index]?.rootType })),
    tabs: tabContributionsOf(manifest.extensionPoints),
    selfExpose: manifest.expose,
    lookup: (providerId: string) => findProvider(moduleDir, providerId, links),
    mode: 'package' as const,
  };
  for (const problem of validateContributions(input)) {
    const viewFile = problem.about === 'view' && problem.extensionPointIndex !== undefined ? views[problem.extensionPointIndex]?.file : undefined;
    issues.push({ file: viewFile ?? 'manifest.json', problem: problem.problem, fix: problem.fix });
  }
  // An optional provider that is there is held to the same contract as a required one (this is the strict gate; at run time the
  // same finding only makes the contribution inactive). One that is not found is one warning, however many contributions it has.
  const absent = new Map<string, string>();
  for (const [index, why] of evaluateOptionalContributions(input).inactive) {
    if (why.kind === 'absent') {
      absent.set(why.providerId ?? '?', why.reason);
      continue;
    }
    const viewFile = why.about === 'view' ? views[index]?.file : undefined;
    issues.push({ file: viewFile ?? 'manifest.json', problem: why.reason, fix: why.fix ?? 'Fix the contribution, or the optionalRequires range.' });
  }
  return [...absent].map(
    ([id, reason]) => `${reason}. The contributions to it are not validated here; at run time they are used only while ${id} is loaded. To validate them, install the provider, or pass --link ${id}=<folder of the provider>.`,
  );
}

// Checks a module folder against the layout rules (decision 81) and its source manifest. Collects every
// problem instead of stopping at the first, so one run shows the whole to-do list.
// The dsl-renderer rules about the components of the module, as its .violations/config.ts sets them: error fails the module, anything else is
// a line of the warnings (rule, severity, files with their counts) and never stops it.
// The one softening: findings of the ratcheted rule of a module with a baseline, while their count is at or under it (ratchetCheck.ts).
async function checkComponentRules(moduleDir: string, issues: CheckIssue[], moduleId: string | undefined, today: Date): Promise<{ warnings: string[]; ratcheted?: Record<string, number> }> {
  const result = await moduleViolations(moduleDir);
  const ratchet = applyRatchet(
    result.violations.filter((found) => found.severity === 'error'),
    moduleId,
    today,
  );
  const errors = ratchet.blocking;
  for (const line of ratchet.overBaseline) {
    issues.push({ file: 'src/dsl-components', problem: `ratchet: ${line}`, fix: 'The module may keep its findings of that rule only up to the baseline, and it only goes down: fix the new ones first (native controls: use dsl-ui components or a @fork block; missing stories: write them). The findings are listed below.' });
  }
  // Rules that could not run are a failure, never a warning: a module cannot ship without them by lacking the renderer that carries them.
  for (const line of result.notRun) {
    issues.push({ file: 'package.json', problem: line, fix: 'Install a recent @wadeck-app/dsl-renderer in the module (npm install @wadeck-app/dsl-renderer@latest) so check can run the component rules, then run check again.' });
  }
  // A config that tries to lower a layer rule is refused by name, whatever the module holds.
  for (const line of result.ignored) {
    const file = line.split(' sets ')[0] ?? VIOLATIONS_CONFIG;
    issues.push({
      file: path.isAbsolute(file) ? path.relative(moduleDir, file).replace(/\\/g, '/') : file,
      problem: line,
      fix: 'Remove that setting from the config: the dsl-renderer rules about the components (no-styling-in-business, fork-contract, no-duplicate-of-dsl-ui and the ones added since) always fail `check` and `package`. Fix the findings instead: move markup to src/dsl-components/forks/ with a @fork block, or use the dsl-ui component.',
    });
  }
  for (const found of errors) {
    issues.push({
      file: found.file,
      problem: `${found.rule} at line ${found.line}: ${found.message}`,
      fix: 'Fix it as the message says. Keep the component a business one (no markup, no className), or move it to src/dsl-components/forks/ and justify it with a @fork block (@upstream, @lacks, @considered). A config cannot lower these rules.',
    });
  }
  const others = result.violations.filter((found) => found.severity !== 'error');
  return { warnings: [...result.problems, ...ratchet.warnings, ...summariseViolations(others).map((line) => `violations: ${line}`)], ...(ratchet.ratcheted === undefined ? {} : { ratcheted: ratchet.ratcheted }) };
}

export async function checkModule(moduleDirArg: string, options: CheckOptions = {}): Promise<CheckResult> {
  // esbuild's absWorkingDir must be absolute, and "check ." is the usual way to call this.
  const moduleDir = path.resolve(moduleDirArg);
  const issues: CheckIssue[] = [];
  if (!fs.existsSync(moduleDir) || !fs.statSync(moduleDir).isDirectory()) {
    return {
      issues: [{ file: '.', problem: `module folder ${moduleDir} does not exist or is not a folder`, fix: 'Pass the folder that contains manifest.json.' }],
      warnings: [],
    };
  }
  checkRoot(moduleDir, issues);
  const scanned = await checkSrc(moduleDir, issues);
  const manifestWarnings: string[] = [];
  const baseViewCheck = options.viewCheck ?? loadViewCheckContext();
  // The icons of the views are judged by the names of the dsl-ui installed in the module; when they cannot be read the check says so.
  const viewCheck: ViewCheckContext = { ...baseViewCheck, icons: baseViewCheck.icons ?? (await loadIconCheck(moduleDir)) };
  const componentsDir = path.join(moduleDir, 'src', 'dsl-components');
  const generated = fs.existsSync(componentsDir) && listFiles(componentsDir).length > 0 ? await generateOwnKeys(moduleDir) : undefined;
  const manifest = checkManifest(moduleDir, issues, manifestWarnings, viewCheck, generated, options.links ?? {});
  // Said once, however many views write an icon.
  manifestWarnings.splice(0, manifestWarnings.length, ...new Set(manifestWarnings));
  // The components of the module run on the shell's dsl-ui: a newer one in the module is a crash on the page, found here instead.
  const dslUi = checkDslUiVersion(moduleDir, viewCheck.dslUi, viewCheck.buildInfoFile);
  issues.push(...dslUi.issues);
  manifestWarnings.push(...dslUi.warnings);
  // ... and so is a name they import that the shell's copy does not export.
  const imports = checkDslUiImports(moduleDir, viewCheck.dslUiExports);
  issues.push(...imports.issues);
  manifestWarnings.push(...imports.warnings);
  // A sheet that no component needs is shipped for nothing.
  const unusedSheet = unusedStylesheetWarning(moduleDir);
  if (unusedSheet !== undefined) {
    manifestWarnings.push(unusedSheet);
  }
  checkPublishing(moduleDir, issues);
  const componentRules = await checkComponentRules(moduleDir, issues, manifest?.id, options.today ?? new Date());
  manifestWarnings.push(...componentRules.warnings);
  let warnings: string[] = manifestWarnings;
  if (manifest !== undefined) {
    checkLifecycle(moduleDir, manifest, scanned, issues);
    await checkExposedTypes(moduleDir, manifest, issues);
    manifestWarnings.push(...(await bindingWarnings(moduleDir, manifest, viewCheck)));
    warnings = [...manifestWarnings, ...checkContributions(moduleDir, manifest, options.links ?? {}, issues)];
  }
  return { issues, warnings, manifest, ...(componentRules.ratcheted === undefined ? {} : { ratcheted: componentRules.ratcheted }) };
}

// The typed binding check (dsl-renderer buildPageTypesFile) on the views the manifest points at. A warning until BINDING_CHECK_ERRORS_FROM, an error after.
async function bindingWarnings(moduleDir: string, manifest: { id: string; extensionPoints: { slot: string; view: { type: string; value: unknown } }[] }, viewCheck: ViewCheckContext): Promise<string[]> {
  // A view contributed to a slot of a module's page (`<module>:<name>`, not its menu) reads the $sources of that host page, declared in another module: not judgeable here.
  const isContribution = (slot: string): boolean => splitCustomSlot(slot) !== undefined && menuSlotProvider(slot) === undefined;
  const contributed = manifest.extensionPoints
    .filter((ep) => ep.view.type === 'path' && isContribution(ep.slot))
    .map((ep) => `typed binding check, not judged: ${String(ep.view.value)} is contributed to the slot "${ep.slot}": its $sources are the sources of the host page, declared in the module that owns the slot.`);
  const files = [
    ...new Set(
      manifest.extensionPoints
        .filter((ep) => ep.view.type === 'path' && !isContribution(ep.slot))
        .map((ep) => path.resolve(moduleDir, String(ep.view.value)))
        .filter((abs) => fs.existsSync(abs) && fs.statSync(abs).isFile()),
    ),
  ];
  if (files.length === 0) {
    return contributed;
  }
  if (viewCheck.componentTypes === undefined) {
    return [`typed binding check not run: the shell bundled with this CLI has no componentTypes in its build-info.json. Rebuild the CLI ("npm run build:full" in app-core) or update it.`];
  }
  const found = await checkTypedBindings(moduleDir, files, viewCheck.componentTypes, { id: manifest.id });
  const grace = `a warning until ${BINDING_CHECK_ERRORS_FROM}, then an error`;
  return [...contributed, ...explainOlderDslUi(moduleDir, found.problems, viewCheck.dslUi).map((p) => `typed binding check (${grace}): ${p}`), ...found.unchecked.map((u) => `typed binding check, not judged: ${u}`)];
}

// The types of the shell's components point at files of the shell's dsl-ui: with an older one in the module they are not found (TS2307), once per
// component. Said once, with what to install. Any other finding is kept as it is.
export function explainOlderDslUi(moduleDir: string, problems: string[], shellDslUi: string | undefined): string[] {
  const missing = problems.filter((p) => p.includes('TS2307') && p.includes('@wadeck-app/dsl-ui/'));
  const installed = missing.length === 0 ? undefined : installedDslUiVersion(moduleDir);
  if (shellDslUi === undefined || installed === undefined || (compareDslVersions(installed.version, shellDslUi) ?? 0) >= 0) {
    return problems;
  }
  return [
    `the @wadeck-app/dsl-ui of the module (${installed.version}) is older than the shell's (${shellDslUi}): the types of ${missing.length} binding(s) are not found (tsc TS2307). Fix: npm install @wadeck-app/dsl-ui@${shellDslUi}`,
    ...problems.filter((p) => !missing.includes(p)),
  ];
}

export function formatCheckIssues(moduleDir: string, issues: CheckIssue[]): string {
  const lines = issues.flatMap((issue) => [`  - ${issue.file}: ${issue.problem}`, `    Fix: ${issue.fix}`]);
  return [`Module check failed for ${moduleDir}: ${issues.length} problem(s)`, ...lines].join('\n');
}
