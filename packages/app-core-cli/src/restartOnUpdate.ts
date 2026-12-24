import { watch, type FSWatcher } from 'node:fs';
import { getErrorMessage } from '@wadeck-app/app-core-server/errors';
import type { AppUpdateAnswer } from '@wadeck-app/app-core-server/appUpdate';

// The updater installs a new version into the package while this server keeps running the old code: without a restart the shell
// served the new files over the old server for days (CORE-93). Once the updater says it succeeded and the installed package differs
// from the running one, this server restarts itself (the health test of the staged server already passed: see docs/serve.md).
export const UPDATE_STATE_FILE = 'update-state.json';
// The updater writes the state file in several steps: one decision after the burst.
export const SETTLE_MS = 3000;

export interface RestartOnUpdateOptions {
  // False with `--no-update` (or APP_CORE_CLI_NO_UPDATE=1): nothing is watched.
  enabled: boolean;
  // The folder of the updater's files (the CLI config dir).
  updaterDir: string;
  // What `GET /api/app-update` answers now.
  describe: () => AppUpdateAnswer;
  // The restart of this server (idempotent: a second call while one is on its way does nothing).
  restart: () => void;
  // One line on the console of the job.
  log: (message: string) => void;
  // For tests.
  watchDir?: (dir: string, listener: (event: string, filename: string | null) => void) => Pick<FSWatcher, 'close' | 'on'>;
}

// Returns the function that stops it. Event driven: nothing polls.
export function startRestartOnUpdate(opts: RestartOnUpdateOptions): () => void {
  if (!opts.enabled) {
    return () => undefined;
  }
  const watchDir = opts.watchDir ?? ((dir, listener) => watch(dir, listener));
  let timer: NodeJS.Timeout | undefined;
  const decide = (): void => {
    timer = undefined;
    let answer: AppUpdateAnswer;
    try {
      answer = opts.describe();
    } catch (err) {
      opts.log(`app-core-cli serve: cannot tell whether an update is waiting for a restart (${getErrorMessage(err)}); restart this server by hand to use the installed version.`);
      return;
    }
    // Only a finished, successful install: not while the updater applies one, not after a failed one (the shell says so).
    if (answer.state === 'restart-needed' && answer.status === 'success') {
      opts.log(`app-core-cli serve: ${answer.installed ?? 'a new version'} is installed and this server runs ${answer.running ?? 'an older one'}: restarting to use it (--no-update turns this off).`);
      opts.restart();
    }
  };
  let watcher: Pick<FSWatcher, 'close' | 'on'>;
  try {
    watcher = watchDir(opts.updaterDir, (_event, filename) => {
      if (filename !== null && filename !== UPDATE_STATE_FILE) {
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(decide, SETTLE_MS);
      timer.unref();
    });
  } catch (err) {
    opts.log(`app-core-cli serve: cannot watch ${opts.updaterDir} for a finished update (${getErrorMessage(err)}); a new version is used after a restart you ask for (tray, or "Restart now" in the shell).`);
    return () => undefined;
  }
  watcher.on('error', (err) => {
    opts.log(`app-core-cli serve: the watch of ${opts.updaterDir} stopped (${getErrorMessage(err)}); a new version is used after a restart you ask for (tray, or "Restart now" in the shell).`);
  });
  return () => {
    clearTimeout(timer);
    watcher.close();
  };
}
