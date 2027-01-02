import { useTranslation } from 'react-i18next';
import { displayQuestionTitle, moveEditorItem, type EditorQuestion } from './editorModel.js';
import { ASSESSMENT_DRAG_TYPE } from './ReorderList.js';

export const isEmptyQuestionText = (question: EditorQuestion) => !question.text?.trim() && !question.imageUrl && !question.material;

/** The name of a question in the contents and in its card. */
export function useOutlineTitle(questions: EditorQuestion[]) {
  const { t } = useTranslation();
  return (question: EditorQuestion) => displayQuestionTitle(question, t('admin.assessmentBuilder.editor.questionNumber', { number: questions.indexOf(question) + 1 }));
}

type RowProps = {
  question: EditorQuestion; index: number; questions: EditorQuestion[]; current: boolean; survey: boolean;
  onChange: (questions: EditorQuestion[]) => void; onOpen: (id: string) => void;
};

function OutlineRow({ question, index, questions, current, survey, onChange, onOpen }: RowProps) {
  const { t } = useTranslation();
  const outlineTitle = useOutlineTitle(questions);
  return <li className="assessment-editor-outline__row"
    draggable
    onDragStart={(event) => {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData(ASSESSMENT_DRAG_TYPE, question.id);
    }}
    onDragOver={(event) => {
      if (event.dataTransfer.types.includes(ASSESSMENT_DRAG_TYPE)) event.preventDefault();
    }}
    onDrop={(event) => {
      const id = event.dataTransfer.getData(ASSESSMENT_DRAG_TYPE);
      if (!questions.some((candidate) => candidate.id === id)) return;
      event.preventDefault();
      onChange(moveEditorItem(questions, id, index));
    }}>
    <button type="button" className="assessment-editor-outline__item" aria-current={current ? 'true' : undefined}
      onClick={() => onOpen(question.id)}>
      <span className="assessment-editor-outline__num" aria-hidden="true">{index + 1}</span>
      <span><strong>{outlineTitle(question)}</strong>
        <small>{t(survey && question.type === 'short_answer' ? 'admin.assessmentBuilder.survey.text' : `longreadExercises.types.${question.type}`)}</small></span>
      {isEmptyQuestionText(question) && <span className="assessment-editor-outline__dot" role="img" aria-label={t('admin.assessmentBuilder.editor.emptyTextShort')} />}
    </button>
    <span className="assessment-editor-outline__move">
      <button type="button" aria-label={t('admin.assessmentBuilder.editor.outlineUp', { number: index + 1 })} disabled={index === 0}
        onClick={() => onChange(moveEditorItem(questions, question.id, index - 1))}>↑</button>
      <button type="button" aria-label={t('admin.assessmentBuilder.editor.outlineDown', { number: index + 1 })} disabled={index === questions.length - 1}
        onClick={() => onChange(moveEditorItem(questions, question.id, index + 1))}>↓</button>
    </span>
        </li>;
}

type Props = {
  questions: EditorQuestion[]; expanded: string | null; survey: boolean;
  onChange: (questions: EditorQuestion[]) => void; openQuestion: (id: string) => void; onOpenScreens?: () => void;
};

/** PR 619: the contents of the test: title screen, questions in order, final screen. */
export function QuestionOutline({ questions, expanded, survey, onChange, openQuestion, onOpenScreens }: Props) {
  const { t } = useTranslation();
  const outlineTitle = useOutlineTitle(questions);
  return <nav className="assessment-editor-outline" aria-label={t('admin.assessmentBuilder.editor.outline')}>
      <h2>{t('admin.assessmentBuilder.editor.outline')}</h2>
      <div className="assessment-editor-outline__select">
        <select aria-label={t('admin.assessmentBuilder.editor.outline')} value="" onChange={(event) => {
          if (event.target.value === 'start' || event.target.value === 'end') onOpenScreens?.();
          else if (event.target.value) openQuestion(event.target.value);
        }}>
          <option value="">{t('admin.assessmentBuilder.editor.outlineJump')}</option>
          <option value="start">{t('admin.assessmentBuilder.editor.titleScreen')}</option>
          {questions.map((question, index) => <option key={question.id} value={question.id}>{index + 1}. {outlineTitle(question)}</option>)}
          <option value="end">{t('admin.assessmentBuilder.editor.finalScreen')}</option>
        </select>
      </div>
      <ol className="assessment-editor-outline__list">
        <li><button type="button" className="assessment-editor-outline__item" onClick={onOpenScreens}>
          <span className="assessment-editor-outline__num" aria-hidden="true">▶</span>
          <span><strong>{t('admin.assessmentBuilder.editor.titleScreen')}</strong></span>
        </button></li>
        {questions.map((question, index) => <OutlineRow key={question.id} current={expanded === question.id} index={index} onChange={onChange} onOpen={openQuestion} question={question} questions={questions} survey={survey} />)}
        <li><button type="button" className="assessment-editor-outline__item" onClick={onOpenScreens}>
          <span className="assessment-editor-outline__num" aria-hidden="true">■</span>
          <span><strong>{t('admin.assessmentBuilder.editor.finalScreen')}</strong></span>
        </button></li>
      </ol>
    </nav>;
}
