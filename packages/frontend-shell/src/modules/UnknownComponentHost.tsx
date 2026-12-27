import React from 'react';
import { UnknownComponentProvider } from '@wadeck-app/dsl-renderer';
import { describeMissingComponent, MissingModuleComponent } from './MissingModuleComponent.js';

export function UnknownComponentHost({ listed, children }: { listed: readonly string[]; children: React.ReactNode }): React.ReactElement {
  return (
    <UnknownComponentProvider render={(type) => (describeMissingComponent(type) === undefined ? undefined : <MissingModuleComponent type={type} listed={listed} />)}>
      {children}
    </UnknownComponentProvider>
  );
}
