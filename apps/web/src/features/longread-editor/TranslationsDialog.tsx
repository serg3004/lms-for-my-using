import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AI_MAX_INPUT_CHARS } from '@lms/shared/ai';
import {
  longreadCoverFields, longreadLanguageSchema, longreadLanguages, longreadTranslationFields, translatedText,
  type LongreadLanguage, type LongreadTranslations,
} from '@lms/shared/longread-translations';

import { Dialog } from '../../shared/ui.js';
import { AiDraftButton } from '../ai-assist/AiDraftButton.js';

type Chapter = Parameters<typeof longreadTranslationFields>[0];
type Field = ReturnType<typeof longreadTranslationFields>[number];

export function TranslationsDialog({ chapters, cover, value, onChange, onClose }: {
  chapters: Chapter[];
  cover: unknown;
  value?: LongreadTranslations;
  onChange: (value: LongreadTranslations) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const primary = value?.primary ?? longreadLanguageSchema.safeParse(i18n.language.split('-')[0]).data ?? 'ru';
  const versions = value?.versions ?? {};
  const [target, setTarget] = useState<LongreadLanguage>(() => longreadLanguages.find((language) => versions[language]) ?? longreadLanguages.find((language) => language !== primary)!);
  const [section, setSection] = useState(chapters[0]?.anchor ?? '');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [fieldKey, setFieldKey] = useState('');
  const chapter = chapters.find((item) => item.anchor === section);
  const fields = section === '/cover' ? longreadCoverFields(cover) : chapter ? longreadTranslationFields(chapter) : [];
  const texts = versions[target];
  const missing = fields.filter((field) => !texts || !translatedText(texts, field));
  const visible = onlyMissing ? missing : fields;
  const field = visible.find((item) => item.key === fieldKey) ?? visible[0];

  function changePrimary(language: LongreadLanguage) {
    // A saved additional version stays intact until the author removes it explicitly.
    onChange({ primary: language, versions });
    if (target === language) setTarget(longreadLanguages.find((candidate) => candidate !== language)!);
  }

  function removeVersion() {
    const next = { ...versions };
    delete next[target];
    onChange({ primary, versions: next });
    setConfirmRemove(false);
  }

  function saveField(field: Field, text: string) {
    const next = { ...texts };
    if (text.trim()) next[field.key] = { source: field.source, text };
    else delete next[field.key];
    onChange({ primary, versions: { ...versions, [target]: next } });
  }

  return <Dialog open onClose={onClose} labelledBy={id} className="admin-dialog">
    <div className="admin-dialog__header">
      <h2 id={id}>{t('longreadTranslations.title')}</h2>
      <button className="admin-dialog__close" type="button" aria-label={t('common.close')} onClick={onClose}>✕</button>
    </div>
    <div className="admin-form">
      <label htmlFor={`${id}-primary`}>{t('longreadTranslations.primary')}</label>
      <select id={`${id}-primary`} value={primary} onChange={(event) => changePrimary(longreadLanguageSchema.parse(event.target.value))}>
        {longreadLanguages.map((language) => <option key={language} value={language} disabled={!!versions[language]}>{t(`longreadTranslations.languages.${language}`)}</option>)}
      </select>
      <label htmlFor={`${id}-target`}>{t('longreadTranslations.target')}</label>
      <select id={`${id}-target`} value={target} onChange={(event) => { setTarget(longreadLanguageSchema.parse(event.target.value)); setFieldKey(''); setConfirmRemove(false); }}>
        {longreadLanguages.filter((language) => language !== primary).map((language) => <option key={language} value={language}>{t(`longreadTranslations.languages.${language}`)}</option>)}
      </select>
      {texts ? null : <button type="button" className="admin-btn admin-btn--secondary"
        onClick={() => onChange({ primary, versions: { ...versions, [target]: {} } })}>{t('longreadTranslations.add')}</button>}
      {texts && <>
        {confirmRemove ? <div className="admin-form__actions">
          <button type="button" className="admin-btn admin-btn--secondary" onClick={() => setConfirmRemove(false)}>{t('longread.cancel')}</button>
          <button type="button" className="admin-btn admin-btn--danger" onClick={removeVersion}>{t('longreadTranslations.confirmRemove')}</button>
        </div> : <button type="button" className="admin-btn admin-btn--secondary" onClick={() => setConfirmRemove(true)}>{t('longreadTranslations.remove')}</button>}
        <label htmlFor={`${id}-section`}>{t('longreadTranslations.section')}</label>
        <select id={`${id}-section`} value={section} onChange={(event) => { setSection(event.target.value); setFieldKey(''); }}>
          {chapters.map((item) => <option key={item.anchor} value={item.anchor}>{item.title}</option>)}
          {cover ? <option value="/cover">{t('longreadFiles.documentCover')}</option> : null}
        </select>
        <label><input type="checkbox" checked={onlyMissing} onChange={(event) => setOnlyMissing(event.target.checked)} /> {t('longreadTranslations.onlyMissing')}</label>
        <p role="status">{t('longreadTranslations.missing', { count: missing.length })}</p>
        {field && <>
          <label htmlFor={`${id}-field`}>{t('longreadTranslations.field')}</label>
          <select id={`${id}-field`} value={field.key} onChange={(event) => setFieldKey(event.target.value)}>
            {visible.map((item) => <option key={item.key} value={item.key}>
              {t(`longreadTranslations.fields.${item.name}`)} · {item.source.replace(/\s+/g, ' ').slice(0, 65)}{translatedText(texts, item) ? '' : ` · ${t('longreadTranslations.untranslated')}`}
            </option>)}
          </select>
          <TranslationField key={`${target}:${field.key}`} field={field} saved={texts[field.key]?.text ?? ''}
            primary={primary} target={target} current={Boolean(translatedText(texts, field))} onApply={(text) => saveField(field, text)} />
        </>}
      </>}
    </div>
  </Dialog>;
}

function TranslationField({ field, saved, primary, target, current, onApply }: {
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
