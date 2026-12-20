import { describe, expect, it } from 'vitest';
import * as os from 'node:os';
import * as path from 'node:path';
import { resolveProfile, PROFILE_DEFAULTS } from '../src/profile.js';
import { resolveConfigDir } from '../src/configDir.js';
import { resolvePort, DEFAULT_PORT } from '../src/port.js';

describe('profile (prod | dev: two app-cores that share nothing)', () => {
  it('is prod unless APP_CORE_PROFILE says dev', () => {
    expect(resolveProfile({})).toBe('prod');
    expect(resolveProfile({ APP_CORE_PROFILE: '' })).toBe('prod');
    expect(resolveProfile({ APP_CORE_PROFILE: 'prod' })).toBe('prod');
    expect(resolveProfile({ APP_CORE_PROFILE: 'dev' })).toBe('dev');
  });
  it('refuses any other value, naming the valid ones (a typo must not land on the prod app)', () => {
    expect(() => resolveProfile({ APP_CORE_PROFILE: 'staging' })).toThrow(/APP_CORE_PROFILE.*"staging".*prod.*dev/s);
  });
  it('gives each profile its own config dir (pin, auth, logs, modules) and port', () => {
    expect(resolveConfigDir({})).toBe(path.join(os.homedir(), '.config', 'app-core'));
    expect(resolveConfigDir({ APP_CORE_PROFILE: 'dev' })).toBe(path.join(os.homedir(), '.config', 'app-core-dev'));
    expect(resolvePort({})).toBe(DEFAULT_PORT);
    expect(resolvePort({ APP_CORE_PROFILE: 'dev' })).toBe(PROFILE_DEFAULTS.dev.port);
    expect(PROFILE_DEFAULTS.dev.port).not.toBe(PROFILE_DEFAULTS.prod.port);
  });
  it('lets the explicit variables win in both profiles', () => {
    expect(resolveConfigDir({ APP_CORE_PROFILE: 'dev', APP_CORE_CONFIG_DIR: '/x' })).toBe('/x');
    expect(resolvePort({ APP_CORE_PROFILE: 'dev', APP_CORE_PORT: '5000' })).toBe(5000);
  });
});
