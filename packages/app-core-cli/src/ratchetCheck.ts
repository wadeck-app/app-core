import { RATCHET, ratchetBaseline } from '@wadeck-app/app-core-server/ratchet';
import { summariseViolations, type ModuleViolation } from './moduleViolations.js';

export interface RatchetOutcome {
  // The findings that still stop the module (every other rule, and all of the ratcheted rule when over its baseline).
  blocking: ModuleViolation[];
  // One line when the ratcheted rule's findings are let through (count at or under the baseline).
  warnings: string[];
  // One line when the ratcheted rule is over its baseline: how many over.
  overBaseline: string[];
  // What `package` writes in `checked.ratcheted`: only when findings are let through.
  ratcheted?: Record<string, number>;
}

// The only softening of the layer rules: findings of RATCHET.rule of a module with a baseline (server/src/ratchet.ts), before the end date, are let
// through while their count is at or under the baseline. Anything else stays blocking.
export function applyRatchet(violations: ModuleViolation[], moduleId: string | undefined, today: Date): RatchetOutcome {
  const isRuled = (found: ModuleViolation): boolean => found.rule.split('/').pop() === RATCHET.rule;
  const ruled = violations.filter(isRuled);
  const baseline = moduleId === undefined ? 0 : ratchetBaseline(moduleId, today);
  if (ruled.length === 0 || baseline === 0) {
    return { blocking: violations, warnings: [], overBaseline: [] };
  }
  const rest = violations.filter((found) => !isRuled(found));
  const rule = ruled[0]!.rule;
  if (ruled.length > baseline) {
    return {
      blocking: violations,
      warnings: [],
      overBaseline: [`${rule}: ${ruled.length} finding(s), ${ruled.length - baseline} over the baseline of ${baseline} for module "${moduleId}" (until ${RATCHET.until})`],
    };
  }
  const detail = summariseViolations(ruled).map((line) => line.replace(/^[^:]+: /, '')).join('');
  return {
    blocking: rest,
    warnings: [
      `ratchet: ${rule}: ${ruled.length} finding(s), baseline ${baseline} until ${RATCHET.until} (${detail}). The count may only go down; a new native control is refused, and from ${RATCHET.until} the baseline is 0.`,
    ],
    overBaseline: [],
    ratcheted: { [RATCHET.rule]: ruled.length },
  };
}
