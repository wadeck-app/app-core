import type { Fetcher } from '@wadeck-app/app-core-sdk/host-types';
import { getAccessToken } from '../auth/session/accessToken.js';
import { choosePin, elevate } from '../auth/session/elevation.js';
import { csrfHeaderFor, dropCsrfToken, isCsrfInvalid, moduleOfPath, refusalCode, refusalMessage } from './csrf.js';
import { moduleBuildHeader, noteAnswerBuild } from './moduleBuild.js';
import { fetchWithRetry } from './fetchRetry.js';

// What the user reads when the answer has no usable body: where it came from, the status, and the usual cause. A dev proxy (Vite on
// 5173 to app-core on 4850) answers an empty 500 while its target is down or restarting.
function noBodyMessage(method: string, path: string, status: number, statusText: string): string {
  return `${method} ${path} answered ${status}${statusText === '' ? '' : ` ${statusText}`} with no JSON body. app-core or the module backend may be restarting or down: retry in a few seconds, and read the server log if it persists.`;
}

// dsl-renderer's Fetcher receives a free-form "METHOD /path" string and does
// zero base-path resolution itself -- that is entirely this function's job.
// app-core's module routes are already absolute (/api/modules/<id>/...), so no
// prefix is needed; same-origin fetch resolves them correctly as-is.
export const fetcher: Fetcher = async (
  url: string,
  _params?: Record<string, string>,
  body?: unknown,
  extraHeaders?: Record<string, string>,
): Promise<unknown> => {
  const spaceIdx = url.indexOf(' ');
  const method = spaceIdx >= 0 ? url.slice(0, spaceIdx) : 'GET';
  const path = spaceIdx >= 0 ? url.slice(spaceIdx + 1) : url;
  // A request that changes something always carries a JSON body, `{}` when the action has none (a row or batch action without a form):
  // without a Content-Type the browser sends a "simple" cross-site request, and the write guards of the modules (project, agent-manager)
  // answer 415 to it. A GET or a HEAD sends nothing.
  const readOnly = method === 'GET' || method === 'HEAD';
  const payload = body !== undefined ? body : readOnly ? undefined : {};
  // The access token of the PIN goes to this app only (a path of this origin), never to another address.
  // Decided the way the browser will resolve it: it reads a backslash as a slash and drops tabs and newlines, so "/\evil.com/x" goes to
  // evil.com. A path that is not an explicit address (scheme:) and still leaves this origin is refused, with no request at all.
  let sameOrigin = false;
  try {
    sameOrigin = new URL(path, window.location.origin).origin === window.location.origin;
  } catch {
    sameOrigin = false;
  }
  if (!sameOrigin && !/^[a-z][a-z0-9+.-]*:/i.test(path)) {
    throw new Error(`Refused ${method} ${JSON.stringify(path)}: it would be sent to another origin than ${window.location.origin}, and the PIN session must not leave this app. Use a path of this app such as /api/modules/<id>/...`);
  }
  const moduleId = sameOrigin ? moduleOfPath(path) : undefined;
  // Read once for the call: a request repeated (PIN, CSRF) after an update is still the one the user made before it, and is refused, not replayed.
  const build = readOnly ? undefined : moduleBuildHeader(moduleId);
  const send = async (): Promise<{ res: Response; text: string; data: unknown; parsed: boolean }> => {
    const token = sameOrigin ? getAccessToken() : undefined;
    // The CSRF token of a module that declares a csrf route (csrf.ts); an explicit header of the caller still wins.
    const csrf = sameOrigin ? await csrfHeaderFor(method, path, token) : undefined;
    // A read rides out a restart of app-core (fetchRetry.ts); a write is sent once.
    const res = await fetchWithRetry(path, {
      method,
      headers: {
        ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token !== undefined ? { Authorization: `Bearer ${token}` } : {}),
        ...csrf,
        ...build,
        ...extraHeaders,
      },
      body: payload !== undefined ? JSON.stringify(payload) : undefined,
    });
    noteAnswerBuild(moduleId, res);
    if (res.status === 204) {
      return { res, text: '', data: undefined, parsed: false };
    }
    // The status is read before the body: an answer without JSON must still say what happened.
    const text = await res.text();
    let data: unknown;
    let parsed = false;
    if (text.trim() !== '') {
      try {
        data = JSON.parse(text);
        parsed = true;
      } catch {
        // Not JSON (a proxy's plain-text error, an HTML page): reported below with its status.
      }
    }
    return { res, text, data, parsed };
  };
  let attempt = await send();
  // The token of the module is stale: fetch a new one and repeat the call ONCE (csrf-required, no token sent, is the caller's to read).
  // Checked again after the PIN retries below: a module restarted behind a page left open answers csrf-invalid to the request repeated with
  // the new session as well (the first answer was the PIN refusal, the CSRF check came after it).
  const repeatOnStaleCsrf = async (): Promise<void> => {
    if (sameOrigin && isCsrfInvalid(attempt.res.status, attempt.data)) {
      dropCsrfToken(path);
      attempt = await send();
    }
  };
  await repeatOnStaleCsrf();
  let pinRetried = false;
  // A route a module declared sensitive wants the PIN: get an access token (refresh cookie, else the PIN dialog), then repeat the
  // request ONCE. A second refusal is an error like any other: no loop.
  if (sameOrigin && attempt.res.status === 401 && (attempt.data as { error?: unknown } | undefined)?.error === 'elevation-required') {
    await elevate();
    attempt = await send();
    pinRetried = true;
  } else if (sameOrigin && attempt.res.status === 403 && (attempt.data as { error?: unknown } | undefined)?.error === 'pin-not-set') {
    // No PIN exists: the "Choose a PIN" dialog, then the request is repeated once with the new session.
    await choosePin();
    attempt = await send();
    pinRetried = true;
  }
  // Only after a PIN retry: without one, the first check above was the only chance and a second csrf-invalid is an error (no loop).
  if (pinRetried) {
    await repeatOnStaleCsrf();
  }
  const { res, text, data, parsed } = attempt;
  if (res.status === 204) {
    return undefined;
  }
  if (!res.ok) {
    // The text of the refusal, whether the module answers { error, message } or the nested { ok: false, error: { code, message } }.
    const reason = parsed ? refusalMessage(data) : undefined;
    if (reason === undefined) {
      throw Object.assign(new Error(noBodyMessage(method, path, res.status, res.statusText)), { status: res.status });
    }
    // `code`: the refusal code of the answer (`agent-busy`, `csrf-invalid`...; `pin-not-set` and `elevation-required` open the dialog first), so a module tests it instead of reading the message.
    const code = refusalCode(data);
    throw Object.assign(new Error(reason), { status: res.status, ...(code === undefined ? {} : { code }) });
  }
  if (!parsed) {
    // A successful answer with nothing in it is a valid "no content"; one that is not JSON is a wrong target (an HTML page for an API route).
    if (text.trim() === '') {
      return undefined;
    }
    throw Object.assign(new Error(`${method} ${path} answered ${res.status} but not with JSON (content-type "${res.headers.get('content-type') ?? 'none'}"): the address may not be an app-core route.`), { status: res.status });
  }
  return data;
};
