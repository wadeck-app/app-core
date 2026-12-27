import { RATCHETS, ratchetBaseline } from '@wadeck-app/app-core-server/ratchet';
import { summariseViolations, type ModuleViolation } from './moduleViolations.js';

export interface RatchetOutcome {
  // The findings that still stop the module (every other rule, and all of a ratcheted rule when over its baseline).
  blocking: ModuleViolation[];
  // One line per ratcheted rule whose findings are let through (count at or under the baseline).
  warnings: string[];
  // One line per ratcheted rule over its baseline: how many over.
  overBaseline: string[];
  // What `package` writes in `checked.ratcheted`: only the rules whose findings are let through.
  ratcheted?: Record<string, number>;
}

// The only softening of the layer rules: findings of a ratcheted rule (server/src/checker/ratchet.ts) of a module with a baseline, before the end date, are let
// through while their count is at or under the baseline. Anything else stays blocking.
export function applyRatchet(violations: ModuleViolation[], moduleId: string | undefined, today: Date): RatchetOutcome {
  let blocking = violations;
  const warnings: string[] = [];
  const overBaseline: string[] = [];
  const ratcheted: Record<string, number> = {};
  for (const ratchet of RATCHETS) {
    const isRuled = (found: ModuleViolation): boolean => found.rule.split('/').pop() === ratchet.rule;
    const ruled = violations.filter(isRuled);
    const baseline = moduleId === undefined ? 0 : ratchetBaseline(moduleId, today, ratchet.rule);
    if (ruled.length === 0 || baseline === 0) {
      continue;
    }
    const rule = ruled[0]!.rule;
    if (ruled.length > baseline) {
      overBaseline.push(`${rule}: ${ruled.length} finding(s), ${ruled.length - baseline} over the baseline of ${baseline} for module "${moduleId}" (until ${ratchet.until})`);
      continue;
    }
    blocking = blocking.filter((found) => !isRuled(found));
    const detail = summariseViolations(ruled).map((line) => line.replace(/^[^:]+: /, '')).join('');
    warnings.push(
      `ratchet: ${rule}: ${ruled.length} finding(s), baseline ${baseline} until ${ratchet.until} (${detail}). The count may only go down, a new finding is refused, and from ${ratchet.until} the baseline is 0.`,
    );
    ratcheted[ratchet.rule] = ruled.length;
  }
  return { blocking, warnings, overBaseline, ...(Object.keys(ratcheted).length === 0 ? {} : { ratcheted }) };
}
