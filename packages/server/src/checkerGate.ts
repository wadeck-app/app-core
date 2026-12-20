// A module is packaged by the app-core-cli its author chose (the one pinned in the module's package.json). One that let the dsl-renderer layer rules
// be lowered must still be refused where the author cannot choose: the register endpoint of the shell. `package` writes `checked: { cli, layerFindings }`
// into the manifest; the endpoint refuses a record that is missing, older than MIN_CHECKER_CLI or with findings. The record is written by the tool, not
// proven by it: it stops a pinned old CLI and an honest mistake, not an author who edits the manifest by hand.

import { RATCHET, ratchetVerdict } from './ratchet.js';

// The first app-core-cli whose `check` refuses a module that lowers the layer rules (the three rules cannot be softened from this version).
export const MIN_CHECKER_CLI = '2026.12.11-331';

// "2026.12.11-331-d9211728": date, build number of the sequence; the hash says nothing about order. Undefined when not of that shape (a build from sources).
function parse(version: string): [number, number, number, number] | undefined {
  const match = /^(\d{4})\.(\d{1,2})\.(\d{1,2})-(\d+)(?:-[0-9a-f]+)?$/.exec(version);
  return match === null ? undefined : [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])];
}

// Negative when `a` is older than `b`, 0 when equal, positive when newer; undefined when one of them is not of that shape.
export function compareCheckerVersions(a: string, b: string): number | undefined {
  const left = parse(a);
  const right = parse(b);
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

const UPDATE = 'Update app-core-cli (`app-core-cli update`, and the version pinned in the module\'s package.json), run `app-core-cli package` again and register the new manifest.';

export interface CheckerContext {
  // The `checked.ratcheted` of the build of this module that is loaded now, when there is one (the count may only go down).
  previousRatcheted?: Record<string, number>;
  // The clock, injectable for tests.
  today?: Date;
}

// The `checked.ratcheted` record ({ "<rule>": count }, ratchet.ts): a problem, or undefined when this build may keep that many findings.
function ratchetedProblem(ratcheted: unknown, moduleId: string, context: CheckerContext): string | undefined {
  if (typeof ratcheted !== 'object' || ratcheted === null || Array.isArray(ratcheted)) {
    return `the "ratcheted" record of the manifest is not an object (it must be { "${RATCHET.rule}": <count> }, written by app-core-cli package). ${UPDATE}`;
  }
  for (const [rule, count] of Object.entries(ratcheted)) {
    if (rule !== RATCHET.rule) {
      return `the "ratcheted" record of the manifest names the rule "${rule}": only "${RATCHET.rule}" has a ratchet (server/src/ratchet.ts), every other layer rule stays at 0. Fix the findings of "${rule}", then run \`app-core-cli package\` again.`;
    }
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
      return `the "ratcheted" record of the manifest has a count of ${JSON.stringify(count)} for "${rule}": it must be a whole number, 0 or more. ${UPDATE}`;
    }
    const previousCount = context.previousRatcheted?.[rule];
    const verdict = ratchetVerdict({ moduleId, count, ...(previousCount === undefined ? {} : { previousCount }), today: context.today ?? new Date() });
    if (!verdict.ok) {
      return verdict.message;
    }
  }
  return undefined;
}

// What is wrong with the `checked` record of a packaged manifest, or undefined when it is fine.
export function checkerProblem(manifest: unknown, minimum: string, context: CheckerContext = {}): string | undefined {
  const record = typeof manifest === 'object' && manifest !== null ? (manifest as { checked?: unknown }).checked : undefined;
  if (record === undefined) {
    return `the manifest has no "checked" record: it was packaged by an app-core-cli that does not write it, one from before this shell checked the dsl-renderer rules (those CLIs let a module lower them). ${UPDATE}`;
  }
  const { cli, layerFindings, ratcheted } = (typeof record === 'object' && record !== null ? record : {}) as { cli?: unknown; layerFindings?: unknown; ratcheted?: unknown };
  if (typeof cli !== 'string') {
    return `the "checked" record of the manifest has no "cli" version (it must be { "cli": "<app-core-cli version>", "layerFindings": 0 }). ${UPDATE}`;
  }
  if (typeof layerFindings !== 'number') {
    return `the "checked" record of the manifest has no numeric "layerFindings" (it must be { "cli": "${cli}", "layerFindings": 0 }). ${UPDATE}`;
  }
  const order = compareCheckerVersions(cli, minimum);
  if (order === undefined) {
    return `the manifest was checked by app-core-cli "${cli}", which is not a published version like ${minimum}-1a2b3c4d (a build from sources?). ${UPDATE}`;
  }
  if (order < 0) {
    return `the manifest was checked by app-core-cli ${cli}, older than the ${minimum} this shell requires (it let the layer rules be lowered). ${UPDATE}`;
  }
  if (layerFindings !== 0) {
    return `the manifest says ${layerFindings} finding(s) of the layer rules (no-styling-in-business, fork-contract, no-duplicate-of-dsl-ui) remain. Fix them (markup to src/dsl-components/forks/ with a @fork block, or the dsl-ui component), then run \`app-core-cli package\` again and register the new manifest.`;
  }
  if (ratcheted !== undefined) {
    const id = (manifest as { id?: unknown }).id;
    return ratchetedProblem(ratcheted, typeof id === 'string' ? id : '?', context);
  }
  return undefined;
}
