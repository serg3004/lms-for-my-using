import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  longreadCoverFields, longreadLanguageSchema, longreadLanguages, longreadTranslationFields, translatedText,
  type LongreadLanguage, type LongreadTranslations,
} from '@lms/shared/longread-translations';

import { Dialog } from '../../shared/ui.js';
import type { Field } from './TranslationField.js';
import { FieldEditor, LanguageSelects, RemoveVersion, SectionPicker } from './TranslationParts.js';

type Chapter = Parameters<typeof longreadTranslationFields>[0];

type VersionsProps = { value: LongreadTranslations | undefined; onChange: (value: LongreadTranslations) => void };

/** The original language, the saved versions and what changes in them. */
function useVersions({ value, onChange }: VersionsProps) {
  const { i18n } = useTranslation();
  const primary = value?.primary ?? longreadLanguageSchema.safeParse(i18n.language.split('-')[0]).data ?? 'ru';
  const versions = value?.versions ?? {};
  const [target, setTarget] = useState<LongreadLanguage>(() => longreadLanguages.find((language) => versions[language]) ?? longreadLanguages.find((language) => language !== primary)!);
  const texts = versions[target];

  function changePrimary(language: LongreadLanguage) {
    // A saved additional version stays intact until the author removes it explicitly.
    onChange({ primary: language, versions });
    if (target === language) setTarget(longreadLanguages.find((candidate) => candidate !== language)!);
  }
  function removeVersion() {
    const next = { ...versions };
    delete next[target];
    onChange({ primary, versions: next });
  }
  function saveField(field: Field, text: string) {
    const next = { ...texts };
    if (text.trim()) next[field.key] = { source: field.source, text };
    else delete next[field.key];
    onChange({ primary, versions: { ...versions, [target]: next } });
  }
  const addVersion = () => onChange({ primary, versions: { ...versions, [target]: {} } });
  return { primary, versions, target, setTarget, texts, changePrimary, removeVersion, saveField, addVersion };
}

export function TranslationsDialog({ chapters, cover, value, onChange, onClose }: {
  chapters: Chapter[];
  cover: unknown;
  value?: LongreadTranslations;
  onChange: (value: LongreadTranslations) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const { primary, versions, target, setTarget, texts, changePrimary, removeVersion, saveField, addVersion } = useVersions({ value, onChange });
  const [section, setSection] = useState(chapters[0]?.anchor ?? '');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [fieldKey, setFieldKey] = useState('');
  const chapter = chapters.find((item) => item.anchor === section);
  const fields = section === '/cover' ? longreadCoverFields(cover) : chapter ? longreadTranslationFields(chapter) : [];
  const missing = fields.filter((field) => !texts || !translatedText(texts, field));
  const visible = onlyMissing ? missing : fields;
  const field = visible.find((item) => item.key === fieldKey) ?? visible[0];

  const pickTarget = (language: LongreadLanguage) => { setTarget(language); setFieldKey(''); setConfirmRemove(false); };

  return <Dialog open onClose={onClose} labelledBy={id} className="admin-dialog">
    <div className="admin-dialog__header">
      <h2 id={id}>{t('longreadTranslations.title')}</h2>
      <button className="admin-dialog__close" type="button" aria-label={t('common.close')} onClick={onClose}>✕</button>
    </div>
    <div className="admin-form">
      <LanguageSelects id={id} onPrimary={changePrimary} onTarget={pickTarget} primary={primary} target={target} versions={versions} />
      {texts ? null : <button type="button" className="admin-btn admin-btn--secondary"
        onClick={addVersion}>{t('longreadTranslations.add')}</button>}
      {texts && <>
        <RemoveVersion confirm={confirmRemove} onRemove={() => { removeVersion(); setConfirmRemove(false); }} setConfirm={setConfirmRemove} />
        <SectionPicker chapters={chapters} cover={cover} id={id} missing={missing.length} onlyMissing={onlyMissing}
          onSection={(next) => { setSection(next); setFieldKey(''); }} section={section} setOnlyMissing={setOnlyMissing} />
        {field && <FieldEditor field={field} id={id} onApply={saveField} onField={setFieldKey} primary={primary} target={target} texts={texts} visible={visible} />}
      </>}
    </div>
  </Dialog>;
}
