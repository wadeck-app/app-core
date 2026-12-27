import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { TIER_LAYERS, layerByTier, tierOfRule, tiersPlugin } from './cssTiers.mjs';

const layered = (css: string): string => layerByTier(css);

describe('layerByTier', () => {
  it('starts with the declaration of the layers, in the cascade order', () => {
    const out = layered('.block{display:block}');
    expect(out.startsWith(`@layer ${TIER_LAYERS.join(', ')};`)).toBe(true);
    expect(TIER_LAYERS).toEqual(['tw-base', 'tw-state', 'tw-max', 'tw-sm', 'tw-md', 'tw-lg', 'tw-xl', 'tw-2xl']);
  });

  it('puts a plain rule in tw-base, a state rule in tw-state and a variant rule in its breakpoint', () => {
    const root = postcss.parse(layered('.block{display:block}.hover\\:flex:hover{display:flex}@media (min-width:768px){.md\\:flex{display:flex}}@media not all and (min-width:1024px){.max-lg\\:hidden{display:none}}'));
    const layers = root.nodes.filter((n): n is postcss.AtRule => n.type === 'atrule' && n.nodes !== undefined).map((n) => n.params);
    expect(layers).toEqual(['tw-base', 'tw-state', 'tw-md', 'tw-max']);
  });

  it('keeps the order inside a layer and merges consecutive rules of one tier', () => {
    const root = postcss.parse(layered('.a{color:red}.b{color:blue}'));
    const layer = root.nodes.find((n): n is postcss.AtRule => n.type === 'atrule' && n.name === 'layer' && n.nodes !== undefined)!;
    expect(layer.nodes.map((n) => (n as postcss.Rule).selector)).toEqual(['.a', '.b']);
  });

  it('leaves keyframes, font-face and imports outside any layer', () => {
    const out = layered('@font-face{font-family:x;src:url(a.woff)}@keyframes spin{to{transform:rotate(1turn)}}.a{color:red}');
    const root = postcss.parse(out);
    expect(root.nodes.filter((n) => n.type === 'atrule' && ['font-face', 'keyframes'].includes((n as postcss.AtRule).name))).toHaveLength(2);
  });

  it('is idempotent: a sheet already in layers is returned as it is', () => {
    const once = layered('.a{color:red}@media (min-width:640px){.sm\\:b{color:blue}}');
    expect(layered(once)).toBe(once);
  });

  it('tells the tier of a rule: escaped colons of utility names are not states', () => {
    const rule = (css: string) => postcss.parse(css).first as postcss.Rule;
    expect(tierOfRule(rule('.md\\:flex{display:flex}'), [])).toBe('tw-base');
    expect(tierOfRule(rule('.group:hover .group-hover\\:flex{display:flex}'), [])).toBe('tw-state');
    expect(tierOfRule(rule('.a[data-state=open]{color:red}'), [])).toBe('tw-state');
    expect(tierOfRule(rule('.after\\:absolute::after{position:absolute}'), [])).toBe('tw-base');
  });

  it('names the stylesheet it cannot read', () => {
    expect(() => layerByTier('.a{', 'src/dsl-components/style.css')).toThrow(/src\/dsl-components\/style\.css/);
  });
});

describe('layerByTier with a sublayer', () => {
  // The module sheet loads after the shell's: in the same layer its `.px-3` would beat the shell's `.pl-9` of a dsl-ui input (icon padding lost).
  it('puts the rules in <tier>.<sublayer>, which loses to the rules of <tier> itself', () => {
    const root = postcss.parse(layerByTier('.px-3{padding-left:1px}.hover\\:flex:hover{display:flex}@media (min-width:768px){.md\\:flex{display:flex}}', 'x.css', 'module'));
    const layers = root.nodes.filter((n): n is postcss.AtRule => n.type === 'atrule' && n.nodes !== undefined).map((n) => n.params);
    expect(layers).toEqual(['tw-base.module', 'tw-state.module', 'tw-md.module']);
  });
});

describe('tiersPlugin', () => {
  // The prebuilt sheet of dsl-ui loads before the shell's own: its rules must lose to the shell's `px-3`-before-`pl-9` order, not decide it.
  it('puts the prebuilt styles.css of dsl-ui in <tier>.lib sublayers, and any other sheet in the tiers', async () => {
    const layersOf = async (file: string): Promise<string[]> => {
      const root = postcss.parse('.px-3{padding-left:1px}', { from: file });
      const out = await postcss([tiersPlugin()]).process(root, { from: file });
      return postcss.parse(out.css).nodes.filter((n): n is postcss.AtRule => n.type === 'atrule' && n.nodes !== undefined).map((n) => n.params);
    };
    expect(await layersOf(['C:', 'app', 'node_modules', '@wadeck-app', 'dsl-ui', 'dist', 'styles.css'].join('\\'))).toEqual(['tw-base.lib']);
    expect(await layersOf('/app/src/index.css')).toEqual(['tw-base']);
  });

  // dsl-ui's theme.css is imported by the sheet of the shell: Vite resolves its `url(./fonts/...)` from the file each declaration comes from.
  it('keeps the source file of every declaration, so the relative urls of an imported sheet still resolve', async () => {
    const result = await postcss([tiersPlugin()]).process('', { from: undefined });
    expect(result.css).toContain('@layer');
    const root = postcss.parse('@font-face{src:url(./a.woff2)}.x{color:red}', { from: '/pkg/theme.css' });
    const out = await postcss([tiersPlugin()]).process(root, { from: '/pkg/theme.css' });
    const decls: string[] = [];
    out.root.walkDecls((decl) => decls.push(decl.source?.input.file ?? 'none'));
    expect(decls).toEqual(['/pkg/theme.css', '/pkg/theme.css']);
  });
});
