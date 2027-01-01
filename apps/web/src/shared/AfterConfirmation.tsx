import { useEffect, useState, type ReactNode } from 'react';

import { ensureConfirmed } from './api/confirmation.js';

/** A window that shows personal data as a file opens only for a person who has just shown it is them. */
export function AfterConfirmation({ onRefused, children }: { onRefused: () => void; children: ReactNode }) {
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    let active = true;
    void ensureConfirmed().then((ok) => {
      if (!active) return;
      if (ok) setConfirmed(true);
      else onRefused();
    });
    return () => { active = false; };
    // Asked once, when the window is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return confirmed ? <>{children}</> : null;
}
