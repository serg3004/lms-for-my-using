import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ChecklistInstanceSummary, ChecklistItemSummary, ChecklistScaleSummary, ChecklistSummary } from '../../shared/api/types.js';
import { Button } from '../../shared/ui.js';
import { LiveCheckItem } from './LiveCheckItem.js';
import type { useLiveCheck } from './useLiveCheck.js';

type Props = {
  items: ChecklistItemSummary[];
  checklist: ChecklistSummary;
  instance: ChecklistInstanceSummary | null;
  scales: ChecklistScaleSummary[];
  run: Pick<ReturnType<typeof useLiveCheck>, 'busy' | 'waiting' | 'answer' | 'clear' | 'skip'>;
};

const modeKey = 'live-check-mode';
const savedMode = () => { try { return localStorage.getItem(modeKey) === 'cards' ? 'cards' as const : 'list' as const; } catch { return 'list' as const; } };

/** The criteria of a check run now: all of them in a list, or one card at a time on a small screen. */
export function LiveCheckItems({ items, checklist, instance, scales, run }: Props) {
  const { t } = useTranslation();
  const [mode, setMode] = useState(savedMode);
  const [at, setAt] = useState(0);
  const index = Math.min(at, Math.max(0, items.length - 1));
  function choose(next: 'list' | 'cards') {
    setMode(next);
    try { localStorage.setItem(modeKey, next); } catch { /* the choice just is not remembered */ }
  }
  const row = (item: ChecklistItemSummary) => <LiveCheckItem key={`${item.id}-${instance?.id ?? 'new'}`} item={item} checklist={checklist} instance={instance} scales={scales} busy={run.busy || run.waiting}
    onAnswer={(input) => {
      run.answer(item.id, input);
      // An answer turns the card; a criterion that asks for a remark waits for it.
      if (mode === 'cards' && ('checked' in input || 'scaleLevel' in input) && !item.noteRequired) setAt(Math.min(index + 1, items.length - 1));
    }} onClear={() => run.clear(item.id)} onSkip={() => run.skip(item.id)} />;
  return <>
    <div className="live-modes live-answers" role="group" aria-label={t('liveCheck.modeLabel')}>
      {(['list', 'cards'] as const).map((key) => <button key={key} type="button" aria-pressed={mode === key} onClick={() => choose(key)}>{t(`liveCheck.mode.${key}`)}</button>)}
    </div>
    {mode === 'list' ? <ol className="live-items">{items.map(row)}</ol> : <>
      <p className="live-count" role="status">{t('liveCheck.card', { number: index + 1, total: items.length })}</p>
      <ol className="live-items live-items--card" start={index + 1}>{items[index] && row(items[index])}</ol>
      <div className="live-turn">
        <Button type="button" variant="secondary" disabled={index === 0} onClick={() => setAt(index - 1)}>{t('liveCheck.back')}</Button>
        <Button type="button" variant="secondary" disabled={index >= items.length - 1} onClick={() => setAt(index + 1)}>{t('liveCheck.next')}</Button>
      </div>
    </>}
  </>;
}
