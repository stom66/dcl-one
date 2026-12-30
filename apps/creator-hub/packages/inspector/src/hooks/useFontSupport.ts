import { useCallback, useEffect, useState } from 'react';

import { FONT_SRC_MIN_SDK } from '../lib/scene-fonts';
import { isSdkTooOld } from '../lib/sdk/operations/add-asset/compatibility';
import { getSdkRequirement, updateSceneSdk } from '../lib/sdk/operations/add-asset/scene-sdk';

type SdkUpdate = 'idle' | 'updating' | 'failed';

/** Whether the scene's SDK can draw custom fonts, and the update that makes it so. */
export function useFontSupport() {
  const [tooOld, setTooOld] = useState(false);
  const [update, setUpdate] = useState<SdkUpdate>('idle');

  useEffect(() => {
    let cancelled = false;
    void getSdkRequirement(FONT_SRC_MIN_SDK).then(requirement => {
      if (!cancelled) setTooOld(isSdkTooOld(requirement));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const updateSdk = useCallback(async () => {
    setUpdate('updating');
    const updated = await updateSceneSdk(FONT_SRC_MIN_SDK);
    setUpdate(updated ? 'idle' : 'failed');
    if (updated) setTooOld(false);
  }, []);

  return { tooOld, update, updateSdk };
}
