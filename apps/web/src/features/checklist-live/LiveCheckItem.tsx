import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ChecklistInstanceSummary, ChecklistItemSummary, ChecklistScaleSummary, ChecklistSummary } from '../../shared/api/types.js';
import { plainText, RichText } from '../../shared/RichText.js';
import { Button } from '../../shared/ui.js';
import { NumberAnswer } from '../../shared/NumberAnswer.js';
import { measureOf } from '../checklist-conduct/checklistNumber.js';
import { itemOptions, itemResult, selectedKey } from './model.js';

type Props = {
  item: ChecklistItemSummary;
  checklist: ChecklistSummary;
  instance: ChecklistInstanceSummary | null;
  scales: ChecklistScaleSummary[];
  busy: boolean;
  onAnswer: (input: { checked?: boolean; scaleLevel?: number; numberValue?: number; comment?: string }) => void;
  onClear: () => void;
  onSkip: () => void;
};

function LiveOptions({ options, current, scaled, busy, onClear, onPick }: {
  options: ReturnType<typeof itemOptions>['options']; current: number | null | undefined; scaled: boolean; busy: boolean;
  onClear: () => void; onPick: (input: { checked?: boolean; scaleLevel?: number }) => void;
}) {
  return <>{options.map((option) => <button key={option.key} type="button" aria-pressed={current === option.key} disabled={busy} title={option.description ? plainText(option.description) : undefined}
    onClick={() => (current === option.key ? onClear() : onPick(scaled ? { scaleLevel: option.key } : { checked: option.key === 1 }))}>{option.label}</button>)}</>;
}

/** One criterion of a check run now: the answer, «N/A» where the sheet allows it, and a remark. */
export function LiveCheckItem({ item, checklist, instance, scales, busy, onAnswer, onClear, onSkip }: Props) {
  const { t } = useTranslation();
  const result = itemResult(instance, item.id);
  const [comment, setComment] = useState(result?.comment ?? '');
  const { options, scale } = itemOptions(item, checklist, scales, t);
  const key = selectedKey(instance, item.id, scale);
  const skipped = result?.answerState === 'skipped';
  const noteLabel = item.noteQuestion || t('liveCheck.comment');
  const note = comment === (result?.comment ?? '') ? {} : { comment };
  const measure = measureOf(item, result ?? undefined, (answer) => onAnswer({ ...answer, ...note }));
  return <li className="live-item">
    <div className="live-item-text"><RichText value={item.text} />{item.isRequired && <span aria-hidden="true"> *</span>}</div>
    {measure && <NumberAnswer label={plainText(item.text)} measure={measure} disabled={busy} />}
    <div className="live-answers" role="group" aria-label={plainText(item.text)}>
      {!measure && <LiveOptions options={options} current={key} scaled={Boolean(scale)} busy={busy} onClear={onClear} onPick={(picked) => onAnswer({ ...picked, ...note })} />}
      {item.allowSkip && <button type="button" aria-pressed={skipped} disabled={busy} onClick={skipped ? onClear : onSkip}>{t('liveCheck.na')}</button>}
    </div>
    {item.photoRequired && <p className="admin-form__hint">{t('liveCheck.photo')}</p>}
    <div className="live-note">
      <input aria-label={noteLabel} placeholder={noteLabel} maxLength={1000} value={comment} onChange={(event) => setComment(event.target.value)} />
      {instance && comment !== (result?.comment ?? '') && <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => onAnswer({ comment })}>{t('common.save')}</Button>}
    </div>
  </li>;
}
