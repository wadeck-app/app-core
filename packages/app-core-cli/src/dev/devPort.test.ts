import { describe, expect, it } from 'vitest';
import { devDefaultPort } from './dev.js';

describe('devDefaultPort', () => {
  it('follows APP_CORE_PORT, else the port of the profile (dev 4860 by default, prod 4850), so it never lands on the other app-core', () => {
    expect(devDefaultPort({})).toBe(4860);
    expect(devDefaultPort({ APP_CORE_PROFILE: 'prod' })).toBe(4850);
    expect(devDefaultPort({ APP_CORE_PROFILE: 'dev', APP_CORE_PORT: '5000' })).toBe(5000);
  });
  it('refuses a bad APP_CORE_PORT instead of using another port', () => {
    expect(() => devDefaultPort({ APP_CORE_PORT: 'abc' })).toThrow(/APP_CORE_PORT/);
  });
});
