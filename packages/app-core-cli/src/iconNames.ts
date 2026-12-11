import * as path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

// The icon names a view may write, read from the dsl-ui installed in the module (`ICON_NAMES` and `closestIconNames` of its iconByName): the module is
// judged by the icons its own dsl-ui draws. Loaded from the module, not bundled here: the file brings React and the whole icon set, which have no
// place in the CLI bundle.
export interface IconCheck {
  iconNames: readonly string[];
  closest?: (name: string) => readonly string[];
}

const ICON_MODULE = path.join('dist', 'components', 'display', 'iconByName.js');

// What the module offers, or why the icons cannot be checked: never an empty list standing for "nothing to check".
export async function loadIconCheck(moduleDir: string): Promise<IconCheck | string> {
  const skipped = 'icon names are not checked';
  let packageJson: string;
  try {
    packageJson = createRequire(path.join(path.resolve(moduleDir), 'package.json')).resolve('@wadeck-app/dsl-ui/package.json');
  } catch {
    return `${skipped}: @wadeck-app/dsl-ui cannot be resolved from ${moduleDir}. Install @wadeck-app/dsl-ui (a recent version) in the module.`;
  }
  const file = path.join(path.dirname(packageJson), ICON_MODULE);
  let loaded: { ICON_NAMES?: unknown; closestIconNames?: unknown };
  try {
    loaded = (await import(pathToFileURL(file).href)) as typeof loaded;
  } catch (err) {
    return `${skipped}: ${file} cannot be loaded (${(err as Error).message.split('\n')[0]}). Reinstall @wadeck-app/dsl-ui in the module.`;
  }
  if (!Array.isArray(loaded.ICON_NAMES) || loaded.ICON_NAMES.length === 0) {
    return `${skipped}: the @wadeck-app/dsl-ui installed in the module exports no ICON_NAMES (it predates 2026.12.11-498). Update @wadeck-app/dsl-ui in the module.`;
  }
  const closest = typeof loaded.closestIconNames === 'function' ? (loaded.closestIconNames as (name: string) => readonly string[]) : undefined;
  return { iconNames: loaded.ICON_NAMES as string[], ...(closest === undefined ? {} : { closest }) };
}
