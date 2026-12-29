// Generating the component registry (src/generated/entries.tsx) takes minutes, at every start of the dev server. It is skipped when
// nothing it is made from changed: the dsl versions, the component files of dsl-ui and the file it wrote last time.
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
const entriesFile = (appRoot) => path.join(appRoot, 'src', 'generated', 'entries.tsx');
export const stampFile = (repoRoot) => path.join(repoRoot, 'node_modules', '.cache', 'app-core', 'entries.json');

const versionOf = (repoRoot, name) => JSON.parse(fs.readFileSync(path.join(repoRoot, 'node_modules', name, 'package.json'), 'utf8')).version;

// A key over the inputs; null when they cannot all be told, then the registry is always generated.
export function entriesInputsKey({ repoRoot, appRoot }) {
  // A dsl.config.yaml adds component folders this key does not list.
  if (fs.existsSync(path.join(appRoot, 'dsl.config.yaml'))) {
    return null;
  }
  const sources = path.join(repoRoot, 'node_modules', '@wadeck-app', 'dsl-ui', 'src');
  const files = fs
    .readdirSync(sources, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const file = path.join(entry.parentPath, entry.name);
      const { size, mtimeMs } = fs.statSync(file);
      return `${path.relative(sources, file)}:${size}:${mtimeMs}`;
    })
    .sort();
  return sha([versionOf(repoRoot, '@wadeck-app/dsl-ui'), versionOf(repoRoot, '@wadeck-app/dsl-renderer'), ...files].join('\n'));
}

// Wraps dsl-renderer's entriesGenerator plugin: its buildStart runs only when needed. Its hot update is left as it is.
export function cachedEntriesGenerator(plugin, { repoRoot, log = (line) => console.log(line) }) {
  let appRoot = '';
  return {
    ...plugin,
    configResolved(config) {
      appRoot = config.root;
      return plugin.configResolved.call(this, config);
    },
    buildStart(...args) {
      const key = entriesInputsKey({ repoRoot, appRoot });
      const stamp = stampFile(repoRoot);
      const output = entriesFile(appRoot);
      if (key !== null && fs.existsSync(stamp) && fs.existsSync(output)) {
        let stored;
        try {
          stored = JSON.parse(fs.readFileSync(stamp, 'utf8'));
        } catch (err) {
          log(`[app-core] ${stamp} cannot be read (${err.message}): generating the component registry again.`);
        }
        if (stored?.key === key && stored.output === sha(fs.readFileSync(output, 'utf8'))) {
          log('[app-core] component registry up to date (same dsl versions and component files): not generated again.');
          return undefined;
        }
      }
      log('[app-core] generating the component registry (src/generated/entries.tsx): this takes minutes...');
      const started = Date.now();
      const result = plugin.buildStart.apply(this, args);
      if (key !== null) {
        fs.mkdirSync(path.dirname(stamp), { recursive: true });
        fs.writeFileSync(stamp, JSON.stringify({ key, output: sha(fs.readFileSync(output, 'utf8')) }));
      }
      log(`[app-core] component registry generated in ${Math.round((Date.now() - started) / 1000)} s.`);
      return result;
    },
  };
}
