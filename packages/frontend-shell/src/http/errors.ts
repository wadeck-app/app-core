// What the browsers say when `fetch` cannot reach the server at all (a TypeError, never an HTTP status): Chrome, Firefox, Safari.
const NETWORK_FAILURE = /^(Failed to fetch|NetworkError when attempting to fetch resource\.?|Load failed)$/;

export const UNREACHABLE_SERVER_MESSAGE =
  'the app-core server does not answer (it may be restarting after an update, which takes up to a minute, or stopped): wait a moment and retry; if it keeps failing, check that app-core is running';

export function getErrorMessage(err: unknown): string {
  // violations-suppress: ts/no-err-message-direct this is getErrorMessage itself
  if (err instanceof TypeError && NETWORK_FAILURE.test(err.message)) {
    return UNREACHABLE_SERVER_MESSAGE;
  }
  // violations-suppress: ts/no-err-message-direct this is getErrorMessage itself
  return err instanceof Error ? err.message : String(err);
}
