import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALERT_EVENT, ALERT_STORE, ALERT_TONES, parseAlert } from './alert.js';

// The shell keeps its own copy of packages/app-core-sdk/src/alerts/alertSpec.ts (a module's bundle and the shell share no app-core code, only the window).
describe('alert: the words of the shell are the words of the SDK', () => {
  const body = (file: string): string => {
    const source = fs.readFileSync(file, 'utf8');
    return source.slice(source.indexOf('export const ALERT_TONES'));
  };

  it('is the same code, from the first export on (only the header comment differs)', () => {
    const sdk = body(path.join(process.cwd(), '..', 'app-core-sdk', 'src', 'alerts', 'alertSpec.ts'));
    const shell = body(path.join(process.cwd(), 'src', 'alerts', 'alert.ts'));
    expect(shell).toBe(sdk);
  });

  it('has the words the SDK sends', () => {
    expect([...ALERT_TONES]).toEqual(['info', 'success', 'warning', 'danger']);
    expect(ALERT_EVENT).toBe('app-core:alert');
    expect(ALERT_STORE).toBe('__appCoreAlerts');
  });

  it('judges values like the SDK', () => {
    expect(parseAlert({ tone: 'blue', title: 'x' })).toEqual({ problem: '"tone" is "blue"; it is one of info, success, warning, danger' });
    expect(parseAlert({ tone: 'info', title: 'x', progress: 2 })).toEqual({ problem: '"progress" is 2, not a number from 0 to 1 (0.4 for 40 %)' });
  });

  it('has the SDK write the event and the store the shell listens to', () => {
    const sdk = fs.readFileSync(path.join(process.cwd(), '..', 'app-core-sdk', 'src', 'alerts', 'alerts.ts'), 'utf8');
    expect(sdk).toContain('ALERT_EVENT');
    expect(sdk).toContain('ALERT_STORE');
  });
});
