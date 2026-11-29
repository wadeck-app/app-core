import * as fs from 'node:fs';
import * as path from 'node:path';

// The versions of dsl-ui look like "2026.11.29-436-a4a82ca6": date, build number of the day sequence, commit. Two builds are ordered by the
// date, then by the build number (the commit says nothing about order).
export function parseDslVersion(version: string): [number, number, number, number] | undefined {
  const match = /^(\d{4})\.(\d{1,2})\.(\d{1,2})-(\d+)(?:-[0-9a-f]+)?$/.exec(version);
  if (match === null) {
    return undefined;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])];
}

// Negative when `a` is older than `b`, 0 when equal, positive when newer. Undefined when one of them is not a dsl-ui version.
export function compareDslVersions(a: string, b: string): number | undefined {
  const left = parseDslVersion(a);
  const right = parseDslVersion(b);
  if (left === undefined || right === undefined) {
    return undefined;
  }
  for (let index = 0; index < 4; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }
  return 0;
}

// The version of @wadeck-app/dsl-ui a module builds with: the first node_modules copy found from its folder upwards (a monorepo hoists it).
export function installedDslUiVersion(moduleDir: string): { version: string; file: string } | undefined {
  let dir = moduleDir;
  for (;;) {
    const file = path.join(dir, 'node_modules', '@wadeck-app', 'dsl-ui', 'package.json');
    if (fs.existsSync(file)) {
      const version = (JSON.parse(fs.readFileSync(file, 'utf8')) as { version?: unknown }).version;
      if (typeof version !== 'string') {
        throw new Error(`${file} has no "version": reinstall @wadeck-app/dsl-ui.`);
      }
      return { version, file };
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      return undefined;
    }
    dir = parent;
  }
}

export interface DslVersionIssue {
  file: string;
  problem: string;
  fix: string;
}

// A module's components take dsl-ui from the shell at run time (a shared singleton): a hook or component the module's dsl-ui has and the
// shell's has not is "is not a function" on the user's page. The build of the module cannot know what it uses, but it can refuse a dsl-ui
// newer than the one the shell serves. A module without dsl-ui among its dependencies has nothing to compare.
export function checkDslUiVersion(moduleDir: string, shellDslUi: string | undefined): DslVersionIssue[] {
  if (shellDslUi === undefined) {
    return [];
  }
  const installed = installedDslUiVersion(moduleDir);
  if (installed === undefined) {
    return [];
  }
  const order = compareDslVersions(installed.version, shellDslUi);
  if (order === undefined) {
    return [
      {
        file: 'package.json',
        problem: `cannot compare the dsl-ui of the module (${installed.version}) with the one of the shell (${shellDslUi}): one of them is not a dsl-ui version like 2026.11.29-436-a4a82ca6`,
        fix: 'Install a published @wadeck-app/dsl-ui and update app-core-cli ("app-core-cli update").',
      },
    ];
  }
  if (order <= 0) {
    return [];
  }
  return [
    {
      file: 'package.json',
      problem: `@wadeck-app/dsl-ui ${installed.version} is newer than the one the shell serves (${shellDslUi}): the components of your module run on the shell's copy, so a component or hook added after ${shellDslUi} makes the page fail at run time ("... is not a function", "Unknown component type")`,
      fix: `Update the shell first ("app-core-cli update", the shell follows the dsl-ui releases), or install @wadeck-app/dsl-ui@${shellDslUi} in the module until it does.`,
    },
  ];
}
