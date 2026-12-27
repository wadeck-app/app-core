import { describe, expect, it } from 'vitest';
import * as os from 'node:os';
import * as path from 'node:path';
import { resolveProfile, PROFILE_DEFAULTS } from '../src/config/profile.js';
import { resolveConfigDir } from '../src/config/configDir.js';
import { resolvePort, DEFAULT_PORT } from '../src/config/port.js';

describe('profile (prod | dev: two app-cores that share nothing)', () => {
  it('is dev unless APP_CORE_PROFILE says prod (the user runs only dev on this desktop)', () => {
    expect(resolveProfile({})).toBe('dev');
    expect(resolveProfile({ APP_CORE_PROFILE: '' })).toBe('dev');
    expect(resolveProfile({ APP_CORE_PROFILE: 'prod' })).toBe('prod');
    expect(resolveProfile({ APP_CORE_PROFILE: 'dev' })).toBe('dev');
  });
  it('refuses any other value, naming the valid ones (a typo must not land on the other app)', () => {
    expect(() => resolveProfile({ APP_CORE_PROFILE: 'staging' })).toThrow(/APP_CORE_PROFILE.*"staging".*prod.*dev/s);
  });
  it('gives each profile its own config dir (pin, auth, logs, modules) and port', () => {
    // violations-suppress: shared/no-out-of-repo-path the config dir defaults to the home dir by design: that default is what the test asserts
    expect(resolveConfigDir({})).toBe(path.join(os.homedir(), '.config', 'app-core-dev'));
    // violations-suppress: shared/no-out-of-repo-path the config dir defaults to the home dir by design: that default is what the test asserts
    expect(resolveConfigDir({ APP_CORE_PROFILE: 'prod' })).toBe(path.join(os.homedir(), '.config', 'app-core'));
    expect(resolvePort({})).toBe(PROFILE_DEFAULTS.dev.port);
    expect(resolvePort({ APP_CORE_PROFILE: 'prod' })).toBe(DEFAULT_PORT);
    expect(PROFILE_DEFAULTS.dev.port).not.toBe(PROFILE_DEFAULTS.prod.port);
  });
  it('lets the explicit variables win in both profiles', () => {
    expect(resolveConfigDir({ APP_CORE_PROFILE: 'dev', APP_CORE_CONFIG_DIR: '/x' })).toBe('/x');
    expect(resolvePort({ APP_CORE_PROFILE: 'dev', APP_CORE_PORT: '5000' })).toBe(5000);
  });
});
