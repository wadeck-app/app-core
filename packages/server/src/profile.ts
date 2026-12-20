// Two app-cores that share nothing: "prod" (what the user works with: released modules only) and "dev" (module owners' work in progress, hot reload).
// Each has its own config dir, so its own PIN, auth, logs, registry and port file, and its own port. APP_CORE_PROFILE picks one for every process that
// finds the server (the server itself, the CLI, the SDK); APP_CORE_CONFIG_DIR and APP_CORE_PORT still win over the profile's defaults.
export type Profile = 'prod' | 'dev';

export const PROFILE_DEFAULTS: Record<Profile, { configDirName: string; port: number }> = {
  prod: { configDirName: 'app-core', port: 4850 },
  dev: { configDirName: 'app-core-dev', port: 4860 },
};

export function resolveProfile(env: NodeJS.ProcessEnv = process.env): Profile {
  const value = env['APP_CORE_PROFILE'];
  if (value === undefined || value === '') {
    return 'prod';
  }
  if (value !== 'prod' && value !== 'dev') {
    throw new Error(`Invalid APP_CORE_PROFILE: "${value}" -- must be "prod" or "dev" (unset means prod). A typo is refused instead of landing on the prod app.`);
  }
  return value;
}
