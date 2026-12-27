import { useCallback, useEffect, useState } from 'react';

import { listCardMarks } from '../../shared/api/employeeCard.js';

/** The marks of presence of a person, kept on the server. `reload` reads them again after a scan. */
export function useCardMarks(personId: string | null): [Array<{ at: string }>, () => void] {
  const [marks, setMarks] = useState<Array<{ at: string }>>([]);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    setMarks([]);
  }, [personId]);

  useEffect(() => {
    if (!personId) return undefined;
    let active = true;
    listCardMarks(personId).then((data) => { if (active) setMarks(data.items); }).catch(() => undefined);
    return () => { active = false; };
  }, [personId, version]);

  return [marks, useCallback(() => setVersion((current) => current + 1), [])];
}
