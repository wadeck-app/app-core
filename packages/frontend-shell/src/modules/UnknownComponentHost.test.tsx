import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ModuleLibsProvider, type ModuleLibStatuses } from '../host/useModuleLibs.js';
import { describeMissingComponent, MissingModuleComponent } from './MissingModuleComponent.js';

const show = (statuses: ModuleLibStatuses, listed: string[], type: string): void => {
  render(
    <ModuleLibsProvider value={statuses}>
      <MissingModuleComponent type={type} listed={listed} />
    </ModuleLibsProvider>,
  );
};

describe('describeMissingComponent', () => {
  it('ignores a type that is not <moduleId>:<Name>', () => {
    expect(describeMissingComponent('Button')).toBeUndefined();
    expect(describeMissingComponent(':X')).toBeUndefined();
  });
  it('splits a module type', () => {
    expect(describeMissingComponent('machine:AdminKeyChip')).toEqual({ moduleId: 'machine', name: 'AdminKeyChip' });
  });
});

describe('MissingModuleComponent', () => {
  it('says the components are loading', () => {
    show({ machine: { state: 'loading' } }, ['machine'], 'machine:A');
    expect(screen.getByText(/Loading the components of "machine"/)).toBeTruthy();
  });
  it('shows the load failure with its retry message', () => {
    show({ machine: { state: 'error', message: 'Failed to load machine. Trying again in 2 s.' } }, ['machine'], 'machine:A');
    expect(screen.getByRole('alert').textContent).toContain('Trying again in 2 s');
  });
  it('says the module is not listed', () => {
    show({}, ['task'], 'machine:A');
    expect(screen.getByRole('alert').textContent).toMatch(/module "machine" is not listed/i);
  });
  it('says the module is loaded but has no such component', () => {
    show({ machine: { state: 'ready', generation: 1 } }, ['machine'], 'machine:A');
    expect(screen.getByRole('alert').textContent).toMatch(/has no component "A"/);
  });
  it('says the module declares no components when listed without a lib', () => {
    show({}, ['machine'], 'machine:A');
    expect(screen.getByRole('alert').textContent).toMatch(/declares no components/);
  });
});
