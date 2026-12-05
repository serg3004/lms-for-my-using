import { projectQuestionDefinition, type QuestionResponse } from '@lms/shared/assessment-question-types';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { apiRequest } from '../../shared/apiClient.js';
import { Button } from '../../shared/ui.js';
import type { AssessmentAttemptResult } from '../../shared/api/types.js';
import { LearnerAssessmentTakingPage } from '../LearnerAssessmentTakingPage.js';
import { buildAssessmentAnswers, type QuestionWithOptions, type SelectedAnswers } from '../assessment-taking/model.js';
import type { EditorContent, EditorDocument } from './editorModel.js';
import { previewQuestions, type PreviewProblem } from './previewModel.js';

type Grade = { questionId: string; selectedOptionId?: string; selectedOptionIds?: string[]; response?: QuestionResponse; isCorrect: boolean; score: number; reviewPending?: boolean };

export type PreviewDevice = 'desktop' | 'tablet' | 'phone';
const devices: PreviewDevice[] = ['desktop', 'tablet', 'phone'];

export function AssessmentEditorPreview({ assessment, content: source, startIndex, problems, device, onDevice, onStart, onGo, onOpenQuestions }: {
  assessment: EditorDocument['assessment'];
  content: EditorContent;
  startIndex: number;
  problems: PreviewProblem[];
  device: PreviewDevice;
  onDevice: (device: PreviewDevice) => void;
  onStart: (index: number) => void;
  onGo: (problem: PreviewProblem) => void;
  onOpenQuestions: () => void;
}) {
  const { t } = useTranslation();
  const text = (key: string, values?: Record<string, unknown>) => t(`admin.assessmentBuilder.editor.previewView.${key}`, values);
  const preview = useMemo(() => {
    // PR 623: the preview never refuses. A question with a broken key is left out and listed under "what is not filled in".
    const { shown, position } = previewQuestions(source.questions, { text: text('emptyTextMark'), option: text('emptyOptionMark') });
    const content: EditorContent = { settings: source.settings, questions: shown };
    const questions = content.questions.map((question, order) => ({
      ...question,
      order,
      definition: question.definition ? projectQuestionDefinition(question.definition, (items) => items
        .map((item) => ({ item, sort: Math.random() })).sort((a, b) => a.sort - b.sort).map(({ item }) => item)) : undefined,
      options: question.options.map((option, optionOrder) => ({ ...option, questionId: question.id, order: optionOrder })),
    }));

    const policy = content.settings.policy;
    const grade = (takingQuestions: QuestionWithOptions[], selected: SelectedAnswers) => apiRequest<Grade[]>(`/assessments/${assessment.id}/editor/preview`, {
      method: 'POST',
      body: JSON.stringify({ content, questionIds: takingQuestions.map((question) => question.id), answers: buildAssessmentAnswers(takingQuestions, selected) }),
    });
    function feedback(question: EditorContent['questions'][number], isCorrect: boolean) {
      return policy?.showFeedback ? (isCorrect ? question.correctFeedback : question.incorrectFeedback) : undefined;
    }
    function key(question: EditorContent['questions'][number]) {
      return question.definition ? { correctDefinition: question.definition } : { correctOptions: question.options.filter((option) => option.isCorrect) };
    }

    return {
      assessment: { ...assessment, ...content.settings },
      questions,
      startIndex: Math.max(0, Math.min(position[startIndex] !== undefined && position[startIndex]! >= 0 ? position[startIndex]! : startIndex, questions.length - 1)),
      async recordAnswer(question: QuestionWithOptions, selected: SelectedAnswers) {
        const answer = buildAssessmentAnswers([question], selected)[0];
        if (policy?.incorrectAnswer !== 'immediate') return { answer };
        const [result] = await grade([question], selected);
        if (result.reviewPending) return { answer };
        const source = content.questions.find(({ id }) => id === question.id)!;
        return { answer, isCorrect: result.isCorrect, feedback: feedback(source, result.isCorrect),
          ...(!result.isCorrect ? key(source) : {}) };
      },
      async submit(takingQuestions: QuestionWithOptions[], selected: SelectedAnswers) {
        const graded = await grade(takingQuestions, selected);
        const maxScore = content.settings.mode === 'survey' ? 0 : takingQuestions.reduce((sum, question) => sum + question.points, 0);
        const score = graded.reduce((sum, answer) => sum + answer.score, 0);
        const survey = content.settings.mode === 'survey';
        const percentage = !survey && maxScore ? Math.round(score / maxScore * 100) : 0;
        const answers: AssessmentAttemptResult['answers'] = graded.flatMap((answer) => {
          const question = questions.find((item) => item.id === answer.questionId);
          if (!question) return [];
          const source = content.questions[question.order];
          const reveal = (policy?.answerVisibility ?? (content.settings.showCorrectAnswers ? 'submitted' : 'never')) === 'submitted'
            || (policy?.answerVisibility === 'last' && content.settings.maxAttempts === 1)
            || (!answer.isCorrect && policy?.incorrectAnswer === 'review');
          return [{
            ...answer, id: question.id,
            selectedOptionId: answer.selectedOptionId ?? null,
            selectedOptionIds: answer.selectedOptionIds ?? null,
            selectedOption: question.options.find((option) => option.id === answer.selectedOptionId) ?? null,
            question, feedback: feedback(source, answer.isCorrect),
            ...(reveal ? key(source) : {}),
          }];
        });
        return {
          ...(graded.some((answer) => answer.reviewPending) ? { status: 'pending_review' } : {}),
          answers, score, maxScore, percentage, passed: !survey && percentage >= content.settings.passingScore,
          assessment: { ...assessment, ...content.settings },
        };
      },
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assessment, source, startIndex]);

  return <section className="assessment-preview">
    <div className="assessment-preview__bar">
      <div className="assessment-preview__devices" role="group" aria-label={text('device')}>
        {devices.map((item) => <button key={item} type="button" aria-pressed={device === item} onClick={() => onDevice(item)}>{text(item)}</button>)}
      </div>
      <Button type="button" variant="secondary" size="sm" onClick={() => onStart(0)}>{text('fromStart')}</Button>
      {source.questions.length > 0 && <label className="assessment-preview__from">{text('fromQuestion')}
        <select value="" onChange={(event) => { if (event.target.value) onStart(Number(event.target.value) - 1); }}>
          <option value="">{text('choose')}</option>
          {source.questions.map((question, index) => <option key={question.id} value={index + 1}>{index + 1}. {question.title}</option>)}
        </select>
      </label>}
    </div>
    {problems.length > 0 && <div className="assessment-preview__problems" role="status">
      <strong>{text('problemsTitle')}</strong>
      <ul>
        {problems.map((problem, index) => <li key={`${problem.kind}-${problem.questionId ?? index}`}>
          <span>{text(`problem.${problem.kind}`, { number: problem.number })}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => onGo(problem)}>{text('fix')}</Button>
        </li>)}
      </ul>
    </div>}
    {source.questions.length === 0 && <div className="assessment-preview__empty" role="status">
      <strong>{text('emptyTitle')}</strong>
      <p>{text('emptyBody')}</p>
      <Button type="button" variant="primary" size="sm" onClick={onOpenQuestions}>{text('emptyAction')}</Button>
    </div>}
    <div className="assessment-preview__frame" data-device={device}>
      <LearnerAssessmentTakingPage assessmentId={assessment.id} preview={preview} />
    </div>
  </section>;
}
