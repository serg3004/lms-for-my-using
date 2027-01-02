import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../shared/ui.js';
import { LearnerAssessmentTakingPage } from '../LearnerAssessmentTakingPage.js';
import type { EditorContent, EditorDocument } from './editorModel.js';
import type { PreviewProblem } from './previewModel.js';
import { previewSimulation } from './previewSimulation.js';

export type PreviewDevice = 'desktop' | 'tablet' | 'phone';
const devices: PreviewDevice[] = ['desktop', 'tablet', 'phone'];

type Text = (key: string, values?: Record<string, unknown>) => string;

function PreviewBar({ questions, device, onDevice, onStart, text }: {
  questions: EditorContent['questions']; device: PreviewDevice; onDevice: (device: PreviewDevice) => void; onStart: (index: number) => void; text: Text;
}) {
  return (
    <div className="assessment-preview__bar">
      <div className="assessment-preview__devices" role="group" aria-label={text('device')}>
        {devices.map((item) => <button key={item} type="button" aria-pressed={device === item} onClick={() => onDevice(item)}>{text(item)}</button>)}
      </div>
      <Button type="button" variant="secondary" size="sm" onClick={() => onStart(0)}>{text('fromStart')}</Button>
      {questions.length > 0 && <label className="assessment-preview__from">{text('fromQuestion')}
        <select value="" onChange={(event) => { if (event.target.value) onStart(Number(event.target.value) - 1); }}>
          <option value="">{text('choose')}</option>
          {questions.map((question, index) => <option key={question.id} value={index + 1}>{index + 1}. {question.title}</option>)}
        </select>
      </label>}
    </div>
  );
}

/** PR 623: "what is not filled in", each line with a link to the question. */
function PreviewProblems({ problems, onGo, text }: { problems: PreviewProblem[]; onGo: (problem: PreviewProblem) => void; text: Text }) {
  if (problems.length === 0) return null;
  return (
    <div className="assessment-preview__problems" role="status">
      <strong>{text('problemsTitle')}</strong>
      <ul>
        {problems.map((problem, index) => <li key={`${problem.kind}-${problem.questionId ?? index}`}>
          <span>{text(`problem.${problem.kind}`, { number: problem.number })}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => onGo(problem)}>{text('fix')}</Button>
        </li>)}
      </ul>
    </div>
  );
}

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
  const text: Text = (key, values) => t(`admin.assessmentBuilder.editor.previewView.${key}`, values as Record<string, string>);
  const preview = useMemo(
    () => previewSimulation({ assessment, source, startIndex, marks: { text: text('emptyTextMark'), option: text('emptyOptionMark') } }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [assessment, source, startIndex],
  );

  return <section className="assessment-preview">
    <PreviewBar device={device} onDevice={onDevice} onStart={onStart} questions={source.questions} text={text} />
    <PreviewProblems onGo={onGo} problems={problems} text={text} />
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
