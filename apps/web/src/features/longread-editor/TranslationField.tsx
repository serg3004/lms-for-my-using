import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AI_MAX_INPUT_CHARS } from '@lms/shared/ai';
import type { longreadTranslationFields, LongreadLanguage } from '@lms/shared/longread-translations';

import { AiDraftButton } from '../ai-assist/AiDraftButton.js';

export type Field = ReturnType<typeof longreadTranslationFields>[number];

export function TranslationField({ field, saved, primary, target, current, onApply }: {
  field: Field; saved: string; primary: LongreadLanguage; target: LongreadLanguage; current: boolean; onApply: (text: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [text, setText] = useState(saved);
  const applyDraft = (draft: string) => {
    if (!field.key.includes('/runs/')) return setText(draft);
    const leading = field.source.match(/^\s*/u)?.[0] ?? '';
    const trailing = field.source.match(/\s*$/u)?.[0] ?? '';
    setText(leading + draft.trim() + trailing);
  };
  return <>
    <label htmlFor={`${id}-source`}>{t('longreadTranslations.source')}</label>
    <textarea id={`${id}-source`} readOnly rows={3} value={field.source} lang={primary} />
    <label htmlFor={id}>{t('longreadTranslations.targetText')}</label>
    <textarea id={id} rows={3} maxLength={field.max} value={text} lang={target} onChange={(event) => setText(event.target.value)} />
    <div className="admin-form__actions">
      {field.source.length <= AI_MAX_INPUT_CHARS && <AiDraftButton feature="translate" text={field.source} language={target}
        label={t('longreadTranslations.ai')} onDraft={applyDraft} />}
      <button type="button" className="admin-btn admin-btn--primary" disabled={text.length > field.max || (text === saved && (current || !text.trim()))}
        onClick={() => onApply(text)}>{t('longreadTranslations.apply')}</button>
    </div>
    {text.length > field.max && <p role="alert">{t('longreadTranslations.tooLong', { limit: field.max })}</p>}
  </>;
}
