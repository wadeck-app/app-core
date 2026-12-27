import React from 'react';
import { BrandText } from './BrandText.js';
import { useEffectiveInstance } from '../model/useInstance.js';

// The brand of the top bar: the label the user chose, or the one of instance.json, or today's bold "app-core".
export function InstanceBrand(): React.ReactElement {
  return <BrandText eff={useEffectiveInstance()} />;
}
