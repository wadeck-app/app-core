// Mirrors the response shape of GET /api/modules in ../../src/routes/modules.ts.
// Where the indicator of an entry comes from: GET /api/modules/<module><route>, JSON, a whole number or an indicator object at `field`
// (absent: the answer itself); read again every `refreshSeconds` (default 60, 0: once, -1: never, a component of the page sets it, no
// route). `tone`, `icon` and `label` are the defaults for what the answer does not say.
export interface CountSource {
  route?: string;
  field?: string;
  refreshSeconds?: number;
  tone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
  icon?: 'info' | 'success' | 'warning' | 'error';
  label?: string;
}

export interface ResolvedExtensionPoint {
  kind: string;
  slot: string;
  label?: string;
  view: Record<string, unknown>;
  // Raw YAML text, required by GenericPageRunner (it parses yamlText itself --
  // a pre-parsed `view` object is not accepted). Used by both widget and page
  // extension points so either can declare $sources for live data.
  rawYaml: string;
  // Route of a page, mounted at /modules/<moduleId><path>; `:name` segments reach the view as $route.<name>.
  path?: string;
  // Sort key within a shell slot (navbar and overlay widgets); entries without it come last.
  order?: number;
  // Size of a dashboard widget in grid cells of 100px, 1 to 12. Absent: 3 wide (more if its content is wider), as tall as its content.
  width?: number;
  height?: number;
  // A page of the side menu: a rule above its entry, with `groupLabel` as the caption of the group that follows.
  separatorBefore?: boolean;
  groupLabel?: string;
  // This page is a tab of the third level: the pages that share its `group` are the tabs shown under the trail. "<module>:<name>" joins
  // the group `name` of another module.
  tab?: { group: string; label: string; order?: number; count?: CountSource };
  // A figure next to the entry of this page in the side menu.
  count?: CountSource;
  // Where the label of this page's crumb is read (a route of the module; `field` defaults to "label").
  crumb?: { route: string; field?: string };
  // The user can hide the side menu on this page.
  navigation?: 'collapsible';
  // A contribution to a module this one can do without (`optionalRequires`) that is not used now: the reason. The shell leaves it out.
  inactive?: string;
}

// Runtime-loaded components of a module (its dsl-lib folder), cache-busted URLs served by app-core.
export interface ModuleDslLib {
  entryUrl: string;
  cssUrl?: string;
}

// A font a module ships (manifest `fonts`): the shell declares it with @font-face (see moduleFonts.ts).
export interface ModuleFont {
  family: string;
  weight: string | number;
  style: 'normal' | 'italic';
  url: string;
}

export interface LoadedModuleSummary {
  id: string;
  version: string;
  // "<version>#<n>": changes when the server loads other files for the module (see http/moduleBuild.ts).
  build?: string;
  extensionPoints: ResolvedExtensionPoint[];
  dslLib?: ModuleDslLib;
  // From the manifest's `csrf`: the route of the module that answers { header, token } (see csrf.ts).
  csrf?: { route: string };
  // Where the browser file of the module's scenarios (mock backends of its pages) is served from; absent when it ships none.
  // Fetched only in development or with `--scenarios`.
  scenariosUrl?: string;
  // From the manifest's `fonts`, with the URLs the files are served from.
  fonts?: ModuleFont[];
  // From the manifest's `showInNav`: false keeps the module out of the top bar and the dashboard menu. Absent means true.
  showInNav?: boolean;
  // From the manifest's `title`: the display name. Absent means the shell derives one from the id.
  title?: string;
  // Contributions that are inactive right now and why (see `inactive` on the extension points); absent when there are none.
  warnings?: string[];
  // What the module needs (`requires`), can do without (`optionalRequires`): module id -> semver range. And the names of the slots it offers.
  requires?: Record<string, string>;
  optionalRequires?: Record<string, string>;
  exposedSlots?: string[];
}

// A registered module that could not be loaded; `error` is the reason, `source` the manifest path.
export interface FailedModuleSummary {
  id: string;
  source: string;
  error: string;
  failedAt: string;
  // "requirement" and "shared" (the shell is too old for the module) are retried automatically by the server, "error" is not.
  cause?: string;
  // Set when a newer build was refused while this version keeps running: the module is not down, its update is.
  stillRunning?: string;
}

export interface ModulesResponse {
  modules: LoadedModuleSummary[];
  failed?: FailedModuleSummary[];
}
