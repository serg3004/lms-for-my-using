import { useTranslation } from 'react-i18next';
import {
  longreadLanguageSchema, longreadLanguages, translatedText,
  type LongreadLanguage, type LongreadTranslations,
} from '@lms/shared/longread-translations';

import { TranslationField, type Field } from './TranslationField.js';

type Texts = NonNullable<LongreadTranslations['versions'][LongreadLanguage]>;
type Chapter = { anchor: string; title: string };

type LanguageProps = {
  id: string; primary: LongreadLanguage; target: LongreadLanguage; versions: LongreadTranslations['versions'];
  onPrimary: (language: LongreadLanguage) => void; onTarget: (language: LongreadLanguage) => void;
};

/** The language of the original and the language being translated into. */
export function LanguageSelects({ id, primary, target, versions, onPrimary, onTarget }: LanguageProps) {
  const { t } = useTranslation();
  return (
    <>
      <label htmlFor={`${id}-primary`}>{t('longreadTranslations.primary')}</label>
      <select id={`${id}-primary`} value={primary} onChange={(event) => onPrimary(longreadLanguageSchema.parse(event.target.value))}>
        {longreadLanguages.map((language) => <option key={language} value={language} disabled={!!versions[language]}>{t(`longreadTranslations.languages.${language}`)}</option>)}
      </select>
      <label htmlFor={`${id}-target`}>{t('longreadTranslations.target')}</label>
      <select id={`${id}-target`} value={target} onChange={(event) => onTarget(longreadLanguageSchema.parse(event.target.value))}>
        {longreadLanguages.filter((language) => language !== primary).map((language) => <option key={language} value={language}>{t(`longreadTranslations.languages.${language}`)}</option>)}
      </select>
    </>
  );
}

export function RemoveVersion({ confirm, setConfirm, onRemove }: { confirm: boolean; setConfirm: (confirm: boolean) => void; onRemove: () => void }) {
  const { t } = useTranslation();
  return (
    confirm ? <div className="admin-form__actions">
      <button type="button" className="admin-btn admin-btn--secondary" onClick={() => setConfirm(false)}>{t('longread.cancel')}</button>
      <button type="button" className="admin-btn admin-btn--danger" onClick={onRemove}>{t('longreadTranslations.confirmRemove')}</button>
    </div> : <button type="button" className="admin-btn admin-btn--secondary" onClick={() => setConfirm(true)}>{t('longreadTranslations.remove')}</button>
  );
}

type SectionProps = {
  id: string; section: string; chapters: Chapter[]; cover: unknown; onlyMissing: boolean; missing: number;
  onSection: (section: string) => void; setOnlyMissing: (only: boolean) => void;
};

/** Which part of the material is translated. */
export function SectionPicker({ id, section, chapters, cover, onlyMissing, missing, onSection, setOnlyMissing }: SectionProps) {
  const { t } = useTranslation();
  return (
    <>
      <label htmlFor={`${id}-section`}>{t('longreadTranslations.section')}</label>
      <select id={`${id}-section`} value={section} onChange={(event) => onSection(event.target.value)}>
        {chapters.map((item) => <option key={item.anchor} value={item.anchor}>{item.title}</option>)}
        {cover ? <option value="/cover">{t('longreadFiles.documentCover')}</option> : null}
      </select>
      <label><input type="checkbox" checked={onlyMissing} onChange={(event) => setOnlyMissing(event.target.checked)} /> {t('longreadTranslations.onlyMissing')}</label>
      <p role="status">{t('longreadTranslations.missing', { count: missing })}</p>
    </>
  );
}

type FieldProps = {
  id: string; field: Field; visible: Field[]; texts: Texts; primary: LongreadLanguage; target: LongreadLanguage;
  onField: (key: string) => void; onApply: (field: Field, text: string) => void;
};

export function FieldEditor({ id, field, visible, texts, primary, target, onField, onApply }: FieldProps) {
  const { t } = useTranslation();
  return (
    <>
      <label htmlFor={`${id}-field`}>{t('longreadTranslations.field')}</label>
      <select id={`${id}-field`} value={field.key} onChange={(event) => onField(event.target.value)}>
        {visible.map((item) => <option key={item.key} value={item.key}>
          {t(`longreadTranslations.fields.${item.name}`)} · {item.source.replace(/\s+/g, ' ').slice(0, 65)}{translatedText(texts, item) ? '' : ` · ${t('longreadTranslations.untranslated')}`}
        </option>)}
      </select>
      <TranslationField key={`${target}:${field.key}`} field={field} saved={texts[field.key]?.text ?? ''}
        primary={primary} target={target} current={Boolean(translatedText(texts, field))} onApply={(text) => onApply(field, text)} />
    </>
  );
}
