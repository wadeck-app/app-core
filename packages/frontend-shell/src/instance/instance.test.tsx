import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstanceBrand } from './InstanceBrand.js';
import { InstanceConfigProvider } from './InstanceConfigVariant.js';
import { InstanceControl } from './InstanceControl.js';
import { InstanceTitle } from './InstanceTitle.js';
import { SETTINGS_KEY } from './instanceSettings.js';
import { InstanceNotice, InstanceProvider } from './useInstance.js';

const answer = (status: number, body: unknown): void => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status }));
};
const choose = (variant: string): void => {
  localStorage.setItem('ab.instance-config', variant);
};

const mount = () =>
  render(
    <InstanceProvider>
      <InstanceConfigProvider>
        <InstanceNotice />
        <InstanceTitle />
        <b data-testid="brand">
          <InstanceBrand />
        </b>
        <InstanceControl />
      </InstanceConfigProvider>
    </InstanceProvider>,
  );
const brandEl = (): HTMLElement => screen.getByTestId('brand').querySelector('[data-instance-brand]') as HTMLElement;
const open = async (): Promise<void> => {
  fireEvent.click(await screen.findByRole('button', { name: 'Instance label and title' }));
};
const type = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(new RegExp(label)), { target: { value } });
};

beforeEach(() => {
  document.title = 'app-core';
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.title = '';
});

describe('the defaults of instance.json', () => {
  it('give the label, its color and the title prefix', async () => {
    answer(200, { label: 'DEV', color: '#d97706', titlePrefix: 'dev' });
    mount();
    await waitFor(() => expect(document.title).toBe('dev app-core'));
    expect(brandEl()).toHaveTextContent('DEV');
    expect(brandEl().style.color).toContain('#d97706');
  });

  it('keep today\'s look when there is no file: plain "app-core", no prefix', async () => {
    answer(200, { label: 'app-core' });
    mount();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(document.title).toBe('app-core');
    expect(brandEl()).toHaveTextContent('app-core');
    expect(brandEl().style.color).toBe('');
  });

  it('still show the refusal of a bad file, naming file and key', async () => {
    answer(422, { error: 'invalid-instance', message: 'C:/cfg/instance.json: "color" must be a hex color, got "red"' });
    mount();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('C:/cfg/instance.json');
    expect(alert).toHaveTextContent('"color"');
  });

  it('say in the console when the server is older than the shell', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    answer(404, { error: 'not-found' });
    mount();
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining('answered 404')));
  });
});

describe('the control (default variant: sticky)', () => {
  beforeEach(() => answer(200, { label: 'DEV', color: '#d97706', titlePrefix: 'dev' }));

  it('changes the document title as the prefix is typed, and keeps it in the browser', async () => {
    mount();
    await open();
    type('Title prefix', '[local]');
    await waitFor(() => expect(document.title).toBe('[local] app-core'));
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY) as string).titlePrefix).toBe('[local]');
    type('Title prefix', '');
    await waitFor(() => expect(document.title).toBe('app-core'));
  });

  it('shows the preview of the tab and the label', async () => {
    mount();
    await open();
    expect(document.querySelector('[data-instance-preview]')).toHaveTextContent('Tab: dev app-core');
  });

  it('picks a fixed color on the picker (keyboard), by hex and by preset; the hex field follows', async () => {
    mount();
    await open();
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Colour' })).getByRole('radio', { name: 'Fixed' }));
    const before = (screen.getByLabelText(/^Hex/) as HTMLInputElement).value;
    expect(before).toBe('#d97706');
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Saturation and brightness' }), { key: 'ArrowLeft' });
    await waitFor(() => expect((screen.getByLabelText(/^Hex/) as HTMLInputElement).value).not.toBe(before));
    type('Hex', '#2563eb');
    await waitFor(() => expect(brandEl().style.color).toContain('#2563eb'));
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Presets' })).getByRole('radio', { name: 'Violet' }));
    await waitFor(() => expect(brandEl().style.color).toContain('#7c3aed'));
    expect((screen.getByLabelText(/^Hex/) as HTMLInputElement).value).toBe('#7c3aed');
  });

  it('changes the label, its size and its weight', async () => {
    mount();
    await open();
    type('Label', 'LOCAL');
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Size' })).getByRole('radio', { name: 'XL' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Bold' }));
    await waitFor(() => expect(brandEl()).toHaveTextContent('LOCAL'));
    expect(brandEl().style.fontSize).toBe('1.5em');
    expect(brandEl().style.fontWeight).toBe('400');
  });

  it('follows the primary color through the theme token, no fixed color', async () => {
    mount();
    await open();
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Colour' })).getByRole('radio', { name: 'Follow primary' }));
    await waitFor(() => expect(brandEl().style.color).toContain('var(--color-primary)'));
    expect(brandEl().style.color).not.toContain('#d97706');
  });

  it('refuses a too long label, a bad colour and says why; nothing is stored', async () => {
    mount();
    await open();
    type('Label', 'x'.repeat(25));
    expect(await screen.findByText(/Label: at most 24 characters \(25 typed\)/)).toBeInTheDocument();
    type('Title prefix', 'y'.repeat(17));
    expect(await screen.findByText(/Title prefix: at most 16 characters \(17 typed\)/)).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Colour' })).getByRole('radio', { name: 'Fixed' }));
    type('Hex', 'red');
    expect(await screen.findByText(/Colour: must be #rgb or #rrggbb/)).toBeInTheDocument();
    expect(localStorage.getItem(SETTINGS_KEY)).toBeNull();
    expect(brandEl()).toHaveTextContent('DEV');
  });

  it('resets to the defaults of the file', async () => {
    mount();
    await open();
    type('Label', 'LOCAL');
    await waitFor(() => expect(brandEl()).toHaveTextContent('LOCAL'));
    fireEvent.click(screen.getByRole('button', { name: 'Reset to the defaults' }));
    await waitFor(() => expect(brandEl()).toHaveTextContent('DEV'));
    expect(localStorage.getItem(SETTINGS_KEY)).toBeNull();
    expect((screen.getByLabelText(/^Label/) as HTMLInputElement).value).toBe('DEV');
  });

  it('keeps the choices of the browser after a reload', async () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ label: 'KEPT', titlePrefix: 'mine' }));
    mount();
    await waitFor(() => expect(document.title).toBe('mine app-core'));
    expect(brandEl()).toHaveTextContent('KEPT');
  });
});

describe('the A/B variants of the control: all have the preview and the picker', () => {
  beforeEach(() => answer(200, { label: 'DEV', color: '#d97706', titlePrefix: 'dev' }));

  const fixed = (): void => {
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Colour' })).getByRole('radio', { name: 'Fixed' }));
  };

  for (const variant of ['stack', 'sticky', 'columns']) {
    it(`${variant}: the icon opens the preview, the fields and the picker`, async () => {
      choose(variant);
      mount();
      await open();
      expect(document.querySelector('[data-instance-preview]')).not.toBeNull();
      expect(screen.getByLabelText(/^Title prefix/)).toBeInTheDocument();
      expect(screen.getByLabelText(/^Label/)).toBeInTheDocument();
      fixed();
      expect(screen.getByRole('slider', { name: 'Saturation and brightness' })).toBeInTheDocument();
    });
  }

  it('tabs: the preview is shared, the fields are in the tabs Title and Label', async () => {
    choose('tabs');
    mount();
    await open();
    expect(document.querySelector('[data-instance-preview]')).not.toBeNull();
    expect(screen.getByLabelText(/^Title prefix/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Label/)).toBeNull();
    // Switching tabs and the picker inside the Label tab are checked in the browser (jsdom does not drive Radix tabs).
    expect(screen.getByRole('tab', { name: 'Label' })).toBeInTheDocument();
  });

  it('drawer: the icon opens a drawer with the preview, the fields and the picker', async () => {
    choose('drawer');
    mount();
    await open();
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('[data-instance-preview]')).not.toBeNull();
    expect(within(dialog).getByLabelText(/^Label/)).toBeInTheDocument();
    fixed();
    expect(within(dialog).getByRole('slider', { name: 'Saturation and brightness' })).toBeInTheDocument();
  });
});
