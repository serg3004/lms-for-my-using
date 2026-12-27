import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { FieldLanguage, FieldType, UserFieldInput } from '../../shared/api/userFields.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { EMPTY_LABELS, fillLabels, suggestKey } from './editorModel.js';
import { FIELD_TYPES } from './model.js';

/** The values of a list typed in one line, divided by commas. */
function optionsFromText(text: string): NonNullable<UserFieldInput['options']> {
  const taken = new Set<string>();
  return text.split(',').map((item) => item.trim()).filter(Boolean).map((item) => {
    const key = suggestKey(item, taken, 'option');
    taken.add(key);
    return { key, labels: fillLabels({ ...EMPTY_LABELS, ru: item }) };
  });
}

/** «Новое поле»: the name, the type and, for a list, its values. Everything else is set up later in the field itself. */
export function NewFieldWindow({ language, takenKeys, saving, error, onSave, onClose }: {
  language: FieldLanguage;
  takenKeys: ReadonlySet<string>;
  saving: boolean;
  error: string | null;
  onSave: (input: UserFieldInput) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [type, setType] = useState<FieldType>('text');
  const [values, setValues] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const title = name.trim();
    const options = type === 'list' ? optionsFromText(values) : undefined;
    if (!title) { setProblem(t('org.fields.nameRequired')); return; }
    if (options && options.length === 0) { setProblem(t('org.fields.valuesRequired')); return; }
    setProblem(null);
    onSave({
      key: suggestKey(title, takenKeys), type, labels: fillLabels({ ...EMPTY_LABELS, [language]: title }),
      required: false, unique: false, searchable: false, inFilters: false,
      ...(options ? { options } : {}), visibleTo: ['manager', 'self'], editableBy: [],
    });
  }

  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
        <Button disabled={saving} form="user-field-new" type="submit">{t('org.fields.create')}</Button>
      </>}
      onClose={onClose}
      open
      title={t('org.fields.add')}
    >
      <form className="og-body og-flow" id="user-field-new" noValidate onSubmit={submit} style={{ padding: 0 }}>
        <label className="og-field og-lbl">{t('org.card.name')}<input maxLength={80} onChange={(event) => setName(event.target.value)} placeholder={t('org.fields.namePlaceholder')} value={name} /></label>
        <label className="og-field og-lbl">{t('org.fields.type')}
          <select onChange={(event) => setType(event.target.value as FieldType)} value={type}>
            {FIELD_TYPES.map((item) => <option key={item} value={item}>{t(`userFields.types.${item}`)}</option>)}
          </select>
        </label>
        {type === 'list' ? <label className="og-field og-lbl">{t('org.fields.values')}<input onChange={(event) => setValues(event.target.value)} value={values} /></label> : null}
        {problem || error ? <p className="rp-note rp-note--error" role="alert">{problem ?? error}</p> : null}
      </form>
    </WindowFrame>
  );
}
