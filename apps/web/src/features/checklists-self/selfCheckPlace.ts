import { useEffect, useState } from 'react';
import type { TFunction } from 'i18next';

import { getSelfCheckPlaceRules, saveSelfCheckPlace } from '../../shared/api/selfCheckPlace.js';

type Outcome = Parameters<typeof saveSelfCheckPlace>[1];

function currentPlace(): Promise<Outcome> {
  if (!('geolocation' in navigator)) return Promise.resolve({ status: 'unavailable' });
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ status: 'captured', latitude: position.coords.latitude, longitude: position.coords.longitude, accuracyMeters: position.coords.accuracy }),
      (error) => resolve({ status: error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable' }),
      { timeout: 10_000 },
    );
  });
}

/**
 * Stage 28.7: before a self-filled check is finished, its place is recorded once when the organization asks for it.
 * Never blocks by itself: the server decides whether the check may be finished.
 */
export async function recordSelfCheckPlace(instanceId: string): Promise<void> {
  try {
    const rules = await getSelfCheckPlaceRules(instanceId);
    if (rules.policy === 'off' || rules.place === 'captured') return;
    await saveSelfCheckPlace(instanceId, await currentPlace());
  } catch {
    // The finish request answers with the reason if something required is missing.
  }
}

/** The reason of a refused finish in the words of the person, or null for any other error. */
export function selfCheckBlockMessage(message: string, t: TFunction): string | null {
  if (message.startsWith('The place of the check is required')) return t('checklists.placeRequired', 'The check cannot be finished without the place. Allow the location in the browser and try again.');
  if (message.startsWith('A photo made on the spot is required')) return t('checklists.sitePhotoRequired', 'The check cannot be finished without a photo made on the spot. Attach a photo to any criterion and try again.');
  return null;
}

/** Whether the organization asks for a photo made on the spot: then every criterion offers one, not only those that require their own. */
export function useSitePhotoRequired(instanceId: string, enabled: boolean): boolean {
  const [required, setRequired] = useState(false);
  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    Promise.resolve()
      .then(() => getSelfCheckPlaceRules(instanceId))
      .then((rules) => { if (active) setRequired(rules.requirePhoto === true); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [instanceId, enabled]);
  return required;
}
