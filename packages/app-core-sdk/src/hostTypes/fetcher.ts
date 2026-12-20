// What the typed host types call to reach the server: the contract is the host's (dsl-renderer no longer makes HTTP calls nor exports this type).
// It resolves with the parsed answer, not a Response. Same signature as the one dsl-renderer used to export.
export type Fetcher = (
  url: string,
  params?: Record<string, string>,
  body?: unknown,
  headers?: Record<string, string>,
) => Promise<unknown>;
