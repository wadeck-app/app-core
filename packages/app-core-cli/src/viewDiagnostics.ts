import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findUnknownKeys, type DslKeysManifest } from '@wadeck-app/dsl-renderer/build/unknownKeys';
import { findUnknownIcons } from '@wadeck-app/dsl-renderer/build/unknownIcons';
import knownKeys from '@wadeck-app/dsl-ui/known-keys.json' with { type: 'json' };
import type { IconCheck } from './iconNames.js';
// The same descriptor the shell runs (one source, like cssTiers.mjs in package.ts).
import { HTTP_SOURCE_KEYS, httpSourceTypeOf, validateHttpSource } from '../../frontend-shell/httpSource.mjs';
import { GET_ACTION, HTTP_ACTION } from '../../frontend-shell/httpAction.mjs';

// What `check` compiles the views of a module against: the known keys of dsl-ui's components (bundled with this CLI, so it is the dsl-ui of the shell
// this CLI serves) and the host contexts that shell provides (`providedContexts` of its build-info.json).
export interface ViewCheckContext {
  providedContexts: string[];
  // The dsl-ui version of that shell (`dslUi` of its build-info.json): a module built with a newer one is refused (see dslVersion.ts).
  dslUi?: string;
  // Every name the dsl-ui of that shell exports (`dslUiExports` of its build-info.json); absent when the shell was built before it was written.
  dslUiExports?: string[];
  // The `$actions.<name>` keys that shell reads itself (`hostActionKeys` of its build-info.json); absent when the shell was built before it was written.
  hostActionKeys?: string[];
  // The icon names of the dsl-ui installed in the module, or why they could not be read (see loadIconCheck): in that case the icon props are not
  // judged, and a view that writes one says so.
  icons?: IconCheck | string;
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
  const candidates = [path.join(from, 'public', 'build-info.json'), path.join(from, '..', 'dist', 'public', 'build-info.json')];
  const file = candidates.find((candidate) => fs.existsSync(candidate));
  if (file === undefined) {
    throw new Error(`The build-info.json of the bundled shell was not found (looked in ${candidates.join(' and ')}), so the views cannot be checked against the host contexts it provides. Build the CLI ("npm run build:full" in app-core) or reinstall it.`);
  }
  const info = JSON.parse(fs.readFileSync(file, 'utf8')) as { providedContexts?: unknown; dslUi?: unknown; dslUiExports?: unknown; hostActionKeys?: unknown };
  if (!Array.isArray(info.providedContexts) || !info.providedContexts.every((name) => typeof name === 'string')) {
    throw new Error(`${file} has no "providedContexts" list (the shell was built before it was written): rebuild the CLI ("npm run build:full" in app-core).`);
  }
  if (typeof info.dslUi !== 'string') {
    throw new Error(`${file} has no "dslUi" version (the shell was built before it was written): rebuild the CLI ("npm run build:full" in app-core).`);
  }
  const exports = Array.isArray(info.dslUiExports) && info.dslUiExports.every((name) => typeof name === 'string') ? (info.dslUiExports as string[]) : undefined;
  const hostActionKeys = Array.isArray(info.hostActionKeys) && info.hostActionKeys.every((name) => typeof name === 'string') ? (info.hostActionKeys as string[]) : undefined;
  return { providedContexts: info.providedContexts, dslUi: info.dslUi, ...(exports === undefined ? {} : { dslUiExports: exports }), ...(hostActionKeys === undefined ? {} : { hostActionKeys }) };
}

// The components a module brings. With their known keys (`keys`, the file its lib commits, names "<id>:<Name>") they are judged like the ones of
// dsl-ui; without, their types cannot be told from a typo, so unknown types are left alone.
export interface OwnComponents {
  id: string;
  keys?: DslKeysManifest;
}

// A view that writes an icon name (not an expression) in an icon prop of the manifest.
function writesIcon(value: unknown, manifest: DslKeysManifest): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => writesIcon(item, manifest));
  }
  if (value === null || typeof value !== 'object') {
    return false;
  }
  const record = value as Record<string, unknown>;
  const type = record['$type'];
  const iconProps = typeof type === 'string' ? (manifest[type]?.iconProps ?? []) : [];
  const writtenHere = iconProps.some((prop) => {
    const written = record[prop];
    return typeof written === 'string' && written !== '' && !written.startsWith('$');
  });
  return writtenHere || Object.values(record).some((child) => writesIcon(child, manifest));
}

// Findings of the DSL compiler for one parsed view that stop a module from shipping: every error, and the two warnings that mean a context
// is missing or was not checked (`missing-host-context`, `host-contexts-unchecked`). Types of other modules ("<module>:<Name>") are not judged.
// `notes` receives what check cannot judge for this view (the icon names could not be read): warnings, not problems.
export function viewProblems(doc: Record<string, unknown>, context: ViewCheckContext, own?: OwnComponents, notes?: string[]): ViewProblem[] {
  const manifest = own?.keys === undefined ? MANIFEST : { ...MANIFEST, ...own.keys };
  const diagnostics = findUnknownKeys(doc, manifest, {
    providedContexts: context.providedContexts,
    // The source types the shell registers (ModuleView.tsx): descriptors only, a `$type: http` entry is checked like the shell would.
    sourceTypes: { http: { specKeys: HTTP_SOURCE_KEYS, validate: validateHttpSource, typeOf: httpSourceTypeOf } },
    // The action types the shell registers (ModuleView.tsx): descriptors only.
    actionTypes: { http: HTTP_ACTION, get: GET_ACTION },
    ...(context.hostActionKeys === undefined ? {} : { hostActionKeys: context.hostActionKeys }),
    skipType: (type) => {
      if (own?.keys !== undefined) {
        return type.includes(':') && !type.startsWith(`${own.id}:`);
      }
      return type.includes(':') || (own !== undefined && MANIFEST[type] === undefined);
    },
  });
  const icons = context.icons;
  if (typeof icons === 'string' && writesIcon(doc, manifest)) {
    notes?.push(icons);
  }
  const iconDiagnostics = icons === undefined || typeof icons === 'string' ? [] : findUnknownIcons(doc, manifest, { iconNames: icons.iconNames, ...(icons.closest === undefined ? {} : { closest: icons.closest }) });
  return [...diagnostics, ...iconDiagnostics]
    .filter((d) => d.severity === 'error' || BLOCKING_WARNINGS.has(d.code))
    .map((d) => ({ problem: `[${d.code}] ${d.type} at ${d.nodePath}: ${d.message}`, fix: `Fix the node ${d.nodePath} (${d.type}) as the message says.` }));
}
