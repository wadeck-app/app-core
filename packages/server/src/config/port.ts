import { PROFILE_DEFAULTS, resolveProfile } from './profile.js';

// Port of the prod profile (the default one is the dev profile: profile.ts), overridable via env for testing (the dev profile has its own: profile.ts).
export const DEFAULT_PORT = PROFILE_DEFAULTS.prod.port;

// The port named by APP_CORE_PORT, undefined when the variable is unset or empty. A value that is
// not a port number throws: it was set on purpose, and quietly using another port is how a test run
// ends up talking to the user's real app-core.
export function parsePortEnv(env: NodeJS.ProcessEnv = process.env, name = 'APP_CORE_PORT'): number | undefined {
  const envPort = env[name];
  if (envPort === undefined || envPort === '') {
    return undefined;
  }
  const parsed = Number(envPort);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) {
    throw new Error(`Invalid ${name}: "${envPort}" -- must be an integer between 1 and 65535`);
  }
  return parsed;
}

export function resolvePort(env: NodeJS.ProcessEnv = process.env): number {
  return parsePortEnv(env) ?? PROFILE_DEFAULTS[resolveProfile(env)].port;
}
