import { describe, expect, it } from 'vitest';
import { SourceManifestSchema } from '../src/manifest/manifest.js';

const parse = (page: Record<string, unknown>) =>
  SourceManifestSchema.safeParse({ id: 'task', extensionPoints: [{ kind: 'page', slot: 'route', view: { type: 'inline', value: {} }, ...page }] });
const problems = (page: Record<string, unknown>): string => parse(page).error?.issues.map((i) => i.message).join(' ') ?? '';

describe('manifest "crumb"', () => {
  it('is accepted on a page whose path ends with a parameter', () => {
    expect(problems({ path: '/projects/:id', crumb: { route: '/projects/:id/name', field: 'name' } })).toBe('');
  });

  it('is refused without a parameter at the end, or with a parameter the page does not have', () => {
    expect(problems({ path: '/projects', crumb: { route: '/name' } })).toContain('ends with a ":param"');
    expect(problems({ path: '/projects/:id', crumb: { route: '/projects/:other' } })).toContain('has no such parameter');
  });
});
