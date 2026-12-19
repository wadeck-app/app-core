import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { jitterMaxFrom, registerRequestJitter } from '../src/requestJitter.js';

describe('jitterMaxFrom', () => {
  it('is 500 ms by default and takes APP_CORE_REQUEST_JITTER_MAX_MS, 0 turning it off', () => {
    expect(jitterMaxFrom({})).toBe(500);
    expect(jitterMaxFrom({ APP_CORE_REQUEST_JITTER_MAX_MS: '120' })).toBe(120);
    expect(jitterMaxFrom({ APP_CORE_REQUEST_JITTER_MAX_MS: '0' })).toBe(0);
  });

  it('refuses a value that is not a number of milliseconds, naming the variable', () => {
    for (const bad of ['abc', '-1', '1.5', '', '5000000']) {
      expect(() => jitterMaxFrom({ APP_CORE_REQUEST_JITTER_MAX_MS: bad })).toThrow(/APP_CORE_REQUEST_JITTER_MAX_MS/);
    }
  });
});

describe('registerRequestJitter', () => {
  async function appWith(options: { maxMs: number; random: () => number }) {
    const waited: number[] = [];
    const app = Fastify({ logger: false });
    registerRequestJitter(app, { ...options, sleep: async (ms) => void waited.push(ms) });
    app.get('/ping', async () => ({ ok: true }));
    return { app, waited };
  }

  it('waits a random time between 0 and the maximum before every route, whatever the method', async () => {
    const { app, waited } = await appWith({ maxMs: 500, random: () => 0.5 });
    const res = await app.inject({ method: 'GET', url: '/ping' });
    expect(res.statusCode).toBe(200);
    await app.inject({ method: 'GET', url: '/missing' });
    expect(waited).toEqual([250, 250]);
  });

  it('stays within [0, max] at the ends of the random range', async () => {
    const low = await appWith({ maxMs: 500, random: () => 0 });
    await low.app.inject({ method: 'GET', url: '/ping' });
    const high = await appWith({ maxMs: 500, random: () => 0.999999 });
    await high.app.inject({ method: 'GET', url: '/ping' });
    expect(low.waited).toEqual([0]);
    expect(high.waited[0]).toBeLessThanOrEqual(500);
    expect(high.waited[0]).toBeGreaterThanOrEqual(499);
  });

  it('adds nothing when the maximum is 0', async () => {
    const { app, waited } = await appWith({ maxMs: 0, random: () => 0.9 });
    const res = await app.inject({ method: 'GET', url: '/ping' });
    expect(res.statusCode).toBe(200);
    expect(waited).toEqual([]);
  });
});
