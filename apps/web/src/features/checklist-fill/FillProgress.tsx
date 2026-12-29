import { useTranslation } from 'react-i18next';

import { Button } from '../../shared/ui.js';
import type { FillState } from './fillState.js';

export const criterionAnchor = (itemId: string) => `criterion-${itemId}`;

/** Brings the first criterion without an answer to the middle of the screen. */
function goTo(itemId: string) {
  document.getElementById(criterionAnchor(itemId))?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
}

type Props = {
  states: Array<{ id: string; state: FillState }>;
  required: { completed: number; total: number };
  editable: boolean;
  onlyOpen: boolean;
  onOnlyOpen: (value: boolean) => void;
  /** The sheet turns findings into tasks when the check is finished. */
  tasks: boolean;
};

/** Stays on top while the sheet is scrolled: how much is done, what was found and where to go next. */
export function FillProgress({ states, required, editable, onlyOpen, onOnlyOpen, tasks }: Props) {
  const { t } = useTranslation();
  const total = states.length;
  const answered = states.filter((entry) => entry.state !== 'open').length;
  const failed = states.filter((entry) => entry.state === 'failed').length;
  const next = states.find((entry) => entry.state === 'open');
  return <div style={{ position: 'sticky', top: 64, zIndex: 5, display: 'grid', gap: 8, margin: '12px 0 16px', padding: '10px 14px', borderRadius: 14, border: '1px solid var(--color-border)', background: 'var(--color-surface)', boxShadow: 'var(--shadow-card)' }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', alignItems: 'baseline', fontSize: 13 }}>
      <strong style={{ fontSize: 15 }}>{t('checklists.fill.answered', { answered, total })}</strong>
      <span style={{ color: 'var(--color-text-muted)', fontWeight: 600 }}>{t('checklists.requiredProgress', { completed: required.completed, total: required.total })}</span>
      {failed > 0 && <span style={{ color: 'var(--color-danger-text)', fontWeight: 700 }}>{t(tasks ? 'checklists.fill.failedTasks' : 'checklists.fill.failed', { count: failed })}</span>}
    </div>
    <div role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={answered} aria-label={t('checklists.fill.progress')} style={{ display: 'flex', height: 8, borderRadius: 999, overflow: 'hidden', background: 'var(--color-surface-muted)' }}>
      <span style={{ width: `${total ? ((answered - failed) / total) * 100 : 0}%`, background: 'var(--color-success)' }} />
      <span style={{ width: `${total ? (failed / total) * 100 : 0}%`, background: 'var(--color-danger)' }} />
    </div>
    {editable && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 13 }}>
        <input type="checkbox" style={{ width: 18, height: 18, flex: 'none' }} checked={onlyOpen} onChange={(event) => onOnlyOpen(event.target.checked)} />
        {t('checklists.fill.onlyOpen')}
      </label>
      {next
        ? <Button type="button" size="sm" variant="secondary" style={{ minHeight: 44 }} onClick={() => goTo(next.id)}>{t('checklists.fill.next')}</Button>
        : total > 0 && <span style={{ color: 'var(--color-success)', fontWeight: 700, fontSize: 13 }}>{t('checklists.fill.all')}</span>}
    </div>}
  </div>;
}
