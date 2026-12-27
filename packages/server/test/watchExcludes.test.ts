import { describe, expect, it } from 'vitest';
import { serverWatchExcludes } from '../dev/watchExcludes.mjs';

// `npm run dev:all` runs the server under `tsx watch`. tsx watches the folder of every file the server loads, and on Windows a watched folder
// cannot be renamed: a module installed by `<cli> cli update` (swapped in by renaming its folder) made that update fail with EPERM for as long as
// dev:all ran. The installed modules must stay out of the watch.
describe('serverWatchExcludes', () => {
  it('excludes the folder of the global npm packages, where `<cli> cli update` installs modules', () => {
    // violations-suppress: shared/no-out-of-repo-path a Windows path is the text under test (never read from disk)
    expect(serverWatchExcludes({ globalNodeModules: 'C:\\App\\nvm\\v24.22.1\\node_modules', registryEntries: [] })).toEqual(['C:/App/nvm/v24.22.1/node_modules/**']);
  });

  it('excludes the folder of every module registered from a file, whatever the slashes, once', () => {
    const entries = [
      // violations-suppress: shared/no-out-of-repo-path a Windows path is the text under test (never read from disk)
      { id: 'flow', source: { type: 'file', path: 'C:\\Dev\\flow\\dist-module\\manifest.json' } },
      // violations-suppress: shared/no-out-of-repo-path a Windows path is the text under test (never read from disk)
      { id: 'flow-chart', source: { type: 'file', path: 'C:/Dev/flow/dist-module/manifest.json' } },
      { id: 'queue', source: { type: 'file', path: '/home/me/queue/dist/manifest.json' } },
    ];
    // violations-suppress: shared/no-out-of-repo-path a Windows path is the text under test (never read from disk)
    expect(serverWatchExcludes({ registryEntries: entries })).toEqual(['C:/Dev/flow/dist-module/**', '/home/me/queue/dist/**']);
  });

  // A module updated by its owner lands in a NEW version folder under <config>/<id>/app-module/: excluding the folder of the registered version only
  // let the next version restart the server (task then machine on 2026-12-08, the second restart never finished and held port 4850).
  it('excludes the whole app-module folder of an installed module, so a version installed later is excluded too', () => {
    const entries = [
      // violations-suppress: shared/no-out-of-repo-path a Windows path is the text under test (never read from disk)
      { id: 'task', source: { type: 'file', path: String.raw`C:\Users\me\.config\task\app-module\2026.12.8-258-5716682b\manifest.json` } },
      // violations-suppress: shared/no-out-of-repo-path a Windows path is the text under test (never read from disk)
      { id: 'task-again', source: { type: 'file', path: 'C:/Users/me/.config/task/app-module/2026.12.8-259-aaaa/manifest.json' } },
    ];
    // violations-suppress: shared/no-out-of-repo-path a Windows path is the text under test (never read from disk)
    expect(serverWatchExcludes({ registryEntries: entries })).toEqual(['C:/Users/me/.config/task/app-module/**']);
  });

  // A CLI that installs a module for the first time, or one that moves its copy (flow: ~/.config/flow/app-module/<id>/<version>), is not in the registry
  // when dev:all starts: its folder must already be out of the watch (a flow update restarted the server on 2026-12-09).
  it('excludes the app-module folder of every CLI under the config root, registered or not yet', () => {
    // violations-suppress: shared/no-out-of-repo-path a Windows path is the text under test (never read from disk)
    expect(serverWatchExcludes({ configRoot: 'C:\\Users\\me\\.config', registryEntries: [] })).toEqual(['C:/Users/me/.config/*/app-module/**']);
  });

  it('excludes the whole app-module folder when the version sits under a module id (<cli>/app-module/<id>/<version>)', () => {
    // violations-suppress: shared/no-out-of-repo-path a Windows path is the text under test (never read from disk)
    const entries = [{ id: 'flow-chart', source: { type: 'file', path: 'C:/Users/me/.config/flow/app-module/flow-chart/2026.12.9-1171-d5c40741/manifest.json' } }];
    // violations-suppress: shared/no-out-of-repo-path a Windows path is the text under test (never read from disk)
    expect(serverWatchExcludes({ registryEntries: entries })).toEqual(['C:/Users/me/.config/flow/app-module/**']);
  });

  // A module registered after dev:all started (machine, 2026-12-20: its repo's dist-module) is not in the registry read at start: every rebuild of its
  // dist-module restarted the whole server. tsx matches an exclude against the path relative to its cwd, so only an absolute glob reaches a folder outside
  // it (measured: "**/dist-module/**" does not, "<abs>/**/dist-module/**" does).
  it('excludes every dist-module folder under the workspace root, registered or not yet', () => {
    // violations-suppress: shared/no-out-of-repo-path a Windows path is the text under test (never read from disk)
    expect(serverWatchExcludes({ workspaceRoot: 'C:\\Workspace_Tooling', registryEntries: [] })).toEqual(['C:/Workspace_Tooling/**/dist-module/**']);
  });

  it('ignores a registry entry that has no file source, and a missing global folder', () => {
    expect(serverWatchExcludes({ globalNodeModules: undefined, registryEntries: [{ id: 'x', source: { type: 'url', path: 'https://x' } }, { id: 'y' }] })).toEqual([]);
  });
});
