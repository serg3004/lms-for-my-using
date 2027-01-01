import { AssessmentMaterial } from '../../features/assessment-materials/AssessmentMaterial.js';
import { getAssessmentOptionLabel, selectedIds, type QuestionWithOptions } from './model.js';
import { touchTarget } from './types.js';
import type { Taking } from './useTaking.js';

type Option = QuestionWithOptions['options'][number];

function OptionRow({ q, question, option, index }: { q: Taking; question: QuestionWithOptions; option: Option; index: number }) {
  const { t } = q;
  const multiple = question.type === 'multiple_choice';
  const value = q.selected[question.id];
  const checked = multiple ? selectedIds(value).includes(option.id) : value === option.id;
  const label = option.imageUrl
    ? <><img src={option.imageUrl} alt={option.text ? '' : t('longreadExercises.option', { number: index + 1 })}
      style={{ maxWidth: '100%', maxHeight: 240 }} />{option.text}</>
    : getAssessmentOptionLabel(option);
  return <li className={`learner-quiz__option ${checked ? 'learner-quiz__option--selected' : ''}`}>
    <label className="learner-quiz__option-label" style={touchTarget}>
      {multiple
        ? <input type="checkbox" checked={checked} onChange={(e) => q.selectMultiple(question.id, option.id, e.target.checked)} />
        : <input type="radio" name={question.id} checked={checked} onChange={() => q.changeAnswer(question.id, option.id)} />}
      <span>{option.material && !option.imageUrl && !option.text ? t('longreadExercises.option', { number: index + 1 }) : label}</span>
    </label>
    <AssessmentMaterial value={option.material} />
  </li>;
}

export function QuestionOptions({ q, question }: { q: Taking; question: QuestionWithOptions }) {
  return <ul className="learner-quiz__options">
    {question.options.map((option, index) => <OptionRow key={option.id} q={q} question={question} option={option} index={index} />)}
  </ul>;
}
