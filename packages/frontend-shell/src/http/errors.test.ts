import { describe, expect, it } from 'vitest';
import { getErrorMessage, UNREACHABLE_SERVER_MESSAGE } from './errors';

describe('getErrorMessage', () => {
  it('gives the message of an error and the text of anything else', () => {
    expect(getErrorMessage(new Error('boom'))).toBe('boom');
    expect(getErrorMessage('plain')).toBe('plain');
  });

  // A toast "Could not unlock sensitive actions: Failed to fetch" (x5) told nothing: the server was restarting (the dev server restarts for about a
  // minute when the dsl packages change). The browser words differ, the advice is the same.
  it.each([
    ['Chrome', 'Failed to fetch'],
    ['Firefox', 'NetworkError when attempting to fetch resource.'],
    ['Safari', 'Load failed'],
  ])('says the server does not answer, and what to do, for the network failure of %s', (_browser, message) => {
    const text = getErrorMessage(new TypeError(message));
    expect(text).toBe(UNREACHABLE_SERVER_MESSAGE);
    expect(text).toContain('does not answer');
    expect(text).toMatch(/retry|try again/i);
    expect(text).not.toContain('Failed to fetch');
  });

  it('keeps the message of a failure that is not a network failure of fetch', () => {
    expect(getErrorMessage(new Error('Failed to fetch dynamically imported module: /x.mjs'))).toBe('Failed to fetch dynamically imported module: /x.mjs');
    expect(getErrorMessage(new TypeError('x is not a function'))).toBe('x is not a function');
    // Only the TypeError a fetch rejects with is a network failure: a plain Error with the same words is someone's own message.
    expect(getErrorMessage(new Error('Failed to fetch'))).toBe('Failed to fetch');
  });
});
