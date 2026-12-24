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
// `linked`: the copy is a workspace link to the source of dsl-ui (its real folder is not under a node_modules), whose version is a placeholder.
export function installedDslUiVersion(moduleDir: string): { version: string; file: string; linked: boolean } | undefined {
  let dir = moduleDir;
  for (;;) {
    const file = path.join(dir, 'node_modules', '@wadeck-app', 'dsl-ui', 'package.json');
    if (fs.existsSync(file)) {
      const version = (JSON.parse(fs.readFileSync(file, 'utf8')) as { version?: unknown }).version;
      if (typeof version !== 'string') {
        throw new Error(`${file} has no "version": reinstall @wadeck-app/dsl-ui.`);
      }
      const realFolder = fs.realpathSync(path.dirname(file));
      return { version, file, linked: !realFolder.split(path.sep).includes('node_modules') };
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
// A dsl-ui linked from its source (a workspace of the dsl repo, version "0.1.0") has no build number to compare: the comparison is skipped
// and said in `warnings`, it does not stop the module.
export function checkDslUiVersion(moduleDir: string, shellDslUi: string | undefined, buildInfoFile?: string): { issues: DslVersionIssue[]; warnings: string[] } {
  const none = { issues: [], warnings: [] };
  if (shellDslUi === undefined) {
    return none;
  }
  const installed = installedDslUiVersion(moduleDir);
  if (installed === undefined) {
    return none;
  }
  if (installed.linked && parseDslVersion(installed.version) === undefined) {
    return {
      issues: [],
      warnings: [`the dsl-ui of the module is linked from its source (${installed.file}, version "${installed.version}"): it is not compared with the one of the shell (${shellDslUi}), so a component or hook newer than the shell's would only fail at run time`],
    };
  }
  const order = compareDslVersions(installed.version, shellDslUi);
  if (order === undefined) {
    return { warnings: [], issues: [
      {
        file: 'package.json',
        problem: `cannot compare the dsl-ui of the module (${installed.version}) with the one of the shell (${shellDslUi}): one of them is not a dsl-ui version like 2026.11.29-436-a4a82ca6`,
        fix: 'Install a published @wadeck-app/dsl-ui and update app-core-cli ("app-core-cli update").',
      },
    ] };
  }
  if (order <= 0) {
    return none;
  }
  // Which copy of app-core-cli judged: the one in a node_modules of the project is not the global one `app-core-cli update` updates.
  const copy = buildInfoFile === undefined ? '' : ` (read from ${buildInfoFile}, the app-core-cli copy that is running this check)`;
  const copyFix = buildInfoFile === undefined ? '' : ` If that copy is inside a node_modules folder of a project, it is not the global one: run \`npm install @wadeck-app/app-core-cli@latest\` in that project, or start the global one by its full path.`;
  return { warnings: [], issues: [
    {
      file: 'package.json',
      problem: `@wadeck-app/dsl-ui ${installed.version} is newer than the one the shell serves (${shellDslUi})${copy}: the components of your module run on the shell's copy, so a component or hook added after ${shellDslUi} makes the page fail at run time ("... is not a function", "Unknown component type")`,
      fix: `Update the shell first ("app-core-cli update", the shell follows the dsl-ui releases), or install @wadeck-app/dsl-ui@${shellDslUi} in the module until it does.${copyFix}`,
    },
  ] };
}
