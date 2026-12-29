import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PublicQuestionDefinition, QuestionDefinition, QuestionResponse } from '@lms/shared/assessment-question-types';

type Numeric = Extract<QuestionDefinition, { type: 'numeric' }>;

/** A typed number with a point or a comma; NaN while it is not a number yet. */
export const parseNumber = (text: string) => {
  const clean = text.replace(/\s/g, '').replace(',', '.');
  return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(clean) ? Number(clean) : Number.NaN;
};

/** Keeps what is typed («-», «2,») while the number behind it is what the question gets. */
function NumberText({ value, onChange, label, invalid }: { value: number; onChange: (value: number) => void; label: string; invalid?: string }) {
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed !== null && Object.is(parseNumber(typed), value) ? typed : Number.isFinite(value) ? String(value) : typed ?? '';
  return <label style={{ display: 'block' }}>{label}
    <input type="text" inputMode="decimal" autoComplete="off" style={{ minHeight: 44, width: '100%', maxWidth: 240, display: 'block' }} value={shown}
      aria-invalid={Boolean(invalid) && shown !== '' && !Number.isFinite(value) || undefined}
      onChange={(event) => { setTyped(event.target.value); onChange(parseNumber(event.target.value)); }} />
    {invalid && shown !== '' && !Number.isFinite(value) && <small role="alert">{invalid}</small>}
  </label>;
}

export function NumericAuthor({ definition: d, onChange }: { definition: Numeric; onChange: (definition: QuestionDefinition) => void }) {
  const { t } = useTranslation();
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end' }}>
    {/* Until the author types a number the question keeps zero: a question is never saved without an answer. */}
    <NumberText label={t('longreadExercises.numericAnswer')} invalid={t('longreadExercises.numericInvalid')} value={d.answer}
      onChange={(value) => onChange({ ...d, answer: Number.isFinite(value) ? value : 0 })} />
    <NumberText label={t('longreadExercises.numericTolerance')} invalid={t('longreadExercises.numericInvalid')} value={d.tolerance}
      onChange={(value) => onChange({ ...d, tolerance: Number.isFinite(value) ? Math.abs(value) : 0 })} />
    <label style={{ display: 'block' }}>{t('longreadExercises.numericUnit')}
      <input maxLength={20} style={{ minHeight: 44, width: 140, display: 'block' }} value={d.unit ?? ''} onChange={(event) => {
        const next: Numeric = { ...d, unit: event.target.value };
        if (!event.target.value) delete next.unit;
        onChange(next);
      }} />
    </label>
  </div>;
}

export function NumericResponse({ definition, response, onChange }: {
  definition: Extract<PublicQuestionDefinition, { type: 'numeric' }>; response?: QuestionResponse; onChange: (response: QuestionResponse) => void;
}) {
  const { t } = useTranslation();
  const value = response?.type === 'numeric' ? response.value ?? Number.NaN : Number.NaN;
  return <NumberText label={definition.unit ? t('longreadExercises.numericYourWithUnit', { unit: definition.unit }) : t('longreadExercises.numericYour')}
    invalid={t('longreadExercises.numericInvalid')} value={value} onChange={(next) => onChange({ type: 'numeric', value: next })} />;
}
