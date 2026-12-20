import type { SourceEmitter, SourceType } from '@wadeck-app/dsl-renderer';

// The `shell` source type: `$type: shell`, `name: <key>`. The pages of the app itself (Modules, A/B tests, see ShellPage) read what the shell
// already holds in memory, not a route: the answer is `data[name]`. Not checked by `app-core check` (those pages are not a module's).
export function createShellSourceType(data: Readonly<Record<string, unknown>>): SourceType {
  const known = (): string => Object.keys(data).join(', ') || 'none';
  return {
    specKeys: ['name'],
    validate(entry, spec) {
      const name = spec['name'];
      if (name === undefined) {
        return [{ message: `$sources.${entry}: "name" is required for $type: shell (known: ${known()}).` }];
      }
      if (typeof name !== 'string' || !(name in data)) {
        return [{ message: `$sources.${entry}: the shell has no data named ${JSON.stringify(name)} for this page (known: ${known()}).` }];
      }
      return [];
    },
    // The shell's own data has no declared contract: `unknown`, like the http type.
    typeOf: () => ({ typeExpr: 'unknown' }),
    subscribe(spec: Readonly<Record<string, unknown>>, _params: Readonly<Record<string, string>>, emit: SourceEmitter): () => void {
      const name = String(spec['name']);
      let cancelled = false;
      emit.loading();
      // A microtask, like any other source: the page never gets its data while it is still being set up.
      void Promise.resolve().then(() => {
        if (cancelled) {
          return;
        }
        if (name in data) {
          emit.data(data[name]);
        } else {
          emit.error(new Error(`The shell has no data named "${name}" for this page (known: ${known()}).`));
        }
      });
      return () => {
        cancelled = true;
      };
    },
  };
}
