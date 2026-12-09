// The A/B dock and the scenarios of the shell served by the dev entry (`npm run dev:all`, whose server answers on 4850), asked by the environment:
// `app-core-cli serve` has the --ab-tests and --scenarios options, this entry has none. Only "1" turns one on; anything else is off.
export function devFlagsFromEnv(env: NodeJS.ProcessEnv): { abTests: boolean; scenarios: boolean } {
  return { abTests: env.APP_CORE_AB_TESTS === '1', scenarios: env.APP_CORE_SCENARIOS === '1' };
}
