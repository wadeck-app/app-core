// A ratchet on one dsl-renderer layer rule: a module that already had findings of it when the rule was locked may keep that many, never more, until a
// date. The shell and the app-core-cli read this one table. The baseline only goes down: a module's count may not rise above the baseline, nor above
// the count of the build already loaded (checkerGate.ts). After `until` the baseline is 0, the rule is strict again for everyone.
// Reverse it: delete the entry of the module (or the whole table's baselines).
export interface Ratchet {
  // Short name of the rule (the part after "dsl-renderer/").
  rule: string;
  // Last day (YYYY-MM-DD, UTC) the baselines apply.
  until: string;
  baselines: Record<string, number>;
}

export const RATCHET: Ratchet = {
  rule: 'fork-native-controls',
  // TODO(2027-01-19): the ratchet ends: delete this table and fix what is left (no cron, nothing else reminds you).
  until: '2027-01-19',
  baselines: { task: 162 },
};

const dayOf = (today: Date): string => today.toISOString().slice(0, 10);

// Findings of the rule the module may keep today: its baseline before the end date, else 0 (also for a module with no entry).
export function ratchetBaseline(moduleId: string, today: Date): number {
  if (dayOf(today) > RATCHET.until) {
    return 0;
  }
  return Object.hasOwn(RATCHET.baselines, moduleId) ? RATCHET.baselines[moduleId]! : 0;
}

export type RatchetVerdict = { ok: true } | { ok: false; message: string };

export function ratchetVerdict(input: { moduleId: string; count: number; previousCount?: number; today: Date }): RatchetVerdict {
  const { moduleId, count, previousCount, today } = input;
  const baseline = ratchetBaseline(moduleId, today);
  const rule = `dsl-renderer/${RATCHET.rule}`;
  const fix = `Replace native controls with dsl-ui components (or forks with a @fork block) until the count is at most ${baseline}; a new native control is refused.`;
  if (count > baseline) {
    return {
      ok: false,
      message: `module "${moduleId}" has ${count} finding(s) of ${rule}, over its baseline of ${baseline} (the ratchet lasts until ${RATCHET.until}, then the baseline is 0). ${fix}`,
    };
  }
  if (previousCount !== undefined && count > previousCount) {
    return {
      ok: false,
      message: `module "${moduleId}" has ${count} finding(s) of ${rule}, more than the ${previousCount} of the previous build (baseline ${baseline}, until ${RATCHET.until}): the count may only go down. ${fix}`,
    };
  }
  return { ok: true };
}
