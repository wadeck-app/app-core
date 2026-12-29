import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findUnknownKeys, type DslKeysManifest } from '@wadeck-app/dsl-renderer/build/unknownKeys';
import { findUnknownIcons } from '@wadeck-app/dsl-renderer/build/unknownIcons';
import knownKeys from '@wadeck-app/dsl-ui/known-keys.json' with { type: 'json' };
import type { IconCheck } from './iconNames.js';
import { findInPublic } from '#common/bundledPublic.js';
import { OUTPUT_DIR } from '#common/outputDir.js';
import { typesByModule, type DependencyKeys } from '#providers/providerKeys.js';
// The same descriptors the shell runs (one source: the SDK's host-types subpath).
import { GET_ACTION, HTTP_ACTION, HTTP_SOURCE_KEYS, NAVIGATE_ACTION, SSE_SOURCE_KEYS, httpSourceTypeOf, sseSourceTypeOf, validateHttpSource, validateSseSource } from '@wadeck-app/app-core-sdk/host-types';

// What `check` compiles the views of a module against: the known keys of dsl-ui's components (bundled with this CLI, so it is the dsl-ui of the shell
// this CLI serves) and the host contexts that shell provides (`providedContexts` of its build-info.json).
export interface ViewCheckContext {
  providedContexts: string[];
  // The dsl-ui version of that shell (`dslUi` of its build-info.json): a module built with a newer one is refused (see dslVersion.ts).
  dslUi?: string;
  // The build-info.json this context was read from: which copy of app-core-cli ran (a global install and a copy in a project's node_modules differ).
  buildInfoFile?: string;
  // Every name the dsl-ui of that shell exports (`dslUiExports` of its build-info.json); absent when the shell was built before it was written.
  dslUiExports?: string[];
  // The props type of each dsl-ui component of that shell (`componentTypes` of its build-info.json, see componentTypes.ts); absent when the shell was built before it was written.
  componentTypes?: Record<string, string>;
  // The icon names of the dsl-ui installed in the module, or why they could not be read (see loadIconCheck): in that case the icon props are not
  // judged, and a view that writes one says so.
  icons?: string | IconCheck;
}

export interface ViewProblem {
  problem: string;
  fix: string;
}

const MANIFEST = knownKeys as unknown as DslKeysManifest;

// Warnings of the compiler that still stop a module: a context the shell lacks, and "nobody told the compiler what the shell provides" (this
// CLI always does, so seeing it means a bug here; it must not pass silently). Compared as text: the second code exists from dsl-ui 404.
const BLOCKING_WARNINGS: ReadonlySet<string> = new Set(['missing-host-context', 'host-contexts-unchecked']);

// Where the build-info.json of the bundled shell is: next to the bundle (`dist/public`), or, when this runs from the sources (tests), in the
// `dist/public` of the package. Neither found is an error that says what to build, never a silent "nothing provided" or "everything provided".
export function loadViewCheckContext(from: string = path.dirname(fileURLToPath(import.meta.url))): ViewCheckContext {
  const { file, candidates } = findInPublic(from, 'build-info.json');
  if (file === undefined) {
    throw new Error(`The build-info.json of the bundled shell was not found (looked in ${candidates.join(' and ')}), so the views cannot be checked against the host contexts it provides. Build the CLI ("npm run build:full" in app-core) or reinstall it.`);
  }
  const info = JSON.parse(fs.readFileSync(file, 'utf8')) as { providedContexts?: unknown; dslUi?: unknown; dslUiExports?: unknown; componentTypes?: unknown };
  if (!Array.isArray(info.providedContexts) || !info.providedContexts.every((name) => typeof name === 'string')) {
    throw new Error(`${file} has no "providedContexts" list (the shell was built before it was written): rebuild the CLI ("npm run build:full" in app-core).`);
  }
  if (typeof info.dslUi !== 'string') {
    throw new Error(`${file} has no "dslUi" version (the shell was built before it was written): rebuild the CLI ("npm run build:full" in app-core).`);
  }
  const exports = Array.isArray(info.dslUiExports) && info.dslUiExports.every((name) => typeof name === 'string') ? (info.dslUiExports as string[]) : undefined;
  const componentTypes =
    typeof info.componentTypes === 'object' && info.componentTypes !== null && !Array.isArray(info.componentTypes) && Object.values(info.componentTypes).every((value) => typeof value === 'string')
      ? (info.componentTypes as Record<string, string>)
      : undefined;
  return { providedContexts: info.providedContexts, dslUi: info.dslUi, buildInfoFile: file, ...(exports === undefined ? {} : { dslUiExports: exports }), ...(componentTypes === undefined ? {} : { componentTypes }) };
}

// The components a module brings. With their known keys (`keys`, the file its lib commits, names "<id>:<Name>") they are judged like the ones of
// dsl-ui; without, their types cannot be told from a typo, so unknown types are left alone.
export interface OwnComponents {
  id: string;
  keys?: DslKeysManifest;
}

// A plain object: neither null nor an array.
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// A view that writes an icon name (not an expression) in an icon prop of the manifest.
function writesIcon(value: unknown, manifest: DslKeysManifest): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => writesIcon(item, manifest));
  }
  if (!isRecord(value)) {
    return false;
  }
  const record = value;
  const type = record['$type'];
  const iconProps = typeof type === 'string' ? (manifest[type]?.iconProps ?? []) : [];
  const writtenHere = iconProps.some((prop) => {
    const written = record[prop];
    return typeof written === 'string' && written !== '' && !written.startsWith('$');
  });
  return writtenHere || Object.values(record).some((child) => writesIcon(child, manifest));
}

// Findings of the DSL compiler for one parsed view that stop a module from shipping: every error, and the two warnings that mean a context
// is missing or was not checked (`missing-host-context`, `host-contexts-unchecked`). Types of other modules ("<module>:<Name>") are judged with the
// keys their provider packaged (`deps`); the ones that cannot be are reported (never skipped silently): an error for an undeclared module or a `requires`
// one, a note for an `optionalRequires` one. Without `deps` they are left alone.
// `notes` receives what check cannot judge for this view (the icon names could not be read, types left unchecked): warnings, not problems.
export function viewProblems(doc: Record<string, unknown>, context: ViewCheckContext, own?: OwnComponents, notes?: string[], deps?: DependencyKeys): ViewProblem[] {
  const providerKeys: Record<string, DslKeysManifest> = {};
  const unchecked: ViewProblem[] = [];
  // The providers whose keys were loaded: their types are judged even when the file holds no component (then any name is a typo).
  const judged = new Set<string>();
  if (deps !== undefined) {
    const where = deps.view === undefined ? 'a view' : deps.view;
    for (const [id, types] of typesByModule(doc)) {
      const list = types.join(', ');
      if (id === deps.ownId) {
        if (own?.keys === undefined) {
          notes?.push(`${where}: the types of this module's own components (${list}) are not checked: it has no components with known keys.`);
        }
        continue;
      }
      const required = deps.requires.includes(id);
      if (!required && !deps.optionalRequires.includes(id)) {
        unchecked.push({ problem: `${where}: ${list} come from module "${id}", which this module does not declare`, fix: `Declare "${id}" in "requires" or "optionalRequires" of manifest.json (and fix the type if it is a typo).` });
        continue;
      }
      const loaded = deps.load(id);
      if (loaded.ok) {
        Object.assign(providerKeys, loaded.keys);
        judged.add(id);
      } else if (required) {
        unchecked.push({
          problem: `${where}: ${list} cannot be checked, the known keys of required module "${id}" are not available: ${loaded.why}`,
          fix: `Build "${id}" (its ${OUTPUT_DIR}/dsl-lib/known-keys.json must exist), install it as a dependency, or point at its folder with --link ${id}=<path>; then run check again.`,
        });
      } else {
        notes?.push(`${where}: ${list} are not checked (optional module "${id}", its known keys are not available: ${loaded.why}). Build it, install it, or pass --link ${id}=<path> to judge them.`);
      }
    }
  }
  const manifest = own?.keys === undefined ? { ...MANIFEST, ...providerKeys } : { ...MANIFEST, ...providerKeys, ...own.keys };
  const diagnostics = findUnknownKeys(doc, manifest, {
    providedContexts: context.providedContexts,
    // The source types the shell registers (modules/ModuleView.tsx): descriptors only, a `$type: http` entry is checked like the shell would.
    sourceTypes: { http: { specKeys: HTTP_SOURCE_KEYS, validate: validateHttpSource, typeOf: httpSourceTypeOf }, sse: { specKeys: SSE_SOURCE_KEYS, validate: validateSseSource, typeOf: sseSourceTypeOf } },
    // The action types the shell registers (modules/ModuleView.tsx): descriptors only.
    actionTypes: { http: HTTP_ACTION, get: GET_ACTION, navigate: NAVIGATE_ACTION },
    skipType: (type) => {
      if (type.includes(':')) {
        // Judged: the module's own types with keys, and the ones of a provider whose keys were loaded; the rest is reported above.
        return own?.keys !== undefined && type.startsWith(`${own.id}:`) ? false : !judged.has(type.slice(0, type.indexOf(':')));
      }
      return own?.keys === undefined && own !== undefined && MANIFEST[type] === undefined;
    },
  });
  const icons = context.icons;
  if (typeof icons === 'string' && writesIcon(doc, manifest)) {
    notes?.push(icons);
  }
  const iconDiagnostics = icons === undefined || typeof icons === 'string' ? [] : findUnknownIcons(doc, manifest, { iconNames: icons.iconNames, ...(icons.closest === undefined ? {} : { closest: icons.closest }) });
  return [...unchecked, ...[...diagnostics, ...iconDiagnostics]
    .filter((d) => d.severity === 'error' || BLOCKING_WARNINGS.has(d.code))
    .map((d) => ({ problem: `[${d.code}] ${d.type} at ${d.nodePath}: ${d.message}`, fix: `Fix the node ${d.nodePath} (${d.type}) as the message says.` }))];
}

