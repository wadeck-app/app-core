// The dev page shows the last version of the sources that passed the type check. The files of the working tree change while agents write them (a
// half-written file, an export renamed before its users): served as they are, the page goes blank. Here a change waits for a quiet period and a clean
// check; until then the previous version of that file is served, and the check output goes to the log, for the writers, not for the viewer.
export interface LastGoodOptions {
  debounceMs: number;
  // The current content on disk, undefined for a file that does not exist (any more).
  read: (file: string) => string | undefined;
  // The type check of the whole tree as it is on disk.
  check: () => Promise<{ ok: boolean; output: string }>;
  // The files whose served version changed (promoted, or dropped).
  onPromoted: (changed: string[]) => void;
  log: (line: string) => void;
}

export class LastGoodGate {
  private readonly served = new Map<string, string>();
  private readonly pending = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private dirty = false;
  private lastFailure = '';

  constructor(private readonly options: LastGoodOptions) {}

  // The tree as it is at start is the first good version.
  seed(files: string[]): void {
    for (const file of files) {
      const content = this.options.read(file);
      if (content !== undefined) {
        this.served.set(file, content);
      }
    }
  }

  // What to serve for a file: the last promoted content, undefined when the gate does not know it (not seeded, not promoted yet).
  get(file: string): string | undefined {
    return this.served.get(file);
  }

  changed(file: string): void {
    this.pending.add(file);
    this.dirty = true;
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => void this.run(), this.options.debounceMs);
  }

  private async run(): Promise<void> {
    this.timer = undefined;
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      this.dirty = false;
      let result: { ok: boolean; output: string };
      try {
        result = await this.options.check();
      } catch (err) {
        result = { ok: false, output: `the type check could not run: ${(err as Error).message}` };
      }
      // A file changed while the check ran: its result says nothing about what is on disk now.
      if (this.dirty) {
        return;
      }
      if (!result.ok) {
        if (result.output !== this.lastFailure) {
          this.lastFailure = result.output;
          this.options.log(`[app-core dev] the sources do not compile: the page keeps the last version that compiled until this is fixed.\n${result.output}`);
        }
        return;
      }
      this.lastFailure = '';
      const changed: string[] = [];
      for (const file of this.pending) {
        const content = this.options.read(file);
        if (content === undefined) {
          if (this.served.delete(file)) {
            changed.push(file);
          }
        } else if (this.served.get(file) !== content) {
          this.served.set(file, content);
          changed.push(file);
        }
      }
      this.pending.clear();
      if (changed.length > 0) {
        this.options.onPromoted(changed);
      }
    } finally {
      this.running = false;
      if (this.dirty && this.timer === undefined) {
        this.timer = setTimeout(() => void this.run(), this.options.debounceMs);
      }
    }
  }
}

// ---- The Vite plugin: wires the gate to the dev server. ----
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import type { Plugin } from 'vite';

const SOURCE_FILE = /\.(tsx?|css|json|svg|html)$/;

const norm = (file: string): string => file.replace(/\\/g, '/');

function listSources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listSources(full) : SOURCE_FILE.test(entry.name) ? [norm(full)] : [];
  });
}

// The whole project type-checked as it is on disk: the one check that sees a renamed export whose users were not updated yet.
function runTsc(projectDir: string): Promise<{ ok: boolean; output: string }> {
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [tsc, '--noEmit', '-p', 'tsconfig.json', '--pretty', 'false'], { cwd: projectDir, windowsHide: true });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) => resolve({ ok: code === 0, output: output.trim() }));
  });
}

// Dev server only. `APP_CORE_DEV_GATE=off` serves the tree as it is (to debug the gate itself).
export function lastGood(options: { projectDir: string; debounceMs?: number }): Plugin {
  const srcDir = norm(path.join(options.projectDir, 'src'));
  // Set once the dev server exists; `load` reads it.
  let active: LastGoodGate | undefined;
  return {
    name: 'app-core-last-good',
    apply: 'serve',
    enforce: 'pre',
    configureServer(server) {
      if (process.env['APP_CORE_DEV_GATE'] === 'off') {
        server.config.logger.warn('[app-core dev] last-good gate is OFF (APP_CORE_DEV_GATE=off): half-written sources reach the page.');
        return;
      }
      const gate = new LastGoodGate({
        debounceMs: options.debounceMs ?? 800,
        read: (file) => {
          try {
            return fs.readFileSync(file, 'utf8');
          } catch {
            return undefined;
          }
        },
        check: () => runTsc(options.projectDir),
        onPromoted: (changed) => {
          for (const file of changed) {
            for (const mod of server.moduleGraph.getModulesByFile(file) ?? []) {
              server.moduleGraph.invalidateModule(mod);
              void server.reloadModule(mod).catch((err: unknown) => server.config.logger.error(`[app-core dev] cannot reload ${file}: ${(err as Error).message}`));
            }
          }
          server.config.logger.info(`[app-core dev] ${changed.length} file(s) compile: now served (${changed.map((f) => path.basename(f)).join(', ')})`);
        },
        log: (line) => server.config.logger.error(line),
      });
      gate.seed(listSources(srcDir));
      const inSrc = (file: string): boolean => norm(file).startsWith(`${srcDir}/`) && SOURCE_FILE.test(file);
      for (const event of ['change', 'add', 'unlink'] as const) {
        server.watcher.on(event, (file) => {
          if (inSrc(file)) {
            gate.changed(norm(file));
          }
        });
      }
      active = gate;
    },
    load(id) {
      if (active === undefined) {
        return null;
      }
      const file = norm(id.split('?')[0] ?? id);
      const served = file.startsWith(`${srcDir}/`) ? active.get(file) : undefined;
      return served === undefined ? null : { code: served, map: null };
    },
  };
}
