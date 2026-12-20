import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fontFaceCss, useModuleFonts } from './moduleFonts.js';

const inter = { family: 'Inter', weight: '100 900', style: 'normal' as const, url: '/api/modules/m1/_lib/fonts/inter.woff2?v=1-2-3' };

function styles(): HTMLStyleElement[] {
  return Array.from(document.head.querySelectorAll<HTMLStyleElement>('style[data-app-core-fonts]'));
}

describe('fontFaceCss', () => {
  it('writes one @font-face per font, swapped, woff2', () => {
    expect(fontFaceCss([{ id: 'm1', fonts: [inter, { ...inter, family: 'Mono', weight: 400, style: 'italic', url: '/x.woff2' }] }])).toBe(
      '@font-face{font-family:"Inter";font-weight:100 900;font-style:normal;font-display:swap;src:url("/api/modules/m1/_lib/fonts/inter.woff2?v=1-2-3") format("woff2");}\n' +
        '@font-face{font-family:"Mono";font-weight:400;font-style:italic;font-display:swap;src:url("/x.woff2") format("woff2");}',
    );
  });

  it('escapes quotes and backslashes of the family and the url', () => {
    const css = fontFaceCss([{ id: 'm1', fonts: [{ ...inter, family: 'A"B\\C', url: '/a"b.woff2' }] }]);
    expect(css).toContain('font-family:"A\\"B\\\\C"');
    expect(css).toContain('url("/a\\"b.woff2")');
  });

  it('is empty without fonts', () => {
    expect(fontFaceCss([{ id: 'm1' }, { id: 'm2', fonts: [] }])).toBe('');
  });
});

describe('useModuleFonts', () => {
  afterEach(() => styles().forEach((s) => s.remove()));

  it('keeps one style element in sync with the module list', () => {
    const { rerender, unmount } = renderHook(({ modules }) => useModuleFonts(modules), { initialProps: { modules: [{ id: 'm1', fonts: [inter] }] } });
    expect(styles()).toHaveLength(1);
    expect(styles()[0]?.textContent).toContain('"Inter"');

    rerender({ modules: [{ id: 'm1', fonts: [inter] }, { id: 'm2', fonts: [{ ...inter, family: 'Other' }] }] });
    expect(styles()).toHaveLength(1);
    expect(styles()[0]?.textContent).toContain('"Other"');

    rerender({ modules: [{ id: 'm2', fonts: [{ ...inter, family: 'Other' }] }] });
    expect(styles()[0]?.textContent).not.toContain('"Inter"');

    rerender({ modules: [{ id: 'm2' }] });
    expect(styles()).toHaveLength(0);

    rerender({ modules: [{ id: 'm1', fonts: [inter] }] });
    expect(styles()).toHaveLength(1);
    unmount();
    expect(styles()).toHaveLength(0);
  });
});
