import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getChecklistWorkplaceSettings } from './api/checklists.js';

const CHANGED = 'workplace-checks-changed';

/** Said after the settings are saved, so the screens already open follow the switch. */
export const workplaceChecksChanged = () => window.dispatchEvent(new Event(CHANGED));

/** Whether the module is switched on. Unknown counts as on: the server refuses what is switched off anyway. */
export function useWorkplaceChecksOn(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    let cancelled = false;
    const read = () => void Promise.resolve()
      .then(() => getChecklistWorkplaceSettings())
      .then((settings) => { if (!cancelled) setOn(settings?.moduleEnabled !== false); })
      .catch(() => undefined);
    read();
    window.addEventListener(CHANGED, read);
    return () => { cancelled = true; window.removeEventListener(CHANGED, read); };
  }, []);
  return on;
}

/** Shows itself only while the module is switched off. */
export function WorkplaceChecksOffNotice() {
  const { t } = useTranslation();
  if (useWorkplaceChecksOn()) return null;
  return (
    <div className="ui-state" role="status" style={{ marginBottom: 16 }}>
      <p>{t('checklistSessions.off', 'Workplace checks are switched off. New checks cannot be scheduled or conducted; past results stay available.')}</p>
    </div>
  );
}
