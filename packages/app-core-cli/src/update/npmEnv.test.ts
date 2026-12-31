import { describe, expect, it } from 'vitest';
import { dropInheritedNpmPrefix } from './npmEnv.js';

describe('dropInheritedNpmPrefix', () => {
  it('drops the prefix an npm script inherited, whatever its case', () => {
    const env: NodeJS.ProcessEnv = { npm_lifecycle_event: 'check', npm_config_prefix: '/p', NPM_CONFIG_GLOBAL_PREFIX: '/g', npm_config_registry: 'r' };
    dropInheritedNpmPrefix(env);
    expect(env).toEqual({ npm_lifecycle_event: 'check', npm_config_registry: 'r' });
  });

  it('keeps a prefix set outside npm', () => {
    const env: NodeJS.ProcessEnv = { NPM_CONFIG_PREFIX: '/mine' };
    dropInheritedNpmPrefix(env);
    expect(env).toEqual({ NPM_CONFIG_PREFIX: '/mine' });
  });
});
