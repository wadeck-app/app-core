import { describe, expect, it } from 'vitest';
import { MAX_PIN_LENGTH, MIN_PIN_LENGTH } from '@wadeck-app/app-core-server/auth/pin';
import { helpText, isHelpRequest, isVersionFlag, updatePlan } from './help.js';

describe('isHelpRequest', () => {
  it('is a request for help with --help or -h anywhere, and with the word help', () => {
    expect(isHelpRequest(['update', '--help'])).toBe(true);
    expect(isHelpRequest(['dev', './mod', '--watch', '-h'])).toBe(true);
    expect(isHelpRequest(['--help'])).toBe(true);
    expect(isHelpRequest(['-h'])).toBe(true);
    expect(isHelpRequest(['help'])).toBe(true);
    expect(isHelpRequest(['help', 'dev'])).toBe(true);
  });

  it('is not one otherwise (no arguments keeps the old usage error)', () => {
    expect(isHelpRequest([])).toBe(false);
    expect(isHelpRequest(['update'])).toBe(false);
    expect(isHelpRequest(['check', './mod'])).toBe(false);
  });
});

describe('helpText', () => {
  it('gives the usage and what the command changes, for every command', () => {
    for (const command of ['validate', 'init', 'check', 'package', 'install-local', 'dev', 'serve', 'startup', 'pin', 'tray', 'version', 'update', 'self-check']) {
      const text = helpText([command, '--help']);
      expect(text, command).toMatch(new RegExp(`^app-core-cli ${command}`));
      expect(text.split('\n').filter((l) => l.trim() !== '').length, command).toBeGreaterThanOrEqual(2);
    }
  });

  it('says that pin set chooses the PIN of sensitive actions, per machine, typed hidden', () => {
    const text = helpText(['pin', '--help']);
    expect(text).toContain('app-core-cli pin <set|status>');
    expect(text).toContain('per machine');
    expect(text).toContain('never taken from the command line');
    expect(helpText(['--help'])).toContain('  pin ');
  });

  it('states the PIN length rule of the server (both limits), so a rule change shows here', () => {
    const text = helpText(['pin', '--help']);
    expect(text).toContain(`${MIN_PIN_LENGTH} to ${MAX_PIN_LENGTH} characters`);
    expect(text).not.toContain('at least 6');
  });

  it('says that update installs a release, so nobody learns it by running it', () => {
    expect(helpText(['update', '--help'])).toContain('Installs the latest published release');
  });

  it('lists the commands for the bare request, and names an unknown command', () => {
    const list = helpText(['--help']);
    expect(list).toContain('Commands:');
    expect(list).toContain('update');
    expect(list).not.toContain('tray');
    expect(helpText(['help', 'frobnicate'])).toContain('Unknown command "frobnicate".');
  });
});

describe('helpText: the standalone application guide', () => {
  it('is printed by "help standalone" and by "serve --module <dir> --help", not by the general page of serve', () => {
    const guide = helpText(['help', 'standalone']);
    expect(helpText(['serve', '--module', './dist-module', '--help'])).toBe(guide);
    expect(helpText(['serve', '--help'])).not.toBe(guide);
    expect(helpText(['serve', '--help'])).toContain('app-core-cli help standalone');
  });

  it('gives the steps, every option of the case, how it is shipped and what is not covered', () => {
    const guide = helpText(['help', 'standalone']);
    for (const part of ['app-core-cli check', 'app-core-cli package', 'serve --module', '--config-dir', '--port', '--no-tray', '--no-update', 'APP_CORE_CLI_NO_UPDATE=1', 'createRequire', 'dist-module', 'slot": "nav"', 'Not covered']) {
      expect(guide, part).toContain(part);
    }
  });

  it('is listed among the guides of the bare request, without naming the internal tray command', () => {
    const list = helpText(['--help']);
    expect(list).toContain('Guides (app-core-cli help <guide>):');
    expect(list).toContain('standalone');
    expect(list).not.toContain('tray');
  });
});

describe('isVersionFlag', () => {
  it('accepts --version, -v and -V, and nothing else', () => {
    for (const flag of ['--version', '-v', '-V']) {
      expect(isVersionFlag(flag), flag).toBe(true);
    }
    for (const other of ['version', '--ver', '-version', '--v', undefined]) {
      expect(isVersionFlag(other), String(other)).toBe(false);
    }
  });

  it('is announced in the list of commands', () => {
    expect(helpText(['--help'])).toContain('app-core-cli --version');
  });
});

describe('updatePlan', () => {
  it('says what update will do, which version it starts from, and how to read about it first', () => {
    const plan = updatePlan('@wadeck-app/app-core-cli', '2026.10.31-12-abc');
    expect(plan).toContain('@wadeck-app/app-core-cli (installed: 2026.10.31-12-abc)');
    expect(plan).toContain('npm install -g');
    expect(plan).toContain('app-core-cli update --help');
  });
});
