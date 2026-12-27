// A ratchet on a dsl-renderer layer rule (one entry per rule): a module that already had findings of it when the rule was locked may keep that many, never more, until a
// date. The shell and the app-core-cli read this one table. The baseline only goes down: a module's count may not rise above the baseline, nor above
// the count of the build already loaded (checkerGate.ts). After `until` the baseline is 0, the rule is strict again for everyone.
// Reverse it: delete the entry of the module (or the whole table's baselines).
export interface Ratchet {
  // Short name of the rule (the part after "dsl-renderer/").
  rule: string;
  // Last day (YYYY-MM-DD, UTC) the baselines apply.
  until: string;
  baselines: Record<string, number>;
  // What to do to get the count down (ends the message of a refusal).
  fix: (baseline: number) => string;
}

export const RATCHETS: Ratchet[] = [
  {
    rule: 'fork-native-controls',
    // TODO(2027-01-19): the ratchet ends: delete this entry and fix what is left (no cron, nothing else reminds you).
    until: '2027-01-19',
    baselines: { task: 162 },
    fix: (baseline) => `Replace native controls with dsl-ui components (or forks with a @fork block) until the count is at most ${baseline}; a new native control is refused.`,
  },
  {
    // dsl-owner accepted it (grace of the rule ended 2026-12-19T20:20Z): task has 46 forks without a story.
    rule: 'component-has-story',
    // TODO(2027-01-19): the ratchet ends: delete this entry and write the stories that are left (no cron, nothing else reminds you).
    until: '2027-01-19',
    baselines: { task: 46 },
    fix: (baseline) => `Write a <Fork>.stories.tsx (a Default story plus one per visual state) for the forks that have none, until the count is at most ${baseline}; a new fork without a story is refused.`,
  },
];

// The ratchet of a rule (its short name, the part after "dsl-renderer/"), or undefined when the rule has none.
export const ratchetOf = (rule: string): Ratchet | undefined => RATCHETS.find((r) => r.rule === rule);

const dayOf = (today: Date): string => today.toISOString().slice(0, 10);

// Findings of the rule the module may keep today: its baseline before the end date, else 0 (also for a module or a rule with no entry).
export function ratchetBaseline(moduleId: string, today: Date, rule: string): number {
  const ratchet = ratchetOf(rule);
  if (ratchet === undefined || dayOf(today) > ratchet.until) {
    return 0;
  }
  return Object.hasOwn(ratchet.baselines, moduleId) ? ratchet.baselines[moduleId]! : 0;
}

export type RatchetVerdict = { ok: true } | { ok: false; message: string };

export function ratchetVerdict(input: { moduleId: string; rule: string; count: number; previousCount?: number; today: Date }): RatchetVerdict {
  const { moduleId, count, previousCount, today } = input;
  const ratchet = ratchetOf(input.rule);
  if (ratchet === undefined) {
    return { ok: false, message: `the "ratcheted" record of the manifest names the rule "${input.rule}": only ${RATCHETS.map((r) => `"${r.rule}"`).join(', ')} have a ratchet (server/src/checker/ratchet.ts), every other layer rule stays at 0. Fix the findings of "${input.rule}", then run \`app-core-cli package\` again.` };
  }
  const baseline = ratchetBaseline(moduleId, today, input.rule);
  const rule = `dsl-renderer/${ratchet.rule}`;
  const fix = ratchet.fix(baseline);
  if (count > baseline) {
    return {
      ok: false,
      message: `module "${moduleId}" has ${count} finding(s) of ${rule}, over its baseline of ${baseline} (the ratchet lasts until ${ratchet.until}, then the baseline is 0). ${fix}`,
    };
  }
  if (previousCount !== undefined && count > previousCount) {
    return {
      ok: false,
      message: `module "${moduleId}" has ${count} finding(s) of ${rule}, more than the ${previousCount} of the previous build (baseline ${baseline}, until ${ratchet.until}): the count may only go down. ${fix}`,
    };
  }
  return { ok: true };
}
