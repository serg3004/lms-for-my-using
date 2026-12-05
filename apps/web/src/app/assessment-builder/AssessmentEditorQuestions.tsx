import { AssessmentMaterialField } from '../../features/assessment-materials/AssessmentMaterial.js';
import { questionTypeSchema, scoringModeSchema, surveyQuestionTypes, type QuestionType } from '@lms/shared/assessment-question-types';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FormField } from '../../shared/adminPage.js';
import { Button } from '../../shared/ui.js';
import { AssessmentDefinitionFields } from './AssessmentTypeEditors.js';
import { emptyQuestionDefinition, surveyQuestionDefinition } from '../../features/longread-exercises/question-author-model.js';
import { RichTextField } from '../../shared/RichTextField.js';
import { copyEditorQuestion, displayQuestionTitle, moveEditorItem, newEditorQuestion, retitleQuestion, type EditorQuestion } from './editorModel.js';

const dragType = 'application/x-lms-assessment-item';
const optionLabels = { single_choice: 'singleChoice', multiple_choice: 'multipleChoice', true_false: 'trueFalse' } as const;
const scoringLabels = {
  all_or_nothing: 'allOrNothing',
  proportional: 'partialScoring',
  proportional_with_penalty: 'penaltyScoring',
  per_option: 'perOptionScoring',
} as const;

function ReorderList<T extends { id: string }>({ items, onChange, children }: {
  items: T[];
  onChange: (items: T[]) => void;
  children: (item: T, index: number, reorder: ReactNode) => ReactNode;
}) {
  const { t } = useTranslation();
  return <ol className="assessment-editor-list">
    {items.map((item, index) => <li key={item.id}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes(dragType)) event.preventDefault();
      }}
      onDrop={(event) => {
        const id = event.dataTransfer.getData(dragType);
        if (!items.some((candidate) => candidate.id === id)) return;
        event.preventDefault();
        event.stopPropagation();
        onChange(moveEditorItem(items, id, index));
      }}>
      {children(item, index, <>
        <span draggable aria-hidden="true" className="assessment-editor-grip"
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData(dragType, item.id);
          }}>⠿</span>
        <Button type="button" size="sm" variant="secondary" aria-label={t('admin.assessmentBuilder.editor.moveUp', { number: index + 1 })}
          disabled={index === 0} onClick={() => onChange(moveEditorItem(items, item.id, index - 1))}>↑</Button>
        <Button type="button" size="sm" variant="secondary" aria-label={t('admin.assessmentBuilder.editor.moveDown', { number: index + 1 })}
          disabled={index === items.length - 1} onClick={() => onChange(moveEditorItem(items, item.id, index + 1))}>↓</Button>
      </>)}
    </li>)}
  </ol>;
}

function manualReview(question: EditorQuestion) {
  return question.type === 'short_answer' && Boolean((question.definition as { manualReview?: boolean } | null | undefined)?.manualReview);
}

export function AssessmentEditorQuestions({ questions, onChange, onPreview, single, survey = false, onEditBank, onDetachBank, onOpenBank, onOpenScreens, openRequest }: {
  questions: EditorQuestion[];
  onChange: (questions: EditorQuestion[]) => void;
  onPreview: (index: number) => void;
  single?: boolean;
  /** PR 540: an opinion survey: choice and text questions only, with no points, scoring, correct answers or feedback. */
  survey?: boolean;
  onEditBank?: (id: string) => void;
  onDetachBank?: (id: string) => void;
  /** PR 584: shows "+ From the question bank" last in the add list. */
  onOpenBank?: () => void;
  /** PR 619: the title and final screens of the test are edited on the "Screens" tab; the outline links there. */
  onOpenScreens?: () => void;
  /** PR 623: a link from the preview opens this question's card. */
  openRequest?: { id: string; run: number } | null;
}) {
  const { t } = useTranslation();
  const [selected, setExpanded] = useState<string | null>(null);
  // PR 627: as in the mockup the opened question is always one of the list (the first by default); the others wait in the contents.
  const expanded = selected !== null && questions.some((item) => item.id === selected) ? selected : questions[0]?.id ?? null;
  const addRef = useRef<HTMLDetailsElement>(null);
  const closeAdd = () => { if (addRef.current) addRef.current.open = false; };
  function changeQuestion(id: string, patch: Partial<EditorQuestion>) {
    // PR 620: the title follows the question text unless the author set one earlier.
    onChange(questions.map((question) => question.id === id
      ? { ...question, ...patch, ...('text' in patch ? { title: retitleQuestion(question, patch.text ?? null) } : {}) } : question));
  }
  const types = survey ? surveyQuestionTypes : questionTypeSchema.options;
  const makeDefinition = survey ? surveyQuestionDefinition : emptyQuestionDefinition;
  function addQuestion(type: QuestionType) {
    const definition = makeDefinition(type);
    // A choice question starts with two empty options, ready to type into.
    const options = definition ? [] : [0, 1].map(() => ({ id: crypto.randomUUID(), text: null, imageUrl: null, isCorrect: false }));
    const question = { ...newEditorQuestion(), type, definition, options };
    onChange([...questions, question]);
    openQuestion(question.id);
  }
  // The five-step agreement scale, ready to use: one answer, options from "strongly disagree" to "strongly agree".
  function addLikert() {
    const question = { ...newEditorQuestion(), type: 'single_choice' as const,
      options: [1, 2, 3, 4, 5].map((step) => ({ id: crypto.randomUUID(), text: t(`admin.assessmentBuilder.survey.likert${step}`), imageUrl: null, isCorrect: false })) };
    onChange([...questions, question]);
    setExpanded(question.id);
  }
  const anchor = (id: string) => `assessment-question-${id}`;
  function openQuestion(id: string) {
    setExpanded(id);
    window.requestAnimationFrame(() => document.getElementById(anchor(id))?.scrollIntoView({ block: 'start' }));
  }
  useEffect(() => { if (openRequest) openQuestion(openRequest.id); }, [openRequest]); // eslint-disable-line react-hooks/exhaustive-deps
  const outlineTitle = (question: EditorQuestion) => displayQuestionTitle(question, t('admin.assessmentBuilder.editor.questionNumber', { number: questions.indexOf(question) + 1 }));
  const emptyText = (question: EditorQuestion) => !question.text?.trim() && !question.imageUrl && !question.material;
  // PR 619: the contents of the test: title screen, questions in order, final screen.
  const outline = single ? null : <nav className="assessment-editor-outline" aria-label={t('admin.assessmentBuilder.editor.outline')}>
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
        {questions.map((question, index) => <li key={question.id} className="assessment-editor-outline__row"
          draggable
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData(dragType, question.id);
          }}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes(dragType)) event.preventDefault();
          }}
          onDrop={(event) => {
            const id = event.dataTransfer.getData(dragType);
            if (!questions.some((candidate) => candidate.id === id)) return;
            event.preventDefault();
            onChange(moveEditorItem(questions, id, index));
          }}>
          <button type="button" className="assessment-editor-outline__item" aria-current={expanded === question.id ? 'true' : undefined}
            onClick={() => openQuestion(question.id)}>
            <span className="assessment-editor-outline__num" aria-hidden="true">{index + 1}</span>
            <span><strong>{outlineTitle(question)}</strong>
              <small>{t(survey && question.type === 'short_answer' ? 'admin.assessmentBuilder.survey.text' : `longreadExercises.types.${question.type}`)}</small></span>
            {emptyText(question) && <span className="assessment-editor-outline__dot" role="img" aria-label={t('admin.assessmentBuilder.editor.emptyTextShort')} />}
          </button>
          <span className="assessment-editor-outline__move">
            <button type="button" aria-label={t('admin.assessmentBuilder.editor.outlineUp', { number: index + 1 })} disabled={index === 0}
              onClick={() => onChange(moveEditorItem(questions, question.id, index - 1))}>↑</button>
            <button type="button" aria-label={t('admin.assessmentBuilder.editor.outlineDown', { number: index + 1 })} disabled={index === questions.length - 1}
              onClick={() => onChange(moveEditorItem(questions, question.id, index + 1))}>↓</button>
          </span>
        </li>)}
        <li><button type="button" className="assessment-editor-outline__item" onClick={onOpenScreens}>
          <span className="assessment-editor-outline__num" aria-hidden="true">■</span>
          <span><strong>{t('admin.assessmentBuilder.editor.finalScreen')}</strong></span>
        </button></li>
      </ol>
    </nav>;
  const editor = <div className="edit-layout" data-testid="assessment-editor-questions">
    <ReorderList items={questions} onChange={onChange}>
      {(question, index, reorder) => <div className="admin-form" id={anchor(question.id)} data-open={single || expanded === question.id ? 'true' : undefined}>
        <div className="assessment-editor-row">
          <div className="admin-header-actions assessment-editor-row__title">
            {reorder}
            <div>
              <h2 className="assessment-editor-row__heading">{question.bankEntryId && <span>↗ {t('questionBank.linked')} </span>}{t('admin.assessmentBuilder.editor.questionNumber', { number: index + 1 })}</h2>
              <small className="assessment-editor-row__meta">{outlineTitle(question)}{!survey && <> · {t('admin.assessmentBuilder.points')} {question.points}</>}
                {!survey && manualReview(question) && <> · {t('admin.assessmentBuilder.editor.marker.manual')}</>}
                {(question.material || question.imageUrl) && <> · {t('admin.assessmentBuilder.editor.marker.material')}</>}</small>
            </div>
          </div>
          <div className="admin-header-actions assessment-editor-row__actions">
            {!question.bankEntryId && <select className="assessment-editor-row__type" id={`${question.id}-type`} aria-label={t('admin.assessmentBuilder.questionType')} value={question.type} onChange={(event) => {
              const type = questionTypeSchema.parse(event.target.value);
              const definition = makeDefinition(type);
              // PR 539: "one answer" and "several answers" switch without rebuilding the question; one answer keeps the first correct option.
              const options = definition ? [] : type === 'single_choice' ? question.options.map((option, index) => ({ ...option, isCorrect: option.isCorrect && index === question.options.findIndex((item) => item.isCorrect) })) : question.options;
              changeQuestion(question.id, { type, definition, options });
            }}>
              {types.map((type) =>
                <option key={type} value={type}>{t(survey && type === 'short_answer' ? 'admin.assessmentBuilder.survey.text' : `longreadExercises.types.${type}`)}</option>)}
            </select>}
            {question.bankEntryId && <Button type="button" variant="secondary" size="sm"
              aria-expanded={expanded === question.id} onClick={() => onEditBank?.(question.bankEntryId!)}>
              {t('admin.assessmentBuilder.edit')}
            </Button>}
            {question.bankEntryId && <Button type="button" variant="secondary" size="sm"
              disabled={!onDetachBank} onClick={() => onDetachBank?.(question.id)}>{t('questionBank.detach')}</Button>}
            {!single && <><Button type="button" variant="secondary" size="sm" aria-label={t('admin.assessmentBuilder.editor.copyQuestion')}
              onClick={() => onChange([...questions.slice(0, index + 1), copyEditorQuestion(question), ...questions.slice(index + 1)])}>
              {t('admin.assessmentBuilder.editor.duplicate')}
            </Button>
            <Button type="button" variant="danger" size="sm" aria-label={t('admin.assessmentBuilder.editor.deleteQuestion')}
              onClick={() => onChange(questions.filter((item) => item.id !== question.id))}>
              {t('admin.assessmentBuilder.delete')}
            </Button>
            <details className="assessment-editor-row__menu">
              <summary aria-label={t('admin.assessmentBuilder.editor.moreActions')}>⋮</summary>
              <div role="menu"><Button type="button" variant="secondary" size="sm" onClick={() => onPreview(index)}>{t('admin.assessmentBuilder.editor.fromQuestion')}</Button></div>
            </details></>}
          </div>
        </div>
        {(single || expanded === question.id) && !question.bankEntryId && <>
        <RichTextField id={`${question.id}-text`} label={t('longreadExercises.text')} value={question.text ?? ''}
          maxLength={4000} onChange={(text) => changeQuestion(question.id, { text: text || null })} />
        {emptyText(question) && <p className="assessment-editor-hint" role="note">{t('admin.assessmentBuilder.editor.emptyText', { number: index + 1 })}</p>}
        {/* PR 620: the options come right under the text; the image, points and feedback follow. */}
        <div className="assessment-editor-typed">
          <div className="assessment-editor-typed__editor">
          {question.definition ? (survey ? null : <AssessmentDefinitionFields definition={question.definition}
          onChange={(definition) => changeQuestion(question.id, { definition })} />) : <>
          <ReorderList items={question.options} onChange={(options) => changeQuestion(question.id, { options })}>
            {(option, optionIndex, reorderOption) => <div className="assessment-editor-option">
              <div className="assessment-editor-option__row">
                {reorderOption}
                {!survey && <input className="assessment-editor-option__mark" type={question.type === 'multiple_choice' ? 'checkbox' : 'radio'} name={`correct-${question.id}`}
                  aria-label={t('admin.assessmentBuilder.correct')} checked={option.isCorrect} onChange={(event) => changeQuestion(question.id, {
                    options: question.options.map((item) => item.id === option.id
                      ? { ...item, isCorrect: event.target.checked }
                      : question.type === 'multiple_choice' ? item : { ...item, isCorrect: false }),
                  })} />}
                <input id={option.id} className="assessment-editor-option__text" maxLength={2000} value={option.text ?? ''}
                  aria-label={t('admin.assessmentBuilder.optionText')} placeholder={t('admin.assessmentBuilder.editor.optionPlaceholder', { number: optionIndex + 1 })}
                  onChange={(event) => changeQuestion(question.id, { options: question.options.map((item) =>
                    item.id === option.id ? { ...item, text: event.target.value || null } : item) })}
                  onKeyDown={(event) => {
                    // Enter adds the next option below this one and moves the cursor into it.
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    const created = { id: crypto.randomUUID(), text: null, imageUrl: null, isCorrect: false };
                    changeQuestion(question.id, { options: [...question.options.slice(0, optionIndex + 1), created, ...question.options.slice(optionIndex + 1)] });
                    window.requestAnimationFrame(() => document.getElementById(created.id)?.focus());
                  }} />
                <Button type="button" size="sm" variant="secondary" aria-label={t('admin.assessmentBuilder.editor.deleteOption')}
                  onClick={() => changeQuestion(question.id, { options: question.options.filter((item) => item.id !== option.id) })}>✕</Button>
              </div>
              <details className="assessment-editor-option__more">
                <summary>{t('admin.assessmentBuilder.editor.optionExtras')}</summary>
                <AssessmentMaterialField value={option.material} onChange={(material) => changeQuestion(question.id, { options: question.options.map((item) => item.id === option.id ? { ...item, material } : item) })} />
                <details className="assessment-editor-link">
                  <summary>{t('admin.assessmentBuilder.editor.byLink')}</summary>
                  <FormField id={`${option.id}-image`} label={t('admin.assessmentBuilder.editor.optionImage')}>
                    <input id={`${option.id}-image`} maxLength={2000} value={option.imageUrl ?? ''} onChange={(event) =>
                      changeQuestion(question.id, { options: question.options.map((item) =>
                        item.id === option.id ? { ...item, imageUrl: event.target.value || null } : item) })} />
                  </FormField>
                </details>
              </details>
              {option.imageUrl && <img className="admin-preview__option-image" src={option.imageUrl} alt={option.text ?? ''} />}
            </div>}
          </ReorderList>
          <Button type="button" variant="secondary" size="sm" aria-label={t('admin.assessmentBuilder.addOption')} onClick={() => changeQuestion(question.id, {
            options: [...question.options, { id: crypto.randomUUID(), text: null, imageUrl: null, isCorrect: false }],
          })}>+ {t('admin.assessmentBuilder.editor.optionShort')}</Button>
        </>}
          </div>
        </div>
        {/* PR 621: the picture or video of the question is uploaded as a file; the link stays as a way for a picture that is already online. */}
        {!question.bankEntryId && <section className="assessment-editor-material">
          <h3>{t('admin.assessmentBuilder.editor.questionMaterial')}</h3>
          <AssessmentMaterialField value={question.material} open onChange={(material) => changeQuestion(question.id, { material })} />
          <details className="assessment-editor-link">
            <summary>{t('admin.assessmentBuilder.editor.byLink')}</summary>
            <FormField id={`${question.id}-image`} label={t('admin.assessmentBuilder.editor.questionImage')}>
              <input id={`${question.id}-image`} maxLength={2000} value={question.imageUrl ?? ''}
                onChange={(event) => changeQuestion(question.id, { imageUrl: event.target.value || null })} />
            </FormField>
          </details>
        </section>}
        {/* PR 621: rare fields are folded; every one says what it does. */}
        {!survey && <details className="assessment-editor-more">
          <summary>{t('admin.assessmentBuilder.editor.extras')}</summary>
          <div className="assessment-editor-more__body">
            <FormField id={`${question.id}-points`} label={t('admin.assessmentBuilder.points')} hint={t('admin.assessmentBuilder.editor.hints.points')}>
              <input id={`${question.id}-points`} type="number" min={1} value={question.points || ''}
                onChange={(event) => changeQuestion(question.id, { points: Number(event.target.value) })} />
            </FormField>
            <FormField id={`${question.id}-scoring`} label={t('longreadExercises.scoringMode')} hint={t('admin.assessmentBuilder.editor.hints.scoring')}>
              <select id={`${question.id}-scoring`} value={question.scoringMode} onChange={(event) =>
                changeQuestion(question.id, { scoringMode: scoringModeSchema.parse(event.target.value) })}>
                {scoringModeSchema.options.map((mode) => <option key={mode} value={mode}>{t(`longreadExercises.${scoringLabels[mode]}`)}</option>)}
              </select>
            </FormField>
            {(['correctFeedback', 'incorrectFeedback'] as const).map((field) => <div key={field}>
              <RichTextField id={`${question.id}-${field}`} label={t(`assessments.policy.${field}`)}
                value={question[field] ?? ''} maxLength={2000} onChange={(value) => changeQuestion(question.id, { [field]: value || null })} />
              <p className="admin-form__hint">{t(`admin.assessmentBuilder.editor.hints.${field}`)}</p>
            </div>)}
          </div>
        </details>}
        </>}
      </div>}
    </ReorderList>
    {!single && <div className="assessment-editor-side">
      {/* PR 620: one "+ New question" button opens the list of types, each with a short hint. */}
      <details className="admin-card assessment-editor-add" ref={addRef}>
        <summary className="ds-button ds-button--primary ds-button--md">+ {t('admin.assessmentBuilder.editor.newQuestion')}</summary>
        <ul role="menu" aria-label={t('admin.assessmentBuilder.editor.newQuestion')} className="assessment-editor-add__list">
          {types.map((type) => <li key={type} role="none"><button type="button" role="menuitem" onClick={() => { closeAdd(); addQuestion(type); }}>
            <strong>{t(survey && type === 'short_answer' ? 'admin.assessmentBuilder.survey.text' : type in optionLabels ? `admin.assessmentBuilder.${optionLabels[type as keyof typeof optionLabels]}` : `longreadExercises.types.${type}`)}</strong>
            <small>{t(`admin.assessmentBuilder.editor.typeHint.${survey && type === 'short_answer' ? 'survey_text' : type}`)}</small>
          </button></li>)}
          {survey && <li role="none"><button type="button" role="menuitem" onClick={() => { closeAdd(); addLikert(); }}>
            <strong>{t('admin.assessmentBuilder.survey.likertTemplate')}</strong><small>{t('admin.assessmentBuilder.editor.typeHint.likert')}</small>
          </button></li>}
          {onOpenBank && <li role="none"><button type="button" role="menuitem" onClick={() => { closeAdd(); onOpenBank(); }}>
            <strong>{t('questionBank.fromBank')}</strong><small>{t('admin.assessmentBuilder.editor.typeHint.bank')}</small>
          </button></li>}
        </ul>
      </details>
    </div>}
  </div>;
  return single ? editor : <div className="assessment-editor-frame">{outline}{editor}</div>;
}
