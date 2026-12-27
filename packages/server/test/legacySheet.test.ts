import { describe, it, expect } from 'vitest';
import { layerLegacySheet } from '../src/dsl/dslLib.js';

describe('layerLegacySheet', () => {
  it('puts a sheet without layers in tw-base, so the shell layers (tw-state...) win over its plain .hidden/.block', () => {
    const out = layerLegacySheet('.hidden{display:none}\n.block{display:block}\n');
    expect(out?.css).toBe('@layer tw-base, tw-state, tw-max, tw-sm, tw-md, tw-lg, tw-xl, tw-2xl;\n@layer tw-base {\n.hidden{display:none}\n.block{display:block}\n}\n');
  });
  it('leaves a sheet that already has layers as it is', () => {
    expect(layerLegacySheet('@layer tw-base, tw-state;\n@layer tw-base{.a{color:red}}')).toBeUndefined();
  });
  it('refuses to wrap a sheet with @import or @charset, which cannot live in a layer block', () => {
    expect(layerLegacySheet('@import "x.css";.a{color:red}')).toEqual({ problem: expect.stringContaining('@import') });
    expect(layerLegacySheet('@charset "utf-8";.a{color:red}')).toEqual({ problem: expect.stringContaining('@charset') });
  });
});
