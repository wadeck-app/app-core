import * as fs from 'node:fs';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { findComponentLibRoots } from './libKnownKeys.js';

// The rules of dsl-renderer about the components a module writes (business components draw nothing, a fork is justified, no copy of a dsl-ui
// component), run by `check` in the module folder. `check` runs them itself, in this process: the `violations` CLI is a global tool that may not
// be installed where a module is packaged, and its output carries no severity. The rules are the ones of the dsl-renderer installed in the module
// (the version it is built with), loaded when needed: they bring the TypeScript compiler, which has no place in the CLI bundle.
//
// Every module that has components is judged by every rule the renderer lists (`dslLibRules`, never a fixed list: a rule published later needs no release of this CLI), with no file to write, and a finding STOPS the module: that is what makes the
// agents write the components cleanly. A `.violations/config.ts` cannot lower or turn off any of these rules: the setting is ignored, the rules
// stay errors, and the config file is named in `ignored` (check fails on it). No flag and no environment variable changes that. The rule's own
// default severity (info) is not used: the runner of the repo rolls a rule out gently, packaging does not.
const DEFAULT_SEVERITY: Severity = 'error';
export const VIOLATIONS_CONFIG = '.violations/config.ts';

type Severity = 'error' | 'warning' | 'info';

interface DslLibRule {
  id: string;
  defaultSeverity: Severity;
  // `false`: a measure, not a layer rule (the fork budget): it keeps its own severity, is listed in the warnings of `check` and never fails it or `package`.
  blocking?: false;
  check(files: string[], config?: Record<string, unknown>): Promise<Array<{ file: string; line: number; message: string }>>;
}

const RULES_PACKAGE = '@wadeck-app/dsl-renderer/violations';

// The rules of the module's own dsl-renderer, or what is wrong: never an empty list standing for "nothing to run".
async function loadRules(moduleDir: string): Promise<DslLibRule[] | string> {
  let entry: string;
  try {
    entry = createRequire(path.join(moduleDir, 'package.json')).resolve(RULES_PACKAGE);
  } catch {
    return `${RULES_PACKAGE} cannot be resolved from ${moduleDir}: the component rules are not run. Install @wadeck-app/dsl-renderer (a recent version) in the module.`;
  }
  try {
    const loaded = (await import(pathToFileURL(entry).href)) as { dslLibRules?: DslLibRule[] };
    return loaded.dslLibRules ?? `${entry} exports no dslLibRules: the component rules are not run. Update @wadeck-app/dsl-renderer in the module.`;
  } catch (err) {
    return `${entry} cannot be loaded (${(err as Error).message.split('\n')[0]}): the component rules are not run`;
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
  // Problems of the run itself that do not stop the rules (a config that cannot be read: they run as errors): never swallowed.
  problems: string[];
  // The rules that could NOT run (the module has no dsl-renderer with the rules, a rule threw): `check` fails on each, a module never skips the rules.
  notRun: string[];
  // The settings of the config that tried to lower or turn off a locked rule (ignored), one line each, naming the config file.
  ignored: string[];
}

interface RuleSetting {
  severity: Severity | false;
}

// "dsl-renderer/no-styling-in-business" is written in a config as that id, or as the one-line local file that re-exports it
// ("./.violations/rules/no-styling-in-business.js"): both name the rule by its last segment.
const shortName = (key: string): string => key.replace(/\\/g, '/').split('/').pop()!.replace(/\.(?:[cm]?[jt]s)$/, '');

// The `.violations/config.ts` that governs the module: the one of the module folder, else the nearest one above it (a module of a monorepo
// keeps it at the root of the repo, where the `violations` runner is run), never above the root of the git repository.
export function findViolationsConfig(moduleDir: string): string | undefined {
  for (let dir = path.resolve(moduleDir); ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, VIOLATIONS_CONFIG);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    if (fs.existsSync(path.join(dir, '.git')) || path.dirname(dir) === dir) {
      return undefined;
    }
  }
}

async function readConfigRules(configFile: string): Promise<Record<string, unknown> | string> {
  try {
    // The config only imports types: bundled alone it is plain data, read without installing or running anything else.
    const built = await build({ entryPoints: [configFile], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent', packages: 'external' });
    const code = built.outputFiles[0]?.text ?? '';
    const loaded = (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)) as { default?: { rules?: Record<string, unknown> } };
    return loaded.default?.rules ?? {};
  } catch (err) {
    return `${configFile} cannot be read (${(err as Error).message.split('\n')[0]}): its rules are not run`;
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

// What the rules read: components, helpers, tests and style sheets. Each rule keeps the files it needs (tests, stories, generated code and build output
// are skipped by the rules themselves).
const RULE_FILE = /\.(?:tsx|ts|css)$/;

function ruleFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && RULE_FILE.test(entry.name) && !path.relative(dir, path.join(entry.parentPath, entry.name)).split(/[\\/]/).includes('node_modules'))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

// The components the rules look at: `src/dsl-components` of the module and the `src` of each component-lib package its components import (a package that commits
// src/generated/known-keys.json); a library the components merely import (an engine, a client) is not judged as if it were a dsl-ui lib.
function componentFiles(moduleDir: string): string[] {
  const roots = [path.join(path.resolve(moduleDir), 'src', 'dsl-components'), path.join(path.resolve(moduleDir), 'src', 'dsl-forks'), ...findComponentLibRoots(moduleDir).map((root) => path.join(root, 'src'))];
  return [...new Set(roots.flatMap(ruleFiles))].sort();
}

export async function moduleViolations(moduleDir: string): Promise<ModuleViolationsResult> {
  const root = path.resolve(moduleDir);
  const files = componentFiles(root);
  // No component, nothing to judge (and no reason to ask for the rules).
  if (files.length === 0) {
    return { violations: [], problems: [], notRun: [], ignored: [] };
  }
  const violations: ModuleViolation[] = [];
  const problems: string[] = [];
  const notRun: string[] = [];
  const ignored: string[] = [];
  // The config is optional; one that cannot be read is said, and the rules run as errors.
  let configured: Record<string, unknown> = {};
  const configFile = findViolationsConfig(root);
  if (configFile !== undefined) {
    const read = await readConfigRules(configFile);
    if (typeof read === 'string') {
      problems.push(`${read.replace('its rules are not run', 'the rules run as errors')}`);
    } else {
      configured = read;
    }
  }
  // Relative to the module when the config is inside it, else absolute (the config of a monorepo root).
  const relativeConfig = configFile === undefined ? '' : path.relative(root, configFile).replace(/\\/g, '/');
  const shownConfig = relativeConfig.startsWith('..') ? configFile?.replace(/\\/g, '/') : relativeConfig;
  const dslLibRules = await loadRules(root);
  if (typeof dslLibRules === 'string') {
    return { violations: [], problems, notRun: [dslLibRules], ignored };
  }
  // Every rule at error (a rule that says it does not block, at its own severity), then what the config says about it.
  const startsAt = (rule: DslLibRule): Severity => (rule.blocking === false ? rule.defaultSeverity : DEFAULT_SEVERITY);
  const settings = new Map<string, RuleSetting>(dslLibRules.map((rule) => [rule.id, { severity: startsAt(rule) }]));
  for (const [key, value] of Object.entries(configured)) {
    const rule = dslLibRules.find((candidate) => candidate.id.split('/').pop() === shortName(key));
    if (rule === undefined) {
      continue;
    }
    const wanted = settingOf(value, startsAt(rule)) ?? { severity: false };
    // Every rule the renderer lists is locked, the ones published after this CLI included.
    if (rule.blocking !== false && wanted.severity !== DEFAULT_SEVERITY) {
      ignored.push(`${shownConfig} sets ${rule.id} to ${wanted.severity === false ? 'off' : wanted.severity}: a module cannot lower or turn off this rule, the setting is ignored and every finding stays an error`);
      continue;
    }
    settings.set(rule.id, wanted);
  }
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
      notRun.push(`${rule.id} could not run: ${(err as Error).message.split('\n')[0]}`);
    }
  }
  return { violations, problems, notRun, ignored };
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
