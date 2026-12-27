export function getErrorMessage(err: unknown): string {
  // violations-suppress: ts/no-err-message-direct this is getErrorMessage itself
  return err instanceof Error ? err.message : String(err);
}
