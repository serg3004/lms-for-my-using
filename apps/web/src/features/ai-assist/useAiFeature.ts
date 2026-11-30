import type { AiFeature, AiStatus } from '@lms/shared/ai';
import { useEffect, useState } from 'react';

import { getAiStatus } from '../../shared/api/ai.js';

const NOTHING: AiStatus = { available: false, features: [] };

/**
 * PR 560: whether an AI function may be offered here. Anything but a clear "yes" (loading, an error, a provider that is not
 * connected, an organization that has not agreed) means false, so the interface shows nothing at all.
 */
export function useAiFeature(feature: AiFeature): boolean {
  const [status, setStatus] = useState<AiStatus>(NOTHING);
  useEffect(() => {
    let live = true;
    getAiStatus().then((next) => { if (live) setStatus(next); }).catch(() => { if (live) setStatus(NOTHING); });
    return () => { live = false; };
  }, []);
  return status.available && status.features.includes(feature);
}
