import { MAX_PIN_LENGTH, MIN_PIN_LENGTH } from '@wadeck-app/app-core-server/auth/pin';
import { DEV_USAGE } from './dev.js';
import { INIT_USAGE } from './init.js';
import { INSTALL_LOCAL_USAGE } from './installLocal.js';
import { STANDALONE_HELP, STANDALONE_SUMMARY } from './helpStandalone.js';
import { PIN_USAGE } from './pin.js';
import { DATA_USAGE } from './dataCopy.js';
import { INSTANCE_USAGE } from './instanceCopy.js';
import { LINK_USAGE } from './providers.js';
import { STARTUP_USAGE } from './startup.js';

interface CommandHelp {
  usage: string;
  // What it does, and what it changes on the machine: `--help` is where a user reads that before running it.
  summary: string;
}

const COMMANDS: Record<string, CommandHelp> = {
  validate: {
    usage: 'app-core-cli validate <path-to-manifest.json> [--json]',
    summary: 'Checks a manifest. Reads only; changes nothing.',
  },
  init: {
    usage: INIT_USAGE,
    summary: 'Creates a new module folder (it refuses a folder that already has content).',
  },
  check: {
    usage: `app-core-cli check <module-dir> [${LINK_USAGE}]...`,
    summary: 'Checks a module folder and lists every problem with its fix. Reads only; changes nothing.',
  },
  package: {
    usage: `app-core-cli package <module-dir> [--out <dir>] [--version <v>] [${LINK_USAGE}]...`,
    summary: 'Builds the module into <module-dir>/dist-module, or into --out. Writes files there only.',
  },
  'install-local': {
    usage: INSTALL_LOCAL_USAGE,
    summary:
      'Packages the module (as package does, into <module-dir>/dist-module) and registers that working tree in the RUNNING app-core, replacing the path it served for that id (version: --version, else BUNDLE_VERSION, else 0.0.0-local.<UTC timestamp>). The replaced path is kept in <config dir>/local-installs/<id>.json; --revert registers it again (or unregisters the id when there was none). The module daemon registers its installed path again at its next start, which also goes back. Needs a running app-core (app-core-cli serve).',
  },
  dev: {
    usage: DEV_USAGE,
    summary: 'Starts a real app-core server with the module and what it requires, then prints the address. Keeps its data in <module-dir>/.app-core-dev.',
  },
  serve: {
    usage: 'app-core-cli serve [--module <built-module-dir|manifest.json> [--config-dir <dir>]] [--port <n>] [--no-tray] [--no-update] [--ab-tests] [--scenarios]',
    summary:
      'Runs the app-core server and the bundled frontend in the foreground (port from --port or APP_CORE_PORT, default 4850). --module makes the application one module with no dashboard; --no-update stops every update check (APP_CORE_CLI_NO_UPDATE=1 too). The guide for that case: app-core-cli help standalone.',
  },
  startup: {
    usage: STARTUP_USAGE,
    summary:
      'enable makes Orchestrator start the server at login (job "app-core": "app-core-cli serve", no timeout, one run at a time, skipped while the server is alive); a job that already starts it, such as "app-core-dev", is used as it is: its command is kept and only missing settings are completed. disable removes the job (never one it did not create, unless --id names it); status shows it and what is outdated. Needs `orch` on the PATH (2026.11.14-592 or later). A running server is not stopped.',
  },
  pin: {
    usage: PIN_USAGE,
    summary:
      `set chooses or changes the PIN that unlocks the actions modules declare sensitive (${MIN_PIN_LENGTH} to ${MAX_PIN_LENGTH} characters, typed twice, hidden; never taken from the command line, a pipe or a file) and closes every session already open; status says whether one is set. The PIN is per machine: stored as a scrypt hash in auth.json of the app-core config dir (APP_CORE_CONFIG_DIR, else ~/.config/app-core; --config-dir for an application started with serve --module). The dashboard can also choose it (while none is set) and change it (with the current PIN); set here replaces it without asking. On Windows the file mode is not enforced. See docs/pin.md.`,
  },
  data: {
    usage: DATA_USAGE,
    summary:
      'copy takes a one-way snapshot of what a module saved (its data folder, e.g. the groups of agent-manager) from one instance to the other, prod to dev by default, so dev shows the same data without sharing it: nothing written on dev reaches prod. Refuses to replace data the target already has unless --force.',
  },
  instance: {
    usage: INSTANCE_USAGE,
    summary:
      'copy moves what prod holds to dev when only the dev app-core is kept: the module registrations dev lacks, the data of modules (a module that read prod through data-links.json gets its own copy), and the PIN when dev has none. Without --apply it only prints the plan. --apply first backs the dev folder up next to it (app-core-dev.backup-<time>), refuses while either app-core is running, and never writes the prod folder.',
  },
  tray: {
    usage: 'app-core-cli tray --url <address "Open app-core" goes to>',
    summary: 'Shows the tray icon next to a server run from sources. Started by scripts/dev-all.mjs, not meant to be run by hand.',
  },
  version: {
    usage: 'app-core-cli version',
    summary: 'Prints the installed version and the latest published one. Changes nothing.',
  },
  update: {
    usage: 'app-core-cli update',
    summary: 'Installs the latest published release of @wadeck-app/app-core-cli with npm (global install). A build from the repository refuses it.',
  },
  'self-check': {
    usage: 'app-core-cli self-check',
    summary: 'Checks that the installed command is whole. Changes nothing.',
  },
};

// What `update` says before it changes the machine, so nobody learns it from the effect.
export function updatePlan(pkgName: string, installed: string): string {
  return `Updating ${pkgName} (installed: ${installed}): the updater installs the latest published release with "npm install -g" and replaces this command. "app-core-cli update --help" explains it without doing it; "app-core-cli version" shows what is published.`;
}

const HELP_FLAGS = new Set(['--help', '-h']);

// `--version`, `-v` and `-V` as the first argument print the installed version and nothing else (offline, no update scheduled);
// the `version` command also asks which one is published.
export const isVersionFlag = (arg: string | undefined): boolean => arg === '--version' || arg === '-v' || arg === '-V';

// Whether the user only asks how a command works. `--help` and `-h` never run the command, wherever they stand in the
// arguments, and `help` / `--help` alone lists the commands. A flag used as the value of another one (`--title --help`) is
// not told apart: asking for help wins, nothing is run.
export function isHelpRequest(argv: readonly string[]): boolean {
  const [command, ...args] = argv;
  if (command === undefined || command === 'help') {
    return command === 'help';
  }
  return HELP_FLAGS.has(command) || args.some((arg) => HELP_FLAGS.has(arg));
}

// Pages that are not a command: a case explained from start to end. `help <topic>`.
const TOPICS: Record<string, { summary: string; text: string }> = {
  standalone: { summary: STANDALONE_SUMMARY, text: STANDALONE_HELP },
};

// The text for a help request: the command's own page, a guide, or the list of commands. `serve --module <dir> --help` is the
// guide of the standalone application, not the general page of serve.
export function helpText(argv: readonly string[]): string {
  const [first, second] = argv;
  const name = first === 'help' || (first !== undefined && HELP_FLAGS.has(first)) ? second : first;
  if (name !== undefined && TOPICS[name] !== undefined) {
    return TOPICS[name].text;
  }
  if (name === 'serve' && argv.includes('--module')) {
    return STANDALONE_HELP;
  }
  const page = name === undefined ? undefined : COMMANDS[name];
  if (page !== undefined) {
    return `${page.usage}\n\n${page.summary}\n`;
  }
  const lines = Object.entries(COMMANDS)
    .filter(([name]) => name !== 'tray')
    .map(([name, c]) => `  ${name.padEnd(14)} ${c.summary}`);
  const guides = Object.entries(TOPICS).map(([topic, t]) => `  ${topic.padEnd(14)} ${t.summary}`);
  const unknown = name !== undefined && !HELP_FLAGS.has(name) ? `Unknown command "${name}".\n\n` : '';
  return `${unknown}Usage: app-core-cli <command> [options]\n\nCommands:\n${lines.join('\n')}\n\nGuides (app-core-cli help <guide>):\n${guides.join('\n')}\n\nRun \`app-core-cli <command> --help\` for the usage of one command; it never runs the command.\n\`app-core-cli --version\` (-v, -V) prints the installed version.\n`;
}
