import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss, { type AtRule, type ChildNode, type Container, type Rule } from 'postcss';
import { getErrorMessage } from '@wadeck-app/app-core-server/errors';

export interface PruneResult {
  css: string;
  // Rules dropped because the shell sheet has the same one, and rules left.
  removed: number;
  kept: number;
}

// Blocks whose inner rules are not rules of the page (steps of an animation, descriptors of a face): never touched.
const OPAQUE_AT_RULES = new Set(['keyframes', '-webkit-keyframes', 'font-face', 'property', 'counter-style', 'page']);

const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

// The same value written by two minifiers: spacing around commas and a zero before the point (`rgb(0, 0, 0)` and `rgb(0,0,0)`, `0.25rem` and `.25rem`).
const canonicalValue = (value: string): string => squash(value).replace(/\s*,\s*/g, ',').replace(/(^|[^\d.])0+\./g, '$1.');

// A rule is told by where it sits (the at-rules around it), its selector and its declarations, spacing aside.
function ruleKey(rule: Rule, context: string): string {
  const declarations = rule.nodes
    .filter((node): node is postcss.Declaration => node.type === 'decl')
    .map((decl) => `${decl.prop.toLowerCase()}:${canonicalValue(decl.value)}${decl.important ? '!important' : ''}`)
    .join(';');
  return `${context}|${squash(rule.selector)}|${declarations}`;
}

function contextOf(parents: AtRule[]): string {
  return parents.map((at) => `@${at.name} ${squash(at.params)}`).join(' > ');
}

function visitRules(container: Container, parents: AtRule[], visit: (rule: Rule, context: string, parent: Container) => void): void {
  for (const node of [...(container.nodes ?? [])] as ChildNode[]) {
    if (node.type === 'rule') {
      visit(node, contextOf(parents), container);
    } else if (node.type === 'atrule' && node.name.toLowerCase() === 'layer' && node.nodes !== undefined) {
      // The tier layers of the shell sheet (cssTiers.mjs) do not tell two rules apart: the same rule unlayered is the same rule.
      visitRules(node, parents, visit);
    } else if (node.type === 'atrule' && !OPAQUE_AT_RULES.has(node.name.toLowerCase()) && node.nodes !== undefined) {
      visitRules(node, [...parents, node], visit);
    }
  }
}

// `padding` and `padding-left` set the same thing; so do `inset` and `top`, `border` and `border-top-color`.
const overlaps = (a: string, b: string): boolean => a === b || (!a.startsWith('--') && !b.startsWith('--') && (a.startsWith(`${b}-`) || b.startsWith(`${a}-`))) || (a === 'inset' && /^(top|right|bottom|left)$/.test(b)) || (b === 'inset' && /^(top|right|bottom|left)$/.test(a));

function propertiesOf(rule: Rule): string[] {
  return rule.nodes.filter((node): node is postcss.Declaration => node.type === 'decl').map((decl) => decl.prop.toLowerCase());
}

// The module sheet loads after the shell's, so a rule of it beats a same-specificity rule of the shell: a rule the shell already has is dropped only when
// no module rule kept before it sets one of its properties (dropping it would move it earlier than that rule and change who wins).
export function pruneModuleSheet(moduleCss: string, shellCss: string, options: { moduleFile?: string } = {}): PruneResult {
  const parse = (css: string, from: string): postcss.Root => {
    try {
      return postcss.parse(css, { from });
    } catch (err) {
      throw new Error(`Cannot read the stylesheet ${from}: ${getErrorMessage(err)}. Fix its syntax, or delete it if it is not needed.`);
    }
  };
  const shellKeys = new Set<string>();
  visitRules(parse(shellCss, 'the stylesheet of the shell'), [], (rule, context) => shellKeys.add(ruleKey(rule, context)));

  const root = parse(moduleCss, options.moduleFile ?? 'the module stylesheet');
  const keptProperties: string[] = [];
  let removed = 0;
  let kept = 0;
  visitRules(root, [], (rule, context, parent) => {
    const properties = propertiesOf(rule);
    const sameInShell = shellKeys.has(ruleKey(rule, context));
    const shadowed = properties.some((prop) => keptProperties.some((other) => overlaps(prop, other)));
    if (sameInShell && !shadowed) {
      rule.remove();
      removed += 1;
      // An at-rule left with nothing in it goes too.
      let current: Container | undefined = parent;
      while (current !== undefined && current.type === 'atrule' && (current.nodes?.length ?? 0) === 0) {
        const up: Container | undefined = current.parent as Container | undefined;
        current.remove();
        current = up;
      }
      return;
    }
    kept += 1;
    keptProperties.push(...properties);
  });
  return { css: root.toString(), removed, kept };
}

// The sheet of the bundled shell, next to the bundle (`dist/public/assets/index.css`) or, when this runs from the sources (tests), in the `dist/public` of the
// package. Not found is an error that says what to build: shipping the sheet unpruned would be the silent fallback.
export function loadShellSheet(from: string = path.dirname(fileURLToPath(import.meta.url))): string {
  const candidates = [path.join(from, 'public', 'assets', 'index.css'), path.join(from, '..', 'dist', 'public', 'assets', 'index.css')];
  const file = candidates.find((candidate) => fs.existsSync(candidate));
  if (file === undefined) {
    throw new Error(`The stylesheet of the bundled shell was not found (looked in ${candidates.join(' and ')}), so the stylesheet of the module cannot be reduced to what the shell lacks. Build the CLI ("npm run build:full" in app-core) or reinstall it.`);
  }
  return fs.readFileSync(file, 'utf8');
}
