import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALERT_STORE } from './alertSpec.js';
import { dismissAlert, pushAlert } from './alerts.js';

describe('pushAlert', () => {
  const heard: Array<{ id: string; alert: unknown }> = [];
  const store = (): Map<string, unknown> => Reflect.get(globalThis, ALERT_STORE) as Map<string, unknown>;

  beforeEach(() => {
    const target = new EventTarget();
    heard.length = 0;
    target.addEventListener('app-core:alert', (event) => heard.push((event as CustomEvent).detail));
    vi.stubGlobal('window', Object.assign(target, { dispatchEvent: target.dispatchEvent.bind(target) }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(globalThis, ALERT_STORE);
  });

  it('sends the alert to the shell and keeps it in the store, with an id made when none is given', () => {
    const handle = pushAlert({ tone: 'info', title: 'Deploying' });
    expect(handle.id).toMatch(/^alert-\d+$/);
    expect(heard).toEqual([{ id: handle.id, alert: { tone: 'info', title: 'Deploying', id: handle.id } }]);
    expect(store().get(handle.id)).toEqual({ tone: 'info', title: 'Deploying', id: handle.id });
  });

  it('two alerts without id get two ids', () => {
    expect(pushAlert({ tone: 'info', title: 'a' }).id).not.toBe(pushAlert({ tone: 'info', title: 'b' }).id);
  });

  it('the same id updates in place: one entry, same position', () => {
    pushAlert({ id: 'a', tone: 'info', title: 'A' });
    pushAlert({ id: 'b', tone: 'info', title: 'B' });
    pushAlert({ id: 'a', tone: 'success', title: 'A done' });
    expect([...store().keys()]).toEqual(['a', 'b']);
    expect(store().get('a')).toEqual({ id: 'a', tone: 'success', title: 'A done' });
  });

  it('update(patch) merges into the alert and checks the result', () => {
    const handle = pushAlert({ id: 'a', tone: 'info', title: 'Copy', progress: 0.1 });
    handle.update({ progress: 0.6 });
    expect(store().get('a')).toEqual({ id: 'a', tone: 'info', title: 'Copy', progress: 0.6 });
    expect(() => handle.update({ progress: 2 })).toThrow('pushAlert("a"): "progress" is 2');
    expect((store().get('a') as { progress: number }).progress).toBe(0.6);
  });

  it('update(patch) removes a field set to undefined', () => {
    const handle = pushAlert({ id: 'a', tone: 'info', title: 'Copy', progress: 0.1 });
    handle.update({ progress: undefined });
    expect(store().get('a')).toEqual({ id: 'a', tone: 'info', title: 'Copy' });
  });

  it('dismiss() and dismissAlert(id) remove it, in the event and in the store', () => {
    const handle = pushAlert({ id: 'a', tone: 'info', title: 'A' });
    pushAlert({ id: 'b', tone: 'info', title: 'B' });
    handle.dismiss();
    expect(store().has('a')).toBe(false);
    expect(heard.at(-1)).toEqual({ id: 'a', alert: null });
    dismissAlert('b');
    expect(store().size).toBe(0);
    expect(heard.at(-1)).toEqual({ id: 'b', alert: null });
  });

  it('dismissing an alert already gone sends nothing', () => {
    const handle = pushAlert({ id: 'a', tone: 'info', title: 'A' });
    handle.dismiss();
    const count = heard.length;
    handle.dismiss();
    dismissAlert('a');
    expect(heard).toHaveLength(count);
  });

  it('update() after the alert was closed (by the user, or dismiss) leaves it closed', () => {
    const handle = pushAlert({ id: 'a', tone: 'info', title: 'A', progress: 0 });
    dismissAlert('a');
    handle.update({ progress: 0.5 });
    expect(store().has('a')).toBe(false);
  });

  it('throws, naming the problem, and sends nothing', () => {
    expect(() => pushAlert({ tone: 'blue' as never, title: 'x' })).toThrow('pushAlert: "tone" is "blue"; it is one of info, success, warning, danger.');
    expect(() => pushAlert({ tone: 'info', title: '' })).toThrow('"title" is "", not a non-empty text');
    expect(() => pushAlert({ tone: 'info', title: 'x', progress: 1.5 })).toThrow('"progress" is 1.5');
    expect(() => pushAlert({ tone: 'info', title: 'x', actions: [{ label: '', onClick: () => undefined }] })).toThrow('"actions[0].label"');
    expect(() => pushAlert({ tone: 'info', title: 'x', actions: [{ label: 'Go' } as never] })).toThrow('"actions[0]" needs onClick');
    expect(() => pushAlert({ tone: 'info', title: 'x', actions: [{ label: 'Go', href: 'javascript:alert(1)' }] })).toThrow('"actions[0].href"');
    expect(() => pushAlert({ tone: 'info', title: 'x', actions: [{ label: 'Go', href: '/a', onClick: () => undefined }] })).toThrow('both onClick and href');
    expect(heard).toEqual([]);
  });

  it('dismissAlert needs an id', () => {
    expect(() => dismissAlert('')).toThrow('dismissAlert needs the id');
  });
});
