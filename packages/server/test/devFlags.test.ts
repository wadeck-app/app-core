import { describe, expect, it } from 'vitest';
import { devFlagsFromEnv } from '../src/config/devFlags.js';

describe('devFlagsFromEnv', () => {
  it('is off without the variables', () => {
    expect(devFlagsFromEnv({})).toEqual({ abTests: false, scenarios: false });
  });

  it('turns the A/B dock and the scenarios on with "1", each on its own', () => {
    expect(devFlagsFromEnv({ APP_CORE_AB_TESTS: '1' })).toEqual({ abTests: true, scenarios: false });
    expect(devFlagsFromEnv({ APP_CORE_SCENARIOS: '1' })).toEqual({ abTests: false, scenarios: true });
  });

  it('does not take "0", "true" or an empty value for on: a flag that is half-written must not turn a dock on', () => {
    expect(devFlagsFromEnv({ APP_CORE_AB_TESTS: '0', APP_CORE_SCENARIOS: 'true' })).toEqual({ abTests: false, scenarios: false });
    expect(devFlagsFromEnv({ APP_CORE_AB_TESTS: '' })).toEqual({ abTests: false, scenarios: false });
  });
});
