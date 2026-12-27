import React from 'react';
import { CheckedText } from './CheckedText.js';
import { LIMITS, patchOverrides } from './instanceSettings.js';
import { useEffectiveInstance } from './useInstance.js';

export function TitleSection(): React.ReactElement {
  const eff = useEffectiveInstance();
  return <CheckedText field="titlePrefix" label={`Title prefix (max ${LIMITS.titlePrefix}, empty for none)`} value={eff.titlePrefix ?? ''} onValid={(v) => patchOverrides({ titlePrefix: v })} />;
}
