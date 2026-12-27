import { getErrorMessage } from './errors.js';
// A failure the shell shows only in the browser console (a lib that did not load, a component that failed to render) leaves no trace once the tab is
// closed. It is told to the server (POST /api/client-log), whose log survives: `orch job app-core-dev logs`, or the terminal of `serve`.
export type ClientReportKind = 'lib-load' | 'render';

const said = new Set<string>();
const MAX_REMEMBERED = 200;
// How much of the component stack goes with a render failure: the nearest components are the useful ones.
const STACK_LINES = 4;

/** Test hook: forget what was already reported. */
export function resetClientReports(): void {
  said.clear();
  installed = false;
}

// Once per page load for the same failure: a component that fails on every render would otherwise post on every render.
export function reportClientError(kind: ClientReportKind, message: string, module?: string): void {
  const key = `${kind}|${module ?? ''}|${message}`;
  if (said.has(key) || said.size >= MAX_REMEMBERED) {
    return;
  }
  said.add(key);
  const body = JSON.stringify({ kind, ...(module === undefined ? {} : { module }), message });
  // Best effort: reporting must never break the page it reports about, but its own failure is said (once, in the console).
  void fetch('/api/client-log', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch((err: unknown) => {
    console.warn(`[shell] could not report a ${kind} failure to the server (POST /api/client-log): ${getErrorMessage(err)}`);
  });
}

// The nearest components of a component stack (React's `info.componentStack`), as lines: the useful ones.
export const stackStart = (componentStack: string | null | undefined): string =>
  (componentStack ?? '').split('\n').filter((line) => line.trim() !== '').slice(0, STACK_LINES).join('\n');

// The renderer logs the failure of a component with console.error(`[<type>] failed to render: ${message}`, error, componentStack) and has no hook.
const RENDER_FAILURE = /^\[([^\]]+)\] failed to render:/;
let installed = false;

export function installRenderErrorReporting(): void {
  if (installed) {
    return;
  }
  installed = true;
  const original = console.error.bind(console);
  console.error = (...args: unknown[]): void => {
    original(...args);
    const first = args[0];
    const match = typeof first === 'string' ? RENDER_FAILURE.exec(first) : null;
    if (typeof first === 'string' && match !== null) {
      const type = match[1] ?? '';
      const stack = args.find((arg): arg is string => typeof arg === 'string' && arg !== first && arg.includes('\n    at '));
      const where = stack === undefined ? '' : `\n${stackStart(stack)}`;
      reportClientError('render', `${first}${where}`, type.includes(':') ? type.split(':')[0] : undefined);
    }
  };
}
