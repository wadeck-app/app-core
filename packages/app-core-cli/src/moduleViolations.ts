import * as fs from 'node:fs';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { findLibPackageRoots } from './libKnownKeys.js';

// The rules of dsl-renderer about the components a module writes (business components draw nothing, a fork is justified, no copy of a dsl-ui
// component), run by `check` in the module folder. `check` runs them itself, in this process: the `violations` CLI is a global tool that may not
// be installed where a module is packaged, and its output carries no severity. The rules are the ones of the dsl-renderer installed in the module
// (the version it is built with), loaded when needed: they bring the TypeScript compiler, which has no place in the CLI bundle.
//
// Only a module that has a `.violations/config.ts` is judged, and only by the rules that file lists. The severity comes from that file (`$severity`
// of the rule, or the rule's own default: info), so the module's repo decides when a rule starts to fail it: info and warning are reported and
// never stop the module, error does.
export const VIOLATIONS_CONFIG = '.violations/config.ts';

type Severity = 'error' | 'warning' | 'info';

interface DslLibRule {
  id: string;
  defaultSeverity: Severity;
  check(files: string[], config?: Record<string, unknown>): Promise<Array<{ file: string; line: number; message: string }>>;
}

const RULES_PACKAGE = '@wadeck-app/dsl-renderer/violations';

// The rules of the module's own dsl-renderer, or what is wrong: never an empty list standing for "nothing to run".
async function loadRules(moduleDir: string): Promise<DslLibRule[] | string> {
  let entry: string;
  try {
    entry = createRequire(path.join(moduleDir, 'package.json')).resolve(RULES_PACKAGE);
  } catch {
    return `${RULES_PACKAGE} cannot be resolved from ${moduleDir}: the rules of ${VIOLATIONS_CONFIG} are not run. Install @wadeck-app/dsl-renderer (a recent version) in the module.`;
  }
  try {
    const loaded = (await import(pathToFileURL(entry).href)) as { dslLibRules?: DslLibRule[] };
    return loaded.dslLibRules ?? `${entry} exports no dslLibRules: the rules of ${VIOLATIONS_CONFIG} are not run. Update @wadeck-app/dsl-renderer in the module.`;
  } catch (err) {
    return `${entry} cannot be loaded (${(err as Error).message.split('\n')[0]}): the rules of ${VIOLATIONS_CONFIG} are not run`;
  }
}

export interface ModuleViolation {
  rule: string;
  severity: Severity;
  // Relative to the module folder when inside it, else absolute (a lib kept in its own package).
  file: string;
  line: number;
  message: string;
}

export interface ModuleViolationsResult {
  violations: ModuleViolation[];
  // Problems of the run itself (a config that cannot be read, a rule that threw): never swallowed.
  problems: string[];
}

interface RuleSetting {
  severity: Severity | false;
}

// "dsl-renderer/no-styling-in-business" is written in a config as that id, or as the one-line local file that re-exports it
// ("./.violations/rules/no-styling-in-business.js"): both name the rule by its last segment.
const shortName = (key: string): string => key.replace(/\\/g, '/').split('/').pop()!.replace(/\.(?:[cm]?[jt]s)$/, '');

async function readConfigRules(moduleDir: string): Promise<Record<string, unknown> | string> {
  const configFile = path.join(moduleDir, VIOLATIONS_CONFIG);
  try {
    // The config only imports types: bundled alone it is plain data, read without installing or running anything else.
    const built = await build({ entryPoints: [configFile], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent', packages: 'external' });
    const code = built.outputFiles[0]?.text ?? '';
    const loaded = (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)) as { default?: { rules?: Record<string, unknown> } };
    return loaded.default?.rules ?? {};
  } catch (err) {
    return `${VIOLATIONS_CONFIG} cannot be read (${(err as Error).message.split('\n')[0]}): its rules are not run`;
  }
}

function settingOf(value: unknown, fallback: Severity): RuleSetting | undefined {
  if (value === true) {
    return { severity: fallback };
  }
  if (value === false || value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'object') {
    const severity = (value as { $severity?: unknown }).$severity;
    if (severity === false) {
      return { severity: false };
    }
    if (severity === 'error' || severity === 'warning' || severity === 'info') {
      return { severity };
    }
    return { severity: fallback };
  }
  return undefined;
}

function tsxFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.tsx') && !entry.parentPath.split(/[\\/]/).includes('node_modules'))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

// The components the rules look at: `src/dsl-components` of the module and the `src` of each lib package its components import.
function componentFiles(moduleDir: string): string[] {
  const roots = [path.join(path.resolve(moduleDir), 'src', 'dsl-components'), ...findLibPackageRoots(moduleDir).map((root) => path.join(root, 'src'))];
  return [...new Set(roots.flatMap(tsxFiles))].sort();
}

export async function moduleViolations(moduleDir: string): Promise<ModuleViolationsResult> {
  const root = path.resolve(moduleDir);
  if (!fs.existsSync(path.join(root, VIOLATIONS_CONFIG))) {
    return { violations: [], problems: [] };
  }
  const configured = await readConfigRules(root);
  if (typeof configured === 'string') {
    return { violations: [], problems: [configured] };
  }
  const dslLibRules = await loadRules(root);
  if (typeof dslLibRules === 'string') {
    return { violations: [], problems: [dslLibRules] };
  }
  const settings = new Map<string, RuleSetting>();
  for (const [key, value] of Object.entries(configured)) {
    const rule = dslLibRules.find((candidate) => candidate.id.split('/').pop() === shortName(key));
    const setting = rule === undefined ? undefined : settingOf(value, rule.defaultSeverity);
    if (rule !== undefined && setting !== undefined) {
      settings.set(rule.id, setting);
    }
  }
  const violations: ModuleViolation[] = [];
  const problems: string[] = [];
  const files = componentFiles(root);
  for (const rule of dslLibRules) {
    const setting = settings.get(rule.id);
    if (setting === undefined || setting.severity === false) {
      continue;
    }
    try {
      for (const found of await rule.check(files, {})) {
        const relative = path.relative(root, found.file).replace(/\\/g, '/');
        violations.push({ rule: rule.id, severity: setting.severity, file: relative.startsWith('..') ? found.file.replace(/\\/g, '/') : relative, line: found.line, message: found.message });
      }
    } catch (err) {
      problems.push(`${rule.id} could not run: ${(err as Error).message.split('\n')[0]}`);
    }
  }
  return { violations, problems };
}

// "rule: N info (file x3, file x2, ...)": one line per rule and severity, the files with the most findings first.
export function summariseViolations(violations: ModuleViolation[], maxFiles = 5): string[] {
  const groups = new Map<string, ModuleViolation[]>();
  for (const found of violations) {
    const key = `${found.rule}\u0000${found.severity}`;
    groups.set(key, [...(groups.get(key) ?? []), found]);
  }
  return [...groups.values()].map((group) => {
    const perFile = new Map<string, number>();
    for (const found of group) {
      perFile.set(found.file, (perFile.get(found.file) ?? 0) + 1);
    }
    const ranked = [...perFile.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const shown = ranked.slice(0, maxFiles).map(([file, count]) => `${file} x${count}`);
    const more = ranked.length > maxFiles ? `, and ${ranked.length - maxFiles} more file(s)` : '';
    return `${group[0]!.rule}: ${group.length} ${group[0]!.severity} in ${ranked.length} file(s) (${shown.join(', ')}${more})`;
  });
}
