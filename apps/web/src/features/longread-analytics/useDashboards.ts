import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  CARD_IDS, createLongreadDashboard, deleteLongreadDashboard, listLongreadDashboards, updateLongreadDashboard,
  type Dashboard, type DashboardCard,
} from '../../shared/api/longreadOverview.js';

const defaultCards = (): DashboardCard[] => CARD_IDS.map((id) => ({ id, size: id === 'kpi' ? 'l' : 'm', hidden: false }));
const mainName = '';

/** The first dashboard has no name of its own: it is shown as «Основной». */
function useDashboardLabel() {
  const { t } = useTranslation();
  const mainLabel = t('longreadLibraryAnalytics.main', 'Main');
  return useCallback((dashboard: Dashboard) => dashboard.name === mainName ? mainLabel : dashboard.name, [mainLabel]);
}

/** The layout while it is being changed: kept apart from the saved one until «Сохранить». */
function useLayoutDraft() {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DashboardCard[]>([]);
  const [draftName, setDraftName] = useState('');
  function move(from: number, to: number) {
    if (to < 0 || to >= draft.length || from === to) return;
    setDraft((cards) => { const next = [...cards]; const [item] = next.splice(from, 1); next.splice(to, 0, item!); return next; });
  }
  const patch = (index: number, change: Partial<DashboardCard>) => setDraft((cards) => cards.map((card, at) => at === index ? { ...card, ...change } : card));

  return { editing, setEditing, draft, setDraft, draftName, setDraftName, move, patch };
}

/** The saved dashboards, the chosen one and its layout while it is being changed. A failure is told by `setProblem`. */
export function useDashboards(setProblem: (problem: string | null) => void) {
  const { t } = useTranslation();
  const [dashboards, setDashboards] = useState<Dashboard[] | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [newName, setNewName] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const { editing, setEditing, draft, setDraft, draftName, setDraftName, move, patch } = useLayoutDraft();
  const labelOf = useDashboardLabel();

  const loadDashboards = useCallback(async (select?: string) => {
    try {
      const items = await listLongreadDashboards();
      setDashboards(items);
      setCurrentId((current) => select ?? (items.some((item) => item.id === current) ? current : items[0]?.id ?? null));
    } catch { setProblem(t('longreadLibraryAnalytics.dashboardError', 'Unable to load the dashboards.')); }
  }, [t, setProblem]);
  useEffect(() => { void loadDashboards(); }, [loadDashboards]);

  const current = dashboards?.find((item) => item.id === currentId) ?? null;
  const shown = useMemo(() => (editing ? draft : current?.cards ?? defaultCards()), [editing, draft, current]);

  function startEditing() {
    if (!current) return;
    setDraft(current.cards.map((card) => ({ ...card })));
    setDraftName(labelOf(current));
    setEditing(true);
  }
  async function save() {
    if (!current) return;
    setBusy(true); setProblem(null);
    try {
      const name = draftName.trim();
      await updateLongreadDashboard(current.id, { cards: draft, ...(name && name !== labelOf(current) ? { name } : {}) });
      await loadDashboards(current.id);
      setEditing(false);
    } catch { setProblem(t('longreadLibraryAnalytics.saveError', 'Unable to save the dashboard.')); }
    finally { setBusy(false); }
  }
  async function create() {
    if (!newName.trim()) return;
    setBusy(true); setProblem(null);
    try { const created = await createLongreadDashboard(newName.trim()); await loadDashboards(created.id); setNaming(false); setNewName(''); }
    catch { setProblem(t('longreadLibraryAnalytics.saveError', 'Unable to save the dashboard.')); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!current) return;
    setBusy(true);
    try { await deleteLongreadDashboard(current.id); setDeleting(false); setEditing(false); setCurrentId(null); await loadDashboards(); }
    catch { setProblem(t('longreadLibraryAnalytics.saveError', 'Unable to save the dashboard.')); setDeleting(false); }
    finally { setBusy(false); }
  }

  return {
    dashboards, current, currentId, setCurrentId, shown, labelOf, editing, setEditing, draftName, setDraftName,
    naming, setNaming, newName, setNewName, deleting, setDeleting, busy, startEditing, move, patch, save, create, remove, reset: () => setDraft(defaultCards()),
  };
}
