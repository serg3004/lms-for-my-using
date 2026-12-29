import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Image } from '../longread-visual/editorParts.js';

type Content = Record<string, unknown>;
const without = (content: Content, key: string) => Object.fromEntries(Object.entries(content).filter(([name]) => name !== key));

/** One choice stored in a content field; the empty choice removes the field. */
function Choice({ label, field, options, content, names, onChange }: { label: string; field: string; options: readonly string[]; content: Content; names: string; onChange: (content: Content) => void }) {
  const { t } = useTranslation(), id = useId();
  return <><label htmlFor={id}>{label}</label>
    <select id={id} value={String(content[field] ?? '')} onChange={(event) => onChange(event.target.value ? { ...content, [field]: event.target.value } : without(content, field))}>
      <option value="">{t(`${names}.plain`)}</option>
      {options.map((option) => <option key={option} value={option}>{t(`${names}.${option}`)}</option>)}
    </select></>;
}

/** The looks of a list, a divider and a quote. */
export function VariantFields({ lessonId, type, content, onChange }: { lessonId: string; type: string; content: Content; onChange: (content: Content) => void }) {
  const { t } = useTranslation();
  if (type === 'divider') return <Choice label={t('longreadVariants.divider')} field="style" options={['dots', 'wave', 'slant']} content={content} names="longreadVariants.dividers" onChange={onChange} />;
  if (type === 'quote') {
    const photo = content.photo as { fileId: string } | null | undefined;
    return <fieldset style={{ minWidth: 0, border: 0, padding: 0 }}><legend>{t('longreadVariants.photo')}</legend>
      <Image lessonId={lessonId} fileId={photo?.fileId ?? null} onPick={(fileId) => onChange({ ...content, photo: { fileId } })} onRemove={() => onChange(without(content, 'photo'))} />
    </fieldset>;
  }
  return <>
    <label><input type="checkbox" checked={Boolean(content.ordered)} onChange={(event) => onChange({ ...content, ordered: event.target.checked })} /> {t('longread.ordered')}</label>
    {!content.ordered && <Choice label={t('longreadVariants.marker')} field="marker" options={['check', 'arrow', 'star']} content={content} names="longreadVariants.markers" onChange={onChange} />}
  </>;
}
