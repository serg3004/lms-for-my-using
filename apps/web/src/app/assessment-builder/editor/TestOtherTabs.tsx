import { Link } from 'react-router-dom';
import { FeedbackFormEditor } from '../../../features/assessment-feedback/FeedbackFormEditor.js';
import { AssessmentEditorPreview } from '../AssessmentEditorPreview.js';
import { AssessmentPresentationFields } from '../AssessmentPresentationFields.js';
import type { EditorDocument } from '../editorModel.js';
import { TestUsage } from './TestUsage.js';
import type { TestEditorModel } from './useTestEditor.js';

/** PR 584: the title screen, the final screen and the look of the test have their own tab, as in the mockup. */
function ScreensTab({ m }: { m: TestEditorModel }) {
  return <AssessmentPresentationFields title={m.form.title} description={m.form.description} material={m.material} onMaterialChange={m.setMaterial} value={m.presentation ?? {}} onChange={(value) => {
    if (value.titleScreen === false) m.change('timeLimitMinutes', '');
    m.setPresentation(value);
  }} />;
}

function UsageTab({ m, document }: { m: TestEditorModel; document: EditorDocument }) {
  return <div className="assessment-card">
    {document.placements.length || document.assignments.length ? <TestUsage document={document} /> : <div className="assessment-empty-state" role="status">
      <strong>{m.label('usageEmptyTitle')}</strong>
      <p className="admin-form__hint">{m.label('usageEmptyHint')}</p>
      <Link className="ds-button ds-button--secondary" to="/admin/courses">{m.label('usageEmptyAction')}</Link>
    </div>}
  </div>;
}

/** The tabs of a saved test that only show or have their own save. */
function SavedTabs({ m, initial }: { m: TestEditorModel; initial: EditorDocument }) {
  if (m.tab === 'preview') {
    return <AssessmentEditorPreview key={m.preview.run} assessment={initial.assessment} content={m.previewContent} startIndex={m.preview.index}
      problems={m.previewIssues} device={m.device} onDevice={m.setDevice} onStart={m.startPreview} onGo={m.goToProblem} onOpenQuestions={() => m.setTab('questions')} />;
  }
  // PR 544: the feedback form of the test has its own tab and its own save.
  if (m.tab === 'feedback') return m.survey ? null : <FeedbackFormEditor assessmentId={initial.assessment.id} />;
  return m.tab === 'usage' ? <UsageTab m={m} document={initial} /> : null;
}

export function TestOtherTabs({ m }: { m: TestEditorModel }) {
  return <>
    {m.tab === 'screens' && <ScreensTab m={m} />}
    {m.initial && <SavedTabs m={m} initial={m.initial} />}
  </>;
}
