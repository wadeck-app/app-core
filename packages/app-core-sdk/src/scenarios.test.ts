import { describe, expect, it } from 'vitest';
import { compileRoutes, defineScenarios, matchScenarioRoute, type ScenarioDefinition } from './scenarios.js';

const ok = () => ({ body: {} });
const scenario = (over: Partial<ScenarioDefinition> = {}): ScenarioDefinition => ({ id: 'pending', label: 'One pending', create: () => ({ routes: { 'GET /api/modules/m/items': ok } }), ...over });

describe('defineScenarios', () => {
  it('returns the scenarios it was given, in order', () => {
    const list = [scenario({ id: 'a' }), scenario({ id: 'b' })];
    expect(defineScenarios(list).map((s) => s.id)).toEqual(['a', 'b']);
  });

  it('refuses an id that is not kebab-case, naming it and saying what to write', () => {
    expect(() => defineScenarios([scenario({ id: 'One Pending' })])).toThrow(/"One Pending".*lower case letters, digits and "-"/s);
  });

  it('refuses two scenarios with the same id', () => {
    expect(() => defineScenarios([scenario({ id: 'a' }), scenario({ id: 'a' })])).toThrow(/"a".*twice/s);
  });

  it('refuses an empty label, which is the text of the dock', () => {
    expect(() => defineScenarios([scenario({ label: ' ' })])).toThrow(/"pending".*label/s);
  });

  it('refuses the id "real", which is the dock choice that means "no scenario"', () => {
    expect(() => defineScenarios([scenario({ id: 'real' })])).toThrow(/"real".*reserved/s);
  });

  it('refuses a page that is not an address of the module ("/candidacies")', () => {
    expect(() => defineScenarios([scenario({ pages: ['candidacies'] })])).toThrow(/"candidacies".*start with "\/"/s);
  });
});

describe('compileRoutes and matchScenarioRoute', () => {
  const routes = compileRoutes({
    'GET /api/modules/m/items': () => ({ body: 'list' }),
    'GET /api/modules/m/items/:id': () => ({ body: 'one' }),
    'POST /api/modules/m/items/:id/approve': () => ({ body: 'approved' }),
  });

  it('matches a fixed route on the method and the path, whatever the query string', () => {
    expect(matchScenarioRoute(routes, 'GET', '/api/modules/m/items')?.params).toEqual({});
    expect(matchScenarioRoute(routes, 'get', '/api/modules/m/items')).toBeDefined();
  });

  it('reads ":param" segments, decoded', () => {
    expect(matchScenarioRoute(routes, 'GET', '/api/modules/m/items/a%20b')?.params).toEqual({ id: 'a b' });
    expect(matchScenarioRoute(routes, 'POST', '/api/modules/m/items/7/approve')?.params).toEqual({ id: '7' });
  });

  it('does not match another method, another length, or a trailing segment', () => {
    expect(matchScenarioRoute(routes, 'DELETE', '/api/modules/m/items/7')).toBeUndefined();
    expect(matchScenarioRoute(routes, 'GET', '/api/modules/m/items/7/approve')).toBeUndefined();
    expect(matchScenarioRoute(routes, 'GET', '/api/modules/m')).toBeUndefined();
  });

  it('prefers the fixed route over a parameter at the same place', () => {
    const both = compileRoutes({ 'GET /x/:id': () => ({ body: 'param' }), 'GET /x/new': () => ({ body: 'fixed' }) });
    expect(matchScenarioRoute(both, 'GET', '/x/new')?.handler({ method: 'GET', path: '/x/new', params: {}, query: new URLSearchParams(), body: undefined })).toEqual({ body: 'fixed' });
  });

  it('refuses a route key that is not "METHOD /path", naming the key', () => {
    expect(() => compileRoutes({ '/api/items': ok })).toThrow(/"\/api\/items".*METHOD \/path/s);
    expect(() => compileRoutes({ 'FETCH /api/items': ok })).toThrow(/"FETCH \/api\/items"/);
  });
});
