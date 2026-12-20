// Cascade layers by variant tier: every sheet of the page (shell, dsl-ui, each module) puts its rules in the same layers, so the order in which the
// sheets load no longer decides who wins between a base utility (`.block`) and a variant one (`.max-xl:line-clamp-2`): the layer does.
// The order is the one of Tailwind's own output (base utilities, states, `max-*`, then `min-width` from small to large).
// Shared by the shell build (postcss.config.js) and `app-core-cli package` (module sheets): one definition.
import postcss from 'postcss';

export const TIER_LAYERS = ['tw-base', 'tw-state', 'tw-max', 'tw-sm', 'tw-md', 'tw-lg', 'tw-xl', 'tw-2xl'];

// Blocks that are not rules of the page (steps of an animation, descriptors of a face) or not rules at all: never put in a layer.
const OUTSIDE = new Set(['keyframes', '-webkit-keyframes', 'font-face', 'property', 'counter-style', 'page', 'import', 'charset', 'namespace', 'layer']);

const STATE = /:(hover|focus|focus-within|focus-visible|active|visited|target|disabled|enabled|checked|indeterminate|required|optional|invalid|valid|read-only|placeholder-shown|first-child|last-child|only-child|first-of-type|last-of-type|odd|even|empty|open)\b|\[(data|aria)-|\.(group|peer)\b/;

// The classes of a utility carry escaped colons (`md\:flex`); only a real pseudo-class makes a state.
const stripEscapes = (selector) => selector.replace(/\\./g, '');

function mediaTier(params) {
  const text = params.replace(/\s+/g, '');
  if (/^notall\and\(min-width:/.test(text) || /max-width:/.test(text) || /^notall/.test(text)) {
    return 'tw-max';
  }
  const min = /min-width:([\d.]+)(px|rem|em)/.exec(text);
  if (min === null) {
    return 'tw-state';
  }
  const px = Number(min[1]) * (min[2] === 'px' ? 1 : 16);
  if (px < 768) return 'tw-sm';
  if (px < 1024) return 'tw-md';
  if (px < 1280) return 'tw-lg';
  if (px < 1536) return 'tw-xl';
  return 'tw-2xl';
}

// `parents`: the at-rules around the rule, outermost first.
export function tierOfRule(rule, parents) {
  const outer = parents[0];
  if (outer !== undefined) {
    return outer.name.toLowerCase() === 'media' ? mediaTier(outer.params) : 'tw-state';
  }
  return STATE.test(stripEscapes(rule.selector)) ? 'tw-state' : 'tw-base';
}

function tierOfNode(node) {
  if (node.type === 'rule') {
    return tierOfRule(node, []);
  }
  if (node.type === 'atrule' && node.nodes !== undefined && !OUTSIDE.has(node.name.toLowerCase())) {
    return tierOfRule({ selector: '' }, [node]);
  }
  return undefined;
}

// The same sheet as a postcss root, in layers; the nodes keep their `source` (the file they come from: Vite resolves the relative `url()` of an
// imported sheet, dsl-ui's fonts, from it). A root that already has layers is returned as it is.
// `sublayer`: the rules go in `<tier>.<sublayer>` instead of `<tier>`. A sublayer loses to the rules of its parent layer whatever the order the sheets load
// in, so a module sheet (`module`) never beats the shell's own rule of the same tier (`.pl-9` of a dsl-ui input against the module's `.px-3`).
export function layerRoot(root, sublayer) {
  if (root.nodes.some((node) => node.type === 'atrule' && node.name.toLowerCase() === 'layer')) {
    return root;
  }
  const out = postcss.root();
  out.append(postcss.atRule({ name: 'layer', params: TIER_LAYERS.join(', ') }));
  let current;
  let currentTier;
  for (const node of [...root.nodes]) {
    const tier = tierOfNode(node);
    if (tier === undefined) {
      out.append(node.clone());
      current = undefined;
      continue;
    }
    if (current === undefined || currentTier !== tier) {
      current = postcss.atRule({ name: 'layer', params: sublayer === undefined ? tier : `${tier}.${sublayer}`, nodes: [] });
      currentTier = tier;
      out.append(current);
    }
    current.append(node.clone());
  }
  return out;
}

// `from` names the stylesheet in the error. A sheet that already has layers is returned as it is.
export function layerByTier(css, from = 'the stylesheet', sublayer = undefined) {
  let root;
  try {
    root = postcss.parse(css, { from });
  } catch (err) {
    throw new Error(`Cannot read the stylesheet ${from}: ${err instanceof Error ? err.message : String(err)}. Fix its syntax, or delete it if it is not needed.`);
  }
  const layered = layerRoot(root, sublayer);
  return layered === root ? css : layered.toString();
}

// A postcss plugin for the build of the shell: runs after Tailwind, on every stylesheet (dsl-ui's included).
export const tiersPlugin = () => ({
  postcssPlugin: 'app-core-css-tiers',
  Once(root) {
    // The prebuilt sheet of dsl-ui is a fallback: the shell's own Tailwind pass also scans dsl-ui's code (tailwind.config.ts), in the canonical order of
    // the utilities (`px-3` before `pl-9`), and its rules win over the prebuilt ones. Two sheets in one layer would order them by load order instead.
    const file = (root.source?.input?.file ?? '').replace(/\\/g, '/');
    const layered = layerRoot(root, /\/@wadeck-app\/dsl-ui\/(?:.*\/)?styles\.css$/.test(file) ? 'lib' : undefined);
    if (layered !== root) {
      root.removeAll();
      root.append(layered.nodes);
    }
  },
});
tiersPlugin.postcss = true;
