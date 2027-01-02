import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getLongreadOverview, type LongreadOverview, type OverviewQuery } from '../../shared/api/longreadOverview.js';
import { Button } from '../../shared/ui.js';
import { AnalyticsFilters } from './AnalyticsFilters.js';
import { AnalyticsGrid } from './AnalyticsGrid.js';
import { DashboardTabs, DashboardWindows } from './DashboardBoards.js';
import { useDashboards } from './useDashboards.js';

/**
 * The analytics tab of the longread library: filters (period, longread, employee), dashboards («Основной», your own) and the cards
 * of the current dashboard. «Настроить дашборд» turns on the layout mode: move a card (drag or the arrows), choose its size, hide it;
 * the changes are saved or cancelled together.
 */
export function LongreadLibraryAnalytics() {
  const { t } = useTranslation();
  const baseId = useId();
  const [filters, setFilters] = useState<OverviewQuery>({ period: 'month' });
  const [data, setData] = useState<LongreadOverview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setProblem(null);
    getLongreadOverview(filters, controller.signal).then(setData).catch((failure: unknown) => { if (!controller.signal.aborted) { void failure; setProblem(t('longreadLibraryAnalytics.loadError', 'Unable to load the analytics.')); } });
    return () => controller.abort();
  }, [filters, t]);

  const boards = useDashboards(setProblem);
  const { current, editing, busy, shown, startEditing, setEditing, move, patch, save, reset } = boards;
  const set = (change: Partial<OverviewQuery>) => setFilters((value) => ({ ...value, ...change }));

  return <div className="lra">
    <div className="lra-top">
      <div className="lra-toolbar">
        {!editing ? <Button disabled={!current} onClick={startEditing} type="button" variant="secondary">{t('longreadLibraryAnalytics.customize', 'Customize dashboard')}</Button> : <>
          <Button disabled={busy} onClick={() => void save()} type="button" variant="primary">{t('common.save', 'Save')}</Button>
          <Button disabled={busy} onClick={() => setEditing(false)} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
          <Button disabled={busy} onClick={reset} type="button" variant="ghost">{t('longreadLibraryAnalytics.reset', 'Reset layout')}</Button>
        </>}
      </div>
    </div>

    <AnalyticsFilters baseId={baseId} data={data} filters={filters} set={set} />

    {problem && <p className="admin-form__error" role="alert">{problem}</p>}

    <DashboardTabs baseId={baseId} boards={boards} />

    {data ? <AnalyticsGrid data={data} editing={editing} onMove={move} onPatch={patch} shown={shown} /> : <p role="status">{t('longreadLibraryAnalytics.loading', 'Loading…')}</p>}

    <DashboardWindows baseId={baseId} boards={boards} />
  </div>;
}
