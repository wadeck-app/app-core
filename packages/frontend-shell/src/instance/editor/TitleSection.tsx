import React from 'react';
import { CheckedText } from './CheckedText.js';
import { LIMITS, patchOverrides } from '../model/instanceSettings.js';
import { useEffectiveInstance } from '../model/useInstance.js';

export function TitleSection(): React.ReactElement {
  const eff = useEffectiveInstance();
  return <CheckedText field="titlePrefix" label={`Title prefix (max ${LIMITS.titlePrefix}, empty for none)`} value={eff.titlePrefix ?? ''} onValid={(v) => patchOverrides({ titlePrefix: v })} />;
}
