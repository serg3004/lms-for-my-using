import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { GlossaryEntry } from '../../shared/terms.js';

const MAX_TERMS = 100;

/** The words of this longread and what they mean. Unfinished rows are kept in the draft and are not shown to readers. */
export function GlossaryEditor({ value, onChange }: { value: GlossaryEntry[]; onChange: (value: GlossaryEntry[]) => void }) {
  const { t } = useTranslation(), id = useId();
  const update = (index: number, patch: Partial<GlossaryEntry>) => onChange(value.map((entry, at) => at === index ? { ...entry, ...patch } : entry));
  return <details style={{ gridColumn: '1 / -1' }}>
    <summary style={{ minHeight: 44, cursor: 'pointer' }}>{t('longreadGlossary.title', { count: value.length })}</summary>
    <p>{t('longreadGlossary.hint')}</p>
    {value.map((entry, index) => <fieldset key={index} className="admin-card" style={{ minWidth: 0, marginBlock: 8, padding: 12 }}>
      <legend>{index + 1}</legend>
      <label htmlFor={`${id}-t${index}`}>{t('longreadGlossary.term')}</label>
      <input id={`${id}-t${index}`} value={entry.term} maxLength={200} style={{ width: '100%' }} onChange={(event) => update(index, { term: event.target.value })} />
      <label htmlFor={`${id}-d${index}`}>{t('longreadGlossary.definition')}</label>
      <textarea id={`${id}-d${index}`} rows={2} value={entry.definition} maxLength={500} style={{ width: '100%' }} onChange={(event) => update(index, { definition: event.target.value })} />
      <button type="button" className="admin-btn admin-btn--secondary" onClick={() => onChange(value.filter((_, at) => at !== index))}>{t('longreadGlossary.remove')}</button>
    </fieldset>)}
    <button type="button" className="admin-btn admin-btn--secondary" disabled={value.length >= MAX_TERMS} onClick={() => onChange([...value, { term: '', definition: '' }])}>{t('longreadGlossary.add')}</button>
  </details>;
}
