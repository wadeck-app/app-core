// The dependencies of a module whose code is in the repository (workspace packages, `npm link`): the bundle reads their sources, so a watch follows them.
import * as fs from 'node:fs';
import * as path from 'node:path';

export interface LinkedSource {
  name: string;
  // The src/ folder of the package.
  dir: string;
}

const dependenciesOf = (packageDir: string): string[] => {
  const file = path.join(packageDir, 'package.json');
  if (!fs.existsSync(file)) {
    return [];
  }
  return Object.keys((JSON.parse(fs.readFileSync(file, 'utf8')) as { dependencies?: Record<string, string> }).dependencies ?? {});
};

// The folder node would load `name` from, looking in the node_modules of `from` and of its parents.
const installedFolder = (from: string, name: string): string | undefined => {
  for (let dir = from; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules', name);
    if (fs.existsSync(candidate)) {
      return fs.realpathSync(candidate);
    }
    if (dir === path.dirname(dir)) {
      return undefined;
    }
  }
};

// Every dependency, direct or through another linked one, whose real folder is outside node_modules (installed from a registry: it does not change).
export function linkedSources(moduleDir: string): LinkedSource[] {
  const found = new Map<string, LinkedSource>();
  const seen = new Set<string>([fs.realpathSync(moduleDir)]);
  const queue = [...seen];
  for (const packageDir of queue) {
    for (const name of dependenciesOf(packageDir)) {
      const real = installedFolder(packageDir, name);
      if (real === undefined || seen.has(real) || real.split(path.sep).includes('node_modules')) {
        continue;
      }
      seen.add(real);
      queue.push(real);
      const src = path.join(real, 'src');
      if (fs.existsSync(src)) {
        found.set(real, { name, dir: src });
      }
    }
  }
  return [...found.values()];
}
