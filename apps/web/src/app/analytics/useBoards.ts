import { useEffect, useState } from 'react';

import { getDashboards, saveDashboards, type Dashboards } from '../../shared/api/analytics.js';
import { withMain } from './boards.js';

/** The person's dashboards: shown at once and kept on the server; a failed save is reported and the screen keeps the change. */
export function useBoards(onError: () => void) {
  const [boards, setBoards] = useState<Dashboards>(() => withMain({ activeId: 'main', boards: [] }));

  useEffect(() => {
    const controller = new AbortController();
    getDashboards(controller.signal).then((value) => setBoards(withMain(value))).catch(() => undefined);
    return () => controller.abort();
  }, []);

  const keep = (value: Dashboards) => {
    setBoards(value);
    saveDashboards(value).catch(onError);
  };
  return { boards, keep };
}
