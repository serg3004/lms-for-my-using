import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from './ui.js';
import { WindowFrame } from './windowFrame.js';

type Props = {
  title: string;
  label: string;
  required: string;
  saveLabel: string;
  initial?: string;
  placeholder?: string;
  hint?: ReactNode;
  maxLength?: number;
  onClose: () => void;
  onSave: (name: string) => void;
};

/** A small window that asks for one name (a dashboard, a saved report, a saved view). */
export function NameWindow({ title, label, required, saveLabel, initial = '', placeholder, hint, maxLength = 120, onClose, onSave }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState(initial);
  const [missing, setMissing] = useState(false);
  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (name.trim()) onSave(name.trim());
    else setMissing(true);
  };
  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
        <Button onClick={() => submit()} type="button">{saveLabel}</Button>
      </>}
      onClose={onClose}
      open
      title={title}
    >
      <form onSubmit={submit}>
        <label className="an-field">
          <span>{label}</span>
          <input maxLength={maxLength} onChange={(event) => { setName(event.target.value); setMissing(false); }} placeholder={placeholder} value={name} />
        </label>
        {missing && <p className="an-error" role="alert">{required}</p>}
      </form>
      {hint ? <p className="an-hint">{hint}</p> : null}
    </WindowFrame>
  );
}
