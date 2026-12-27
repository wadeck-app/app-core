import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installRenderErrorReporting, reportClientError, resetClientReports } from './clientReport';

// A page that fails to render or a lib that fails to load is told to the server (POST /api/client-log), whose log outlives the tab.
describe('clientReport', () => {
  let calls: Array<{ url: string; body: Record<string, unknown> }>;
  const originalError = console.error;

  beforeEach(() => {
    calls = [];
    resetClientReports();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> });
        return new Response(null, { status: 204 });
      }),
    );
  });
  afterEach(() => {
    console.error = originalError;
    vi.unstubAllGlobals();
  });

  it('posts the kind, the module and the message', () => {
    reportClientError('lib-load', 'Failed to load the components of module "machine"', 'machine');
    expect(calls).toEqual([{ url: '/api/client-log', body: { kind: 'lib-load', module: 'machine', message: 'Failed to load the components of module "machine"' } }]);
  });

  it('says a failure only once per page load, however often it happens (a render loop must not flood the server)', () => {
    for (let i = 0; i < 5; i += 1) {
      reportClientError('render', 'same', 'machine');
    }
    reportClientError('render', 'other', 'machine');
    expect(calls.map((call) => call.body['message'])).toEqual(['same', 'other']);
  });

  it('never throws when the server cannot be reached: reporting must not break the page', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(() => reportClientError('render', 'x')).not.toThrow();
    await Promise.resolve();
    await Promise.resolve();
    warn.mockRestore();
  });

  describe('installRenderErrorReporting', () => {
    it('forwards "[Type] failed to render" of the renderer, with the start of the component stack, and still logs it to the console', () => {
      const original = vi.fn();
      console.error = original;
      installRenderErrorReporting();
      const stack = ['', '    at Foo', '    at Bar', '    at Baz', '    at A', '    at B', '    at C', '    at D', '    at E'].join('\n');
      console.error('[machine:RequestsOverview] failed to render: Element type is invalid', new Error('x'), stack);
      expect(original).toHaveBeenCalledTimes(1);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.body['kind']).toBe('render');
      expect(calls[0]?.body['module']).toBe('machine');
      const message = String(calls[0]?.body['message']);
      expect(message).toContain('[machine:RequestsOverview] failed to render: Element type is invalid');
      expect(message).toContain('at Foo');
      expect(message).not.toContain('at E');
    });

    it('leaves every other console.error alone, and installs once', () => {
      const original = vi.fn();
      console.error = original;
      installRenderErrorReporting();
      installRenderErrorReporting();
      console.error('something else', 3);
      console.error('[DataTable] rows share the same "rowId"');
      expect(original).toHaveBeenCalledTimes(2);
      expect(calls).toEqual([]);
    });
  });
});
