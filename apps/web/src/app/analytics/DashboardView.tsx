import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getOverview, type Board, type OverviewResponse } from '../../shared/api/analytics.js';
import { AdminPageHeader } from '../../shared/adminPage.js';
import { useToast } from '../../shared/learning.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button, PageState } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { activeBoard, replaceBoard } from './boards.js';
import { BoardTabs } from './BoardTabs.js';
import { CourseTable } from './CourseTable.js';
import { DashboardFilters, type DashboardFilter } from './DashboardFilters.js';
import { DashboardGrid, EditPanel } from './DashboardGrid.js';
import { useBoards } from './useBoards.js';
import { useUrlFilters } from '../../shared/urlState.js';

/** Stage 28.6: the dashboard of «Аналитика обучения»: filters, the person's own layouts, cards and the table of courses. */
export function DashboardView() {
  const { t } = useTranslation();
  const toast = useToast();
  const [filter, setFilter] = useUrlFilters<DashboardFilter>({ period: 'month', courseId: '', userId: '' });
  const [draft, setDraft] = useState<Board | null>(null);
  const [options, setOptions] = useState<OverviewResponse['options'] | null>(null);
  const { boards, keep } = useBoards(() => toast.show(t('analytics.boards.saveError'), 'error'));
  const { state } = useAsyncData<OverviewResponse>(
    (signal) => getOverview(filter, signal).then((data) => { setOptions(data.options); return data; }),
    [filter.period, filter.courseId, filter.userId],
    { unauthenticated: t('analytics.sessionExpired'), error: t('analytics.loadError') },
  );
  const board = draft ?? activeBoard(boards);
  const finish = (save: boolean) => {
    if (save && draft) keep(replaceBoard(boards, draft));
    setDraft(null);
    toast.show(t(save ? 'analytics.boards.saved' : 'analytics.boards.cancelled'));
  };
  const actions = draft ? <>
    <Button className="lr-btn" onClick={() => finish(false)} type="button" variant="secondary"><LineIcon name="x" size={16} /> {t('common.cancel', 'Cancel')}</Button>
    <Button className="lr-btn" onClick={() => finish(true)} type="button"><LineIcon name="save" size={16} /> {t('analytics.boards.save')}</Button>
  </> : <Button className="lr-btn" onClick={() => setDraft(board)} type="button" variant="secondary"><LineIcon name="gear" size={16} /> {t('analytics.boards.edit')}</Button>;

  return (
    <>
      <AdminPageHeader eyebrow={t('analytics.eyebrow')} primary={actions} subtitle={t('analytics.subtitle')} title={t('analytics.title')} />
      <DashboardFilters onChange={setFilter} options={options} value={filter} />
      <BoardTabs disabled={draft !== null} onChange={(value, done) => { keep(value); if (done !== 'switched') toast.show(t(done === 'deleted' ? 'analytics.boards.deleted' : 'analytics.boards.saved')); }} value={boards} />
      {draft && <EditPanel board={draft} onChange={setDraft} />}
      {state.status === 'loading' && <PageState message={t('analytics.loading')} variant="loading" />}
      {(state.status === 'error' || state.status === 'unauthenticated') && <PageState message={state.message} title={t('analytics.title')} variant="error" />}
      {state.status === 'loaded' && <>
        {state.data.truncated && <p className="an-note" role="status">{t('analytics.truncated')}</p>}
        <DashboardGrid board={board} data={state.data} editing={draft !== null} onChange={setDraft} />
        <CourseTable courses={state.data.courseTable} />
      </>}
      {toast.node}
    </>
  );
}
