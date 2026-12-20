import React from 'react';
import { UnknownComponentProvider } from '@wadeck-app/dsl-renderer';
import { useModuleLibStatuses } from './useModuleLibs.js';

// `<moduleId>:<Name>` is how a module's component is written in a view; anything else is a type the shell does not own.
export function describeMissingComponent(type: string): { moduleId: string; name: string } | undefined {
  const match = /^([A-Za-z0-9][A-Za-z0-9_-]*):(.+)$/.exec(type);
  return match === null ? undefined : { moduleId: match[1] as string, name: match[2] as string };
}

// What a page draws for a module component that is not registered (yet): the real reason, and the component itself replaces it once registered.
export function MissingModuleComponent({ type, listed }: { type: string; listed: readonly string[] }): React.ReactElement {
  const statuses = useModuleLibStatuses();
  const { moduleId, name } = describeMissingComponent(type) as { moduleId: string; name: string };
  const status = statuses[moduleId];
  if (status?.state === 'loading') {
    return <p className="p-2 text-muted">Loading the components of "{moduleId}"...</p>;
  }
  if (status?.state === 'error') {
    return (
      <p role="alert" className="p-2 text-danger">
        {status.message}
      </p>
    );
  }
  if (status?.state === 'ready') {
    return (
      <p role="alert" className="p-2 text-danger">
        The module "{moduleId}" is loaded but has no component "{name}" (check the name in the view against the entries of its dsl-lib).
      </p>
    );
  }
  if (!listed.includes(moduleId)) {
    return (
      <p role="alert" className="p-2 text-danger">
        The module "{moduleId}" is not listed by app-core (not registered, or being reloaded): its component "{name}" cannot be drawn.
      </p>
    );
  }
  return (
    <p role="alert" className="p-2 text-danger">
      The module "{moduleId}" declares no components, so "{name}" is unknown.
    </p>
  );
}

export function UnknownComponentHost({ listed, children }: { listed: readonly string[]; children: React.ReactNode }): React.ReactElement {
  return (
    <UnknownComponentProvider render={(type) => (describeMissingComponent(type) === undefined ? undefined : <MissingModuleComponent type={type} listed={listed} />)}>
      {children}
    </UnknownComponentProvider>
  );
}
