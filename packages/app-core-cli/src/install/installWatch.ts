// `install-local --watch`: installs again on each source change, and takes the id back when something else registers it.
import { getErrorMessage } from '@wadeck-app/app-core-server/errors';
import { watchSources } from '#dev/watchSources.js';

const DEBOUNCE_MS = 300;
const REGISTRY_CHECK_MS = 2000;

export interface InstallWatchOptions {
  moduleDir: string;
  poll: boolean;
  // Packages and registers; reports its own failures.
  install: () => Promise<unknown>;
  // Where the id points now, compared with the local build.
  registration: () => 'local' | 'other' | 'reverted';
  revertCommand: string;
  stdout: { write(text: string): unknown };
  stderr: { write(text: string): unknown };
  // Ends the watch (Ctrl+C).
  signal: AbortSignal;
  debounceMs?: number;
  registryCheckMs?: number;
}

export function watchAndInstall(options: InstallWatchOptions): Promise<void> {
  const { stdout, stderr, signal } = options;
  return new Promise((resolve) => {
    let debounce: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let again = false;
    let stopped = false;
    // A takeover whose re-registration failed is not retried in a loop: the next source change tries again.
    let takeoverReported = false;

    const run = async (): Promise<void> => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      do {
        again = false;
        try {
          await options.install();
        } catch (err) {
          stderr.write(`install-local --watch: rebuild failed: ${getErrorMessage(err)}\n`);
        }
      } while (again && !stopped);
      running = false;
    };

    const stop = (): void => {
      if (stopped) {
        return;
      }
      stopped = true;
      clearTimeout(debounce);
      clearInterval(registryTimer);
      watcher.close();
      resolve();
    };

    const watcher = watchSources(options.moduleDir, {
      mode: options.poll ? 'poll' : 'auto',
      onChange: () => {
        clearTimeout(debounce);
        debounce = setTimeout(() => {
          takeoverReported = false;
          stdout.write('install-local --watch: change detected, rebuilding...\n');
          void run();
        }, options.debounceMs ?? DEBOUNCE_MS);
      },
      onError: (message) => stderr.write(`install-local --watch: ${message}\n`),
    });

    const registryTimer = setInterval(() => {
      if (running) {
        return;
      }
      let state: ReturnType<InstallWatchOptions['registration']>;
      try {
        state = options.registration();
      } catch (err) {
        stderr.write(`install-local --watch: ${getErrorMessage(err)}\n`);
        return;
      }
      if (state === 'reverted') {
        stdout.write('install-local --watch: the local install was reverted, watch stopped.\n');
        stop();
      } else if (state === 'other' && !takeoverReported) {
        takeoverReported = true;
        stderr.write(`warning: the id was registered again from another path (the module daemon does it at its start): registering the local build again. To keep the other one, stop this watch and run: ${options.revertCommand}\n`);
        void run();
      } else if (state === 'local') {
        takeoverReported = false;
      }
    }, options.registryCheckMs ?? REGISTRY_CHECK_MS);

    stdout.write(`${watcher.description}. Ctrl+C to stop (the local build stays registered; go back with: ${options.revertCommand}).\n`);
    signal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) {
      stop();
    }
  });
}
