#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import * as os from 'node:os';
import { CLI_VERSION } from './cliVersion.js';
import { validateManifestFile } from './common/validate.js';
import { DEV_USAGE, parseDevArgs, runDev } from './dev/dev.js';
import { runServe } from './serve/serve.js';
import { parseStartupArgs, runStartup } from './install/startup.js';
import { dropInheritedNpmPrefix } from './update/npmEnv.js';
import { wantsBackgroundUpdate } from './update/backgroundUpdate.js';
import { startPeriodicUpdate } from './update/periodicUpdate.js';
import { startRestartOnUpdate } from './update/restart/restartOnUpdate.js';
import { describeAppUpdate, resolveUpdateOptions } from '@wadeck-app/app-core-server/appUpdate';
import { checkModule, formatCheckIssues } from './check/check.js';
import { DEFAULT_OUT_DIR, packageModule, parsePackageArgs, resolveVersion } from './package/package.js';
import { parseLinkArgs } from './providers/providers.js';
import { INIT_USAGE, initModule, parseInitArgs } from './install/init.js';
import { shellWarningsForModule } from './serve/shellPreflight.js';
import { getErrorMessage } from '@wadeck-app/app-core-server/errors';
import { createRestartOnce, parseRestartExitCode, requireRestart } from './update/restart/restartOnce.js';
import { ConfigDir } from '@wadeck-app/shared-cli/ConfigDir';
import { UpdateManager } from '@wadeck-app/shared-cli/UpdateManager';
import { cliVersionCommand, cliUpdateCommand, warnUnknownArgs } from '@wadeck-app/shared-cli/CliMetaCommands';
import { readChannelFromConfig } from '@wadeck-app/shared-cli/ChannelConfig';
import { runSelfCheck } from '@wadeck-app/shared-cli';
import { startTray } from './tray/trayCommand.js';
import { readTrayBuildInfo } from './tray/buildInfo.js';
import { helpText, isHelpRequest, isVersionFlag, updatePlan } from './help/help.js';
import { devBuildRefusalMessage, isReleaseVersion } from '@wadeck-app/shared-cli/ReleaseVersion';
import { startNextServe } from './update/restart/restartSpawn.js';
import { runPin } from './install/pin.js';
import { runData } from './common/dataCopy.js';
import { runInstallLocal } from './install/installLocal.js';
import { readHidden } from './common/hiddenPrompt.js';
import { resolveConfigDir } from '@wadeck-app/app-core-server/configDir';

// Injected by esbuild at bundle time via define; falls back to dev placeholder.
const VERSION = CLI_VERSION;
const PKG_NAME = '@wadeck-app/app-core-cli';
const configDir = process.env['APP_CORE_CLI_CONFIG_DIR'] ?? ConfigDir.get('app-core-cli');
const bundlePath = process.env['LAUNCHER_BUNDLE_OVERRIDE'] ?? fileURLToPath(import.meta.url);
// Where this very file is. Not `dirname(bundlePath)`: a job started by the orchestrator inherits the orchestrator's own
// LAUNCHER_BUNDLE_OVERRIDE, which names the orchestrator's bundle, and the files next to it are not ours (the tray looked
// for build-info.json there).
const ownDir = dirname(fileURLToPath(import.meta.url));

// Spawns the detached updater (one check per 30 minutes, see shared-updater): at every start, and every 6 hours of a running `serve`.
function scheduleUpdate(): void {
  new UpdateManager(PKG_NAME).scheduleBackgroundUpdate(bundlePath, 'app-core-cli-updater.cjs', VERSION);
}

async function main(): Promise<void> {
  // Asking how a command works never runs it (nor schedules an update): `update --help` used to run the updater.
  if (isHelpRequest(process.argv.slice(2))) {
    process.stdout.write(helpText(process.argv.slice(2)));
    return;
  }
  // The short way to ask for the version: no update is scheduled and nothing is read from the network.
  if (isVersionFlag(process.argv[2])) {
    process.stdout.write(`${VERSION}\n`);
    return;
  }
  // `app-core-cli cli version | update`: the spelling every CLI of the family answers, and the one the updater calls (shared-updater tests a
  // staged package with `<bin> cli version` before switching to it: without it the update is abandoned and the old version stays).
  const given = process.argv.slice(2);
  if (given[0] === 'cli') {
    if (given[1] === 'version') {
      // Offline and quick: the health test has 15 s, no registry token and UPDATER_DISABLE=1. The published version is the `version` command's.
      process.stdout.write(`${PKG_NAME} ${VERSION}\n`);
      return;
    }
    if (given[1] !== 'update') {
      process.stderr.write(`app-core-cli cli: ${given[1] === undefined ? 'a subcommand is missing' : `unknown subcommand "${given[1]}"`}. Use "app-core-cli cli version" (the installed version) or "app-core-cli cli update" (the same as "app-core-cli update").\n`);
      process.exitCode = 1;
      return;
    }
    given.shift();
  }
  const [command, target, ...rest] = given;

  // Check for an update in the background on every real invocation (not
  // `self-check`, to avoid recursing into the just-installed binary
  // mid-verification). In dev mode (no bundled updater file) this is a
  // silent no-op, per UpdateManager's own documented behavior. A bundle built from the repository (not a CalVer release)
  // has its updater file too: the version is passed so that it spawns nothing and never starts an `npm install -g`.
  // `--no-update` (or APP_CORE_CLI_NO_UPDATE=1) is for an application that must stay on the version it was built with.
  const wantsUpdate = wantsBackgroundUpdate(command, process.argv.slice(2), process.env);
  if (wantsUpdate) {
    try {
      scheduleUpdate();
    } catch {
      // Never let a background-update scheduling failure block the actual command.
    }
  }

  if (command === 'validate') {
    if (!target) {
      console.error('Usage: app-core-cli validate <path-to-manifest.json>');
      process.exitCode = 1;
      return;
    }
    const json = rest.includes('--json');
    const result = validateManifestFile(target);
    if (result.ok) {
      // On stderr in both modes: --json keeps a stdout that is the manifest alone.
      for (const warning of result.warnings) {
        console.error(`warning: ${target}: ${warning}`);
      }
      if (json) {
        console.log(JSON.stringify(result.manifest));
      } else {
        console.log(`OK: ${target} is a valid manifest.`);
      }
    } else {
      if (json) {
        console.log(JSON.stringify({ error: result.message }));
      } else {
        console.error(result.message);
      }
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'init') {
    if (!target) {
      console.error(`Usage: ${INIT_USAGE}`);
      process.exitCode = 1;
      return;
    }
    try {
      const { id } = initModule(target, parseInitArgs(rest));
      console.log(`OK: created module "${id}" in ${target}. Next: app-core-cli check ${target}, then app-core-cli dev ${target} --watch.`);
    } catch (err) {
      console.error(`app-core-cli init failed: ${getErrorMessage(err)}`);
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'check') {
    if (!target) {
      console.error('Usage: app-core-cli check <module-dir> [--link <package>=<folder>]...');
      process.exitCode = 1;
      return;
    }
    try {
      const { issues, warnings } = await checkModule(target, { links: parseLinkArgs(rest) });
      if (issues.length > 0) {
        console.error(formatCheckIssues(target, issues));
        process.exitCode = 1;
        return;
      }
      console.log(`OK: ${target} follows the module layout and its manifest is valid.`);
      for (const warning of warnings) {
        console.error(`warning: ${warning}`);
      }
      for (const warning of await shellWarningsForModule(target)) {
        console.error(`warning: ${warning}`);
      }
    } catch (err) {
      console.error(`app-core-cli check failed: ${getErrorMessage(err)}`);
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'package') {
    if (!target) {
      console.error('Usage: app-core-cli package <module-dir> [--out <dir>] [--version <v>] [--link <package>=<folder>]...');
      process.exitCode = 1;
      return;
    }
    try {
      const args = parsePackageArgs(rest);
      const version = resolveVersion(args.version, process.env);
      const outDir = args.out ?? join(target, DEFAULT_OUT_DIR);
      const result = await packageModule({ moduleDir: target, outDir, version, links: args.links });
      for (const warning of [...result.warnings, ...(await shellWarningsForModule(target))]) {
        console.error(`warning: ${warning}`);
      }
      if (result.sheet !== undefined) {
        console.log(`stylesheet: ${result.sheet.removed} rules already in the shell are not shipped, ${result.sheet.kept} kept${result.sheet.kept === 0 ? ' (no stylesheet shipped)' : ''}`);
      }
      console.log(`OK: packaged ${target} (version ${version}) into ${result.outDir}`);
    } catch (err) {
      console.error(`app-core-cli package failed: ${getErrorMessage(err)}`);
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'install-local') {
    process.exitCode = await runInstallLocal([target, ...rest].filter((arg): arg is string => arg !== undefined), {
      env: process.env,
      stdout: process.stdout,
      stderr: process.stderr,
    });
    return;
  }

  if (command === 'dev') {
    if (!target) {
      console.error(`Usage: ${DEV_USAGE}`);
      process.exitCode = 1;
      return;
    }
    try {
      const args = parseDevArgs(rest);
      const handle = await runDev(target, {
        moduleId: args.moduleId,
        port: args.port,
        watch: args.watch,
        poll: args.poll,
        links: args.links,
        reset: args.reset,
        abTests: args.abTests,
        scenarios: args.scenarios,
        previousVersion: args.previousVersion,
        onRebuild: (result) => {
          if (result.ok) {
            console.log(`rebuild ok in ${Math.round(result.durationMs)} ms (${result.version})`);
            for (const warning of result.warnings) {
              console.error(`warning: ${warning}`);
            }
          } else {
            console.error(`rebuild failed after ${Math.round(result.durationMs)} ms, the previous version keeps serving unless noted below:\n${result.error}`);
          }
        },
        onWatchError: (message) => console.error(`watch error: ${message}`),
      });
      console.log(`app-core-cli dev: ${handle.url} (config dir ${handle.configDir}, kept between runs; --reset wipes it)`);
      if (args.abTests) {
        console.log('  --ab-tests: A/B test dock enabled; it is off without the flag');
      }
      if (args.scenarios) {
        console.log('  --scenarios: scenarios (mock backends of the modules) enabled; they are off without the flag');
      }
      if (handle.resetPerformed) {
        console.log(`  --reset: wiped ${handle.configDir} before starting`);
      }
      for (const mod of handle.modules) {
        console.log(`  ${mod.id} ${mod.version} [${mod.role}] ${mod.origin}`);
      }
      for (const warning of handle.warnings) {
        console.error(`warning: ${warning}`);
      }
      if (handle.startupFailure !== undefined) {
        console.error(`${handle.startupFailure}\nThe next successful rebuild replaces it.`);
      }
      if (handle.watch !== undefined) {
        console.log(`  ${handle.watch.description}; dependencies are not watched. Ctrl+C to stop.`);
      }
      let tray: Awaited<ReturnType<typeof startTray>> | null = null;
      const shutdown = (): void => {
        void (tray?.ok ? tray.companion.stop() : Promise.resolve())
          .then(() => handle.close())
          .then(
            () => process.exit(0),
            (err: unknown) => {
              console.error(`app-core-cli dev: shutdown failed: ${getErrorMessage(err)}`);
              process.exit(1);
            },
          );
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
      // Blue icon: a dev server. No update or restart entries, a module author restarts it from the terminal.
      if (!args.noTray) {
        tray = await startTray({ mode: 'dev', version: readTrayBuildInfo(ownDir).builtLabel, dslVersion: readTrayBuildInfo(ownDir).dslLabel, cliConfigDir: configDir, pkgName: PKG_NAME, updaterPath: '', getUrl: () => handle.url, onQuit: shutdown });
        if (!tray.ok) {
          console.warn(`app-core-cli dev: no tray icon: ${tray.reason}. Hide this warning with --no-tray.`);
        }
      }
    } catch (err) {
      console.error(`app-core-cli dev failed: ${getErrorMessage(err)}`);
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'serve') {
    const args = [target, ...rest].filter((arg): arg is string => arg !== undefined);
    warnUnknownArgs(args, ['--no-tray', '--no-update', '--ab-tests', '--scenarios', '--module', '--config-dir', '--port', '--restart-exit-code'], 'serve', new Set(['--module', '--config-dir', '--port', '--restart-exit-code']));
    try {
      const abTests = args.includes('--ab-tests');
      const scenarios = args.includes('--scenarios');
      const valueOf = (flag: string, example: string): string | undefined => {
        const at = args.indexOf(flag);
        if (at === -1) {
          return undefined;
        }
        const value = args[at + 1];
        if (value === undefined || value.startsWith('--')) {
          throw new Error(`${flag} needs a value, e.g. ${example}`);
        }
        return value;
      };
      const moduleArg = valueOf('--module', '--module ./dist-module');
      const configDirArg = valueOf('--config-dir', '--config-dir ./data');
      const portArg = valueOf('--port', '--port 4851');
      const portNumber = portArg === undefined ? undefined : Number(portArg);
      if (portNumber !== undefined && (!Number.isInteger(portNumber) || portNumber < 0 || portNumber > 65535)) {
        throw new Error(`--port needs a port number between 0 and 65535, got "${portArg}", e.g. --port 4851.`);
      }
      // A supervised server (an orch job with --retry-on-exit-codes <n>) is restarted by its supervisor: it exits with <n> instead of starting a detached child.
      const restartExitCode = parseRestartExitCode(valueOf('--restart-exit-code', '--restart-exit-code 75'));
      const serveNoUpdate = args.includes('--no-update') || process.env['APP_CORE_CLI_NO_UPDATE'] === '1';
      // Set once the tray and `stop` exist (below); the shell's "Restart now" (POST /api/app-update/restart) calls it, as the tray's Restart does.
      let restartServer: (() => void) | undefined;
      // What the update indicator of the shell reads, and what decides the restart after an update (restartOnUpdate.ts).
      const updateOptions = {
        // Only an installed release has a version to compare with its package.json; a bundle built from sources says so (state unknown).
        ...(isReleaseVersion(VERSION) ? { runningVersion: VERSION, packageDir: join(ownDir, '..') } : {}),
        updaterDir: configDir,
        restart: () => requireRestart(restartServer),
      };
      const { port, stop, configDir: servedConfigDir, moduleId } = await runServe({
        abTests,
        scenarios,
        module: moduleArg,
        configDir: configDirArg,
        port: portNumber,
        defaultStandaloneConfigDir: (id) => join(configDir, 'standalone', id),
        update: updateOptions,
      });
      if (moduleId !== undefined) {
        console.log(`app-core-cli serve: application "${moduleId}" (--module): no dashboard, data in ${servedConfigDir}`);
      }
      if (serveNoUpdate) {
        console.log('app-core-cli serve: no update (--no-update): no background check, no update in the tray');
      }
      console.log(`app-core-cli serve: listening on http://127.0.0.1:${port}`);
      if (abTests) {
        console.log('app-core-cli serve: A/B test dock enabled (--ab-tests); it is off without the flag');
      }
      if (scenarios) {
        console.log('app-core-cli serve: scenarios enabled (--scenarios); off without the flag');
      }
      let tray: Awaited<ReturnType<typeof startTray>> | null = null;
      const shutdown = (): void => {
        void (tray?.ok ? tray.companion.stop() : Promise.resolve()).then(stop).finally(() => process.exit(0));
      };
      // Starts a new serve once this one is down: the tray's Restart, and the end of "Update to vX and restart".
      const restart = createRestartOnce({
        run: async () => {
          // So the job log shows that a restart was asked (the tray's Restart, "Restart now" of the shell, the end of an update).
          console.log(restartExitCode === undefined ? 'app-core-cli serve: restart requested; stopping this server, the next one logs to logs/restart.log of the CLI config dir' : `app-core-cli serve: restart requested; stopping this server, it exits with code ${restartExitCode} for its supervisor to start the next one`);
          await (tray?.ok ? tray.companion.stop() : Promise.resolve());
          await stop();
          if (restartExitCode !== undefined) {
            return;
          }
          // The new serve writes to <cli config dir>/logs/restart.log: this process exits right after, and a restarted serve that dies
          // (port still bound, exception at start) would otherwise leave no trace.
          const next = startNextServe({ execPath: process.execPath, bundlePath, args, logFile: join(configDir, 'logs', 'restart.log') });
          if (next.logProblem !== undefined) {
            console.warn(`app-core-cli serve: ${next.logProblem}`);
          }
        },
        report: (message) => console.error(message),
        exit: () => process.exit(restartExitCode ?? 0),
        manualCommand: ['app-core-cli', 'serve', ...args].join(' '),
      });
      restartServer = restart;
      // A server that stays up for days: the updater runs again every 6 hours (not with --no-update).
      startPeriodicUpdate({ enabled: wantsUpdate, schedule: scheduleUpdate });
      // The updater installs a new version under this running server: when it says it succeeded, this server restarts to use it.
      startRestartOnUpdate({ enabled: wantsUpdate && isReleaseVersion(VERSION), updaterDir: configDir, describe: () => describeAppUpdate(resolveUpdateOptions(updateOptions)), restart, log: (message) => console.log(message) });
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
      if (args.includes('--no-tray')) {
        console.log('app-core-cli serve: no tray icon (--no-tray)');
      } else {
        // Green icon: the installed server.
        tray = await startTray({ mode: 'prod', version: VERSION, dslVersion: readTrayBuildInfo(ownDir).dslLabel, cliConfigDir: configDir, pkgName: PKG_NAME, updaterPath: isReleaseVersion(VERSION) && !serveNoUpdate ? join(ownDir, 'app-core-cli-updater.cjs') : '', getUrl: () => `http://127.0.0.1:${port}/`, onQuit: shutdown, onRestart: restart, serverConfigDir: servedConfigDir, noUpdate: serveNoUpdate });
        if (!tray.ok) {
          // The server keeps running; the icon is the part that is missing, and the reason says how to get it back.
          console.warn(`app-core-cli serve: no tray icon: ${tray.reason}. Hide this warning with --no-tray.`);
        }
      }
    } catch (err) {
      console.error(`app-core-cli serve failed: ${getErrorMessage(err)}`);
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'startup') {
    // enable | disable | status of the Orchestrator startup job that starts the server (same surface as `machine startup`). Never run
    // by another command: it changes what starts at login, so it is asked for.
    const parsed = parseStartupArgs([target, ...rest].filter((arg): arg is string => arg !== undefined));
    if (!parsed.ok) {
      console.error(`app-core-cli startup: ${parsed.error}`);
      process.exitCode = 1;
      return;
    }
    const result = runStartup(parsed.options);
    (result.exitCode === 0 ? console.log : console.error)(result.message);
    process.exitCode = result.exitCode;
    return;
  }

  if (command === 'data') {
    // violations-suppress: shared/no-out-of-repo-path `data` copies the per-user config folders (under the user's home) by design
    process.exitCode = runData([target, ...rest].filter((arg): arg is string => arg !== undefined), { stdout: process.stdout, stderr: process.stderr, homeDir: os.homedir() });
    return;
  }

  if (command === 'pin') {
    // The PIN of the sensitive routes (docs/pin.md). Typed hidden in a terminal, never taken from argv, a pipe or a file.
    const pinArgs = [target, ...rest].filter((arg): arg is string => arg !== undefined);
    const at = pinArgs.indexOf('--config-dir');
    let pinConfigDir = resolveConfigDir();
    if (at !== -1) {
      const given = pinArgs[at + 1];
      if (given === undefined || given.startsWith('--')) {
        console.error('app-core-cli pin: --config-dir needs a value, e.g. --config-dir ./my-app-data');
        process.exitCode = 1;
        return;
      }
      pinConfigDir = given;
      pinArgs.splice(at, 2);
    }
    process.exitCode = await runPin(pinArgs, {
      configDir: pinConfigDir,
      interactive: process.stdin.isTTY === true,
      readHidden: (question) => readHidden(question, process.stdin, process.stderr),
      stdout: process.stdout,
      stderr: process.stderr,
    });
    return;
  }

  if (command === 'tray') {
    // Not for users: `npm run dev:all` (scripts/dev-all.mjs) starts it next to the server it runs from sources, which has
    // no `app-core-cli` process of its own to hold the icon. It lives and dies with dev-all.
    const trayArgs = [target, ...rest];
    const valueOf = (flag: string): string | undefined => (trayArgs.includes(flag) ? trayArgs[trayArgs.indexOf(flag) + 1] : undefined);
    const url = valueOf('--url');
    const build = readTrayBuildInfo(ownDir);
    if (url === undefined) {
      console.error('Usage: app-core-cli tray --url <address "Open app-core" goes to> (started by scripts/dev-all.mjs, not meant to be run by hand)');
      process.exitCode = 1;
      return;
    }
    const quit = (): void => process.exit(0);
    const apiPort = valueOf('--api-port');
    if (apiPort !== undefined && !/^[1-9][0-9]*$/.test(apiPort)) {
      console.error(`app-core-cli tray: --api-port needs a port number, got "${apiPort}", e.g. --api-port 4860.`);
      process.exitCode = 1;
      return;
    }
    const tray = await startTray({ mode: 'dev', ...(apiPort === undefined ? {} : { apiPort: Number(apiPort) }), version: build.builtLabel, dslVersion: build.dslLabel, cliConfigDir: configDir, pkgName: PKG_NAME, updaterPath: '', getUrl: () => url, onQuit: quit });
    if (!tray.ok) {
      console.error(`app-core-cli tray failed: ${tray.reason}`);
      process.exitCode = 1;
      return;
    }
    console.log('app-core-cli tray: running (Quit from its menu, or Ctrl+C)');
    process.on('SIGINT', () => void tray.companion.stop().finally(quit));
    process.on('SIGTERM', () => void tray.companion.stop().finally(quit));
    return;
  }

  if (command === 'self-check') {
    await runSelfCheck([
      async () => ({ name: `version: ${VERSION}`, ok: VERSION !== 'undefined' && !VERSION.startsWith('0.0.0-dev') }),
      async () => ({ name: 'config-dir', ok: true, detail: configDir }),
    ]);
    process.exit(0);
  }

  if (command === 'version') {
    const channel = readChannelFromConfig(configDir);
    await cliVersionCommand(PKG_NAME, VERSION, channel);
    return;
  }

  if (command === 'update') {
    // The update and its rollback run `npm install -g`.
    dropInheritedNpmPrefix(process.env);
    if (!isReleaseVersion(VERSION)) {
      process.stderr.write(`[fail] ${devBuildRefusalMessage('app-core-cli', VERSION, 'app-core-cli update')}\n`);
      process.exitCode = 1;
      return;
    }
    const updaterPath = join(dirname(bundlePath), 'app-core-cli-updater.cjs');
    if (!existsSync(updaterPath)) {
      process.stderr.write(`[fail] updater not found at: ${updaterPath}\n`);
      process.exitCode = 1;
      return;
    }
    process.stdout.write(`${updatePlan(PKG_NAME, VERSION)}
`);
    await cliUpdateCommand(updaterPath, PKG_NAME, { rawArgs: rest });
    return;
  }

  console.error('Usage: app-core-cli <validate|init|check|package|dev|serve|install-local|pin|tray|version|update|self-check> [path] (app-core-cli --version prints the installed version, app-core-cli --help lists the commands)');
  process.exitCode = 1;
}

void main();
