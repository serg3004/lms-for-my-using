import type { KeyboardEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AssessmentMaterialField } from '../../features/assessment-materials/AssessmentMaterial.js';
import { FormField } from '../../shared/adminPage.js';
import { Button } from '../../shared/ui.js';
import type { EditorQuestion } from './editorModel.js';
import { ReorderList } from './ReorderList.js';

type Option = EditorQuestion['options'][number];
type Change = (patch: Partial<EditorQuestion>) => void;

type RowProps = { question: EditorQuestion; option: Option; optionIndex: number; reorder: ReactNode; survey: boolean; change: Change };

function OptionRow({ question, option, optionIndex, reorder, survey, change }: RowProps) {
  const { t } = useTranslation();
  /** One value of this option. */
  const patch = (next: Partial<Option>) => change({ options: question.options.map((item) => item.id === option.id ? { ...item, ...next } : item) });
  /** Enter adds the next option below this one and moves the cursor into it. */
  function addBelow(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const created = { id: crypto.randomUUID(), text: null, imageUrl: null, isCorrect: false };
    change({ options: [...question.options.slice(0, optionIndex + 1), created, ...question.options.slice(optionIndex + 1)] });
    window.requestAnimationFrame(() => document.getElementById(created.id)?.focus());
  }
  return (
    <div className="assessment-editor-option">
      <div className="assessment-editor-option__row">
        {reorder}
        {!survey && <input className="assessment-editor-option__mark" type={question.type === 'multiple_choice' ? 'checkbox' : 'radio'} name={`correct-${question.id}`}
          aria-label={t('admin.assessmentBuilder.correct')} checked={option.isCorrect} onChange={(event) => change({
            options: question.options.map((item) => item.id === option.id
              ? { ...item, isCorrect: event.target.checked }
              : question.type === 'multiple_choice' ? item : { ...item, isCorrect: false }),
          })} />}
        <input id={option.id} className="assessment-editor-option__text" maxLength={2000} value={option.text ?? ''}
          aria-label={t('admin.assessmentBuilder.optionText')} placeholder={t('admin.assessmentBuilder.editor.optionPlaceholder', { number: optionIndex + 1 })}
          onChange={(event) => patch({ text: event.target.value || null })} onKeyDown={addBelow} />
        <Button type="button" size="sm" variant="secondary" aria-label={t('admin.assessmentBuilder.editor.deleteOption')}
          onClick={() => change({ options: question.options.filter((item) => item.id !== option.id) })}>✕</Button>
      </div>
      <details className="assessment-editor-option__more">
        <summary>{t('admin.assessmentBuilder.editor.optionExtras')}</summary>
        <AssessmentMaterialField value={option.material} onChange={(material) => patch({ material })} />
        <details className="assessment-editor-link">
          <summary>{t('admin.assessmentBuilder.editor.byLink')}</summary>
          <FormField id={`${option.id}-image`} label={t('admin.assessmentBuilder.editor.optionImage')}>
            <input id={`${option.id}-image`} maxLength={2000} value={option.imageUrl ?? ''} onChange={(event) => patch({ imageUrl: event.target.value || null })} />
          </FormField>
        </details>
      </details>
      {option.imageUrl && <img className="admin-preview__option-image" src={option.imageUrl} alt={option.text ?? ''} />}
    </div>
  );
}

export function QuestionOptions({ question, survey, change }: { question: EditorQuestion; survey: boolean; change: Change }) {
  const { t } = useTranslation();
  return <>
    <ReorderList items={question.options} onChange={(options) => change({ options })}>
      {(option, optionIndex, reorder) => <OptionRow change={change} option={option} optionIndex={optionIndex} question={question} reorder={reorder} survey={survey} />}
    </ReorderList>
    <Button type="button" variant="secondary" size="sm" aria-label={t('admin.assessmentBuilder.addOption')} onClick={() => change({
      options: [...question.options, { id: crypto.randomUUID(), text: null, imageUrl: null, isCorrect: false }],
    })}>+ {t('admin.assessmentBuilder.editor.optionShort')}</Button>
  </>;
}
