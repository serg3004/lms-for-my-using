import { assessmentPresentationSchema, type AssessmentPresentation } from '@lms/shared/assessment-presentation';
import { AssessmentPresentationFields } from './AssessmentPresentationFields.js';
import { AssessmentQuestionBank } from './AssessmentQuestionBank.js';
import { assessmentPolicySchema, type AssessmentPolicy } from '@lms/shared/assessment-policy';
import { AssessmentPolicyFields, CheckField } from '../../features/assessment-policy/AssessmentPolicyFields.js';
import { questionDefinitionSchema } from '@lms/shared/assessment-question-types';
import { useEffect, useReducer, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AdminPageLayout, FormField } from '../../shared/adminPage.js';
import { AssessmentStudioHead } from '../../features/studio/AssessmentStudioHead.js'; import { TestMaterialButtons } from '../../features/studio/TestMaterialButtons.js';
import { Badge, Button, Menu, PageState } from '../../shared/ui.js'; import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import { RichTextField } from '../../shared/RichTextField.js';
import { EditorCoAuthors } from './EditorCoAuthors.js';
import { EditorCreator } from './EditorCreator.js'; import { TestRemedialSettings } from '../../features/remediation/TestRemedialCard.js'; import { remedialSetting, savedRemedial } from '../../features/remediation/remedial.js';
import { FeedbackFormEditor } from '../../features/assessment-feedback/FeedbackFormEditor.js';
import { EditorPresence } from './EditorPresence.js';
import { ApiClientError, apiRequest } from '../../shared/apiClient.js'; import { getCurrentUser } from '../../shared/api/auth.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { formatDate } from '../../shared/formatDate.js';
import { assessmentFormReducer, assessmentToForm, emptyAssessmentForm, mapAssessmentForm } from './model.js';
import { useAssessmentBuilder } from './useAssessmentBuilder.js';
import { AssessmentEditorQuestions } from './AssessmentEditorQuestions.js';
import { AssessmentEditorPreview, type PreviewDevice } from './AssessmentEditorPreview.js';
import { previewProblems, type PreviewProblem } from './previewModel.js';
import { displayQuestionTitle, type EditorContent, type EditorDocument } from './editorModel.js';
import './assessmentFonts.css';
import './assessmentEditor.css';
import './assessmentSkin.css';

// PR 619: the order follows the work: what the test is, how it looks, its questions, then the rules.
const tabs = ['main', 'screens', 'questions', 'settings', 'feedback', 'preview', 'usage'] as const;
type Tab = typeof tabs[number];
type Action = 'save' | 'publish' | 'archive' | 'draft';
const listPath = '/admin/assessments';

export function AssessmentEditorPage() {
  const { assessmentId } = useParams();
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const { state } = useAsyncData(
    (signal) => assessmentId ? apiRequest<EditorDocument>(`/assessments/${assessmentId}/editor`, { signal }) : Promise.resolve(null),
    [assessmentId],
    { unauthenticated: t('admin.assessmentBuilder.sessionExpired'), error: t('admin.assessmentBuilder.loadError') },
  );
  const targetTab = tabs.find((tab) => tab === params.get('tab')) ?? (assessmentId ? 'questions' : 'main');
  const listLink = `${listPath}${params.get('list') ? `?${params.get('list')}` : ''}`;
  const ready = state.status === 'loaded' && (assessmentId ? state.data?.assessment.id === assessmentId : state.data === null);
  const loading = state.status === 'loading' || state.status === 'loaded';
  return <AdminPageLayout brandLabel={t('admin.navLink')} sidebarLabel={t('admin.navLink')}
    navItems={[{ label: t('admin.assessmentBuilder.title'), href: listLink, isCurrent: true }]}>
    {ready ? <Editor key={assessmentId ?? 'new'} initial={state.data} initialTab={targetTab} listLink={listLink} />
      : <PageState variant={loading ? 'loading' : 'error'}
        message={loading ? t('admin.assessmentBuilder.loading') : t('admin.assessmentBuilder.loadError')} />}
  </AdminPageLayout>;
}

function Usage({ document }: { document: EditorDocument }) {
  const { t } = useTranslation();
  if (!document.placements.length && !document.assignments.length) return <p>{t('admin.assessmentBuilder.editor.noUsage')}</p>;
  return <div className="assessment-usage-wrap"><table className="assessment-usage">
    <thead><tr><th scope="col">{t('admin.assessmentBuilder.editor.usageWhere')}</th><th scope="col">{t('admin.assessmentBuilder.editor.usageType')}</th><th scope="col">{t('admin.assessmentBuilder.editor.usageDue')}</th></tr></thead>
    <tbody>
      {document.placements.map((placement) => <tr key={placement.id}>
        <td>{[placement.course?.title, placement.lesson?.title].filter(Boolean).join(' / ')}</td>
        <td>{t(`admin.assessmentBuilder.editor.${placement.longreadBlockId ? 'longread' : placement.lesson ? 'lesson' : 'course'}`)}</td>
        <td>—</td>
      </tr>)}
      {document.assignments.map(({ userId, user, dueAt }) => <tr key={userId}>
        <td>{user.firstName} {user.lastName}</td>
        <td>{t('admin.assessmentBuilder.editor.assignment')}</td>
        <td>{formatDate(dueAt)}</td>
      </tr>)}
    </tbody>
  </table></div>;
}

function Editor({ initial, initialTab, listLink }: { initial: EditorDocument | null; initialTab: Tab; listLink: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const label = (key: string) => t(`admin.assessmentBuilder.editor.${key}`);
  const [form, dispatch] = useReducer(assessmentFormReducer, initial, (document) => document
    ? assessmentToForm({ ...document.assessment, ...document.draft?.settings })
    : emptyAssessmentForm());
  const [questions, setQuestions] = useState(initial?.draft?.questions ?? initial?.questions ?? []);
  const [bankOpen, setBankOpen] = useState(false);
  const [policy, setPolicy] = useState<AssessmentPolicy>(initial?.draft?.settings.policy ?? initial?.assessment.policy ?? (initial ? {} : { attemptPolicy: 'best' })); // PR 584: a new test counts the best attempt; saved tests keep their own setting
  const [material, setMaterial] = useState(initial?.draft?.settings.material === undefined ? initial?.assessment.material : initial.draft.settings.material);
  const [presentation, setPresentation] = useState<AssessmentPresentation | undefined>(
    initial ? initial.draft?.settings.presentation ?? initial.assessment.presentation ?? undefined : { titleScreen: true },
  );
  const [remedial, setRemedial] = useState(() => savedRemedial(initial)); const [baseline, setBaseline] = useState(() => JSON.stringify({ form, questions, policy, material, presentation, remedial }));
  const [revision, setRevision] = useState(initial?.assessment.updatedAt);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [status, setStatus] = useState(initial?.assessment.status ?? 'draft');
  const [unpublished, setUnpublished] = useState(Boolean(initial?.draft));
  const [tab, setTab] = useState<Tab>(initialTab);
  const [preview, setPreview] = useState({ index: 0, run: 0 });
  const [device, setDevice] = useState<PreviewDevice>('desktop');
  const [openQuestion, setOpenQuestion] = useState<{ id: string; run: number } | null>(null);
  const [bankEntryId, setBankEntryId] = useState<string>();
  const [bankError, setBankError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string[]>([]);
  const [conflict, setConflict] = useState(false); // PR 542: somebody saved the test after this page loaded
  const [pending, setPending] = useState<{ action: Action; content: EditorContent; document: EditorDocument } | null>(null);
  const [placementDirty, setPlacementDirty] = useState(false);
  const [copying, setCopying] = useState(false);
  const bypassGuard = useRef(false);
  const snapshot = JSON.stringify({ form, questions, policy, material, presentation, remedial });
  const dirty = snapshot !== baseline || placementDirty;
  const values = mapAssessmentForm(form, initial?.assessment.slug ?? 'assessment');
  let content: EditorContent | null = null;
  const parsedPolicy = assessmentPolicySchema.safeParse(policy);
  const previousLimits = initial?.draft?.settings ?? initial?.assessment;
  if (values && parsedPolicy.success && assessmentPresentationSchema.optional().safeParse(presentation).success
    && (values.maxAttempts == null || values.maxAttempts <= 10 || values.maxAttempts === previousLimits?.maxAttempts)
    && (values.timeLimitMinutes == null || values.timeLimitMinutes <= 600 || values.timeLimitMinutes === previousLimits?.timeLimitMinutes)) {
    const { mode, title, description, passingScore, maxAttempts, timeLimitMinutes, availableAfterCourseCompletion,
      passMessage, failMessage, showCorrectAnswers, randomizeOrder } = values;
    content = {
      settings: { mode, title, description, material, presentation, passingScore, maxAttempts, timeLimitMinutes: timeLimitMinutes ?? null,
        availableAfterCourseCompletion, passMessage, failMessage, showCorrectAnswers, randomizeOrder,
        ...(Object.keys(parsedPolicy.data).length ? { policy: parsedPolicy.data } : {}), ...remedialSetting(remedial) },
      // PR 620: there is no title field; every question gets one from its text, so the saved test and the preview are always valid.
      questions: questions.map((question, index) => ({ ...question, title: displayQuestionTitle(question, t('admin.assessmentBuilder.editor.questionNumber', { number: index + 1 })) })),
    };
  }

  // PR 623: the preview is built from the current state even when the test is not filled in; what is missing is listed with a link to the field.
  const presentationValid = assessmentPresentationSchema.optional().safeParse(presentation).success;
  const questionsForContent = questions.map((question, index) => ({ ...question, title: displayQuestionTitle(question, t('admin.assessmentBuilder.editor.questionNumber', { number: index + 1 })) }));
  const passingScore = Number(form.passingScore);
  const previewContent: EditorContent = content ?? {
    settings: {
      mode: form.mode, title: form.title.trim() || label('previewView.untitled'), description: form.description.trim() || null, material,
      ...(presentationValid && presentation ? { presentation } : {}),
      passingScore: Number.isInteger(passingScore) && passingScore >= 0 && passingScore <= 100 ? passingScore : 70,
      maxAttempts: null, timeLimitMinutes: null, availableAfterCourseCompletion: false, passMessage: null, failMessage: null,
      showCorrectAnswers: form.showCorrectAnswers, randomizeOrder: false,
    },
    questions: questionsForContent,
  };
  const previewIssues = previewProblems({ title: form.title, settingsValid: Boolean(content), questions, survey: form.mode === 'survey', bankSample: Boolean(initial?.assessment.bankSampleSize) });
  function goToProblem(problem: PreviewProblem) {
    setTab(problem.tab);
    if (problem.questionId) setOpenQuestion({ id: problem.questionId, run: Date.now() });
  }

  const leaveMessage = label('leave');
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (bypassGuard.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const guard = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest('a[href]');
      if (!link || link.getAttribute('target') === '_blank' || link.getAttribute('href')?.startsWith('#')) return;
      if (!window.confirm(leaveMessage)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      bypassGuard.current = true;
      window.setTimeout(() => { bypassGuard.current = false; }, 0);
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', guard, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', guard, true);
    };
  }, [dirty, leaveMessage]);

  function change(field: keyof typeof form, value: string | boolean) {
    dispatch({ type: 'change', field, value });
  }
  const survey = form.mode === 'survey';
  // The mode is fixed once the test is in a course or anyone has answered it: the server refuses the change, so the field says so.
  const modeLocked = Boolean(initial && (initial.hasAttempts || initial.assessment.courseId || initial.placements.length));
  function changeMode(mode: 'graded' | 'survey') {
    change('mode', mode);
    if (mode !== 'survey') return;
    // A survey keeps one answer per employee by default and has no timer, correct answers, feedback or pass window.
    if (!form.maxAttempts.trim()) change('maxAttempts', '1');
    change('timeLimitMinutes', '');
    change('showCorrectAnswers', false);
    setPolicy({});
  }

  const endpoint = initial ? `/assessments/${initial.assessment.id}/editor` : null;
  async function save(action: Action, payload: EditorContent, confirmPublished: boolean) {
    if (!endpoint || !revision) return;
    setBusy(true);
    try {
      const result = await apiRequest<{ updatedAt: string; status: string }>(endpoint, {
        method: 'PATCH', body: JSON.stringify({ revision, action, content: payload, confirmPublished }),
      });
      setRevision(result.updatedAt);
      setSavedAt(result.updatedAt);
      setStatus(result.status);
      setUnpublished(status === 'published' && (action === 'save' || action === 'archive'));
      setBaseline(snapshot);
      setFeedback([]);
    } catch (error) {
      const stale = error instanceof ApiClientError && error.status === 409;
      setConflict(stale);
      setFeedback([stale ? label('conflict') : label('saveError')]);
    } finally {
      setBusy(false);
    }
  }

  async function requestSave(action: Action) {
    const errors: string[] = [];
    if (!content) errors.push(t('assessments.policy.invalidSettings'));
    if (questions.some((question) => !Number.isInteger(question.points) || question.points < 1
      || question.options.some((option) => !option.imageUrl && !option.material && !option.text?.trim()))) errors.push(label('invalidQuestions'));
    const named = (question: (typeof questions)[number], index: number) => displayQuestionTitle(question, t('admin.assessmentBuilder.editor.questionNumber', { number: index + 1 }));
    questions.forEach((question, index) => {
      if (question.definition && !questionDefinitionSchema.safeParse(question.definition).success) {
        errors.push(t('admin.assessmentBuilder.editor.invalidDefinition', { title: named(question, index) }));
      }
    });
    if (action === 'publish') {
      if (!questions.length && !initial?.assessment.bankSampleSize) errors.push(t('admin.assessmentBuilder.publishNoQuestions'));
      questions.forEach((question, index) => {
        if (!question.text?.trim() && !question.imageUrl && !question.material) errors.push(t('admin.assessmentBuilder.editor.emptyText', { number: index + 1 }));
      });
      questions.forEach((question, index) => {
        const count = question.options.filter((option) => option.isCorrect).length;
        if (!question.definition && (!count || (question.type !== 'multiple_choice' && count !== 1))) {
          errors.push(t('admin.assessmentBuilder.editor.missingAnswer', { title: named(question, index) }));
        }
      });
    }
    setFeedback(errors);
    if (errors.length || !content || !endpoint) return;
    if (status !== 'published') {
      await save(action, content, false);
      return;
    }
    setBusy(true);
    try {
      const document = await apiRequest<EditorDocument>(endpoint);
      if (document.assessment.updatedAt !== revision) {
        setConflict(true);
        setFeedback([label('conflict')]);
        return;
      }
      setPending({ action, content, document });
    } catch {
      setFeedback([label('saveError')]);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!initial) return;
    setCopying(true);
    try {
      const result = await apiRequest<{ id: string }>(`/assessments/${initial.assessment.id}/copy`, { method: 'POST' });
      window.location.assign(`${listPath}/${result.id}/edit`);
    } catch {
      setFeedback([t('admin.assessmentBuilder.list.copyError')]);
    } finally {
      setCopying(false);
    }
  }

  function startPreview(index: number) {
    setPreview((previous) => ({ index, run: previous.run + 1 }));
    setTab('preview');
  }

  return <div className="assessment-skin">
    <AssessmentStudioHead id={initial?.assessment.id ?? null} listLink={listLink} busy={busy || copying} onPreview={() => startPreview(0)} previewing={tab === 'preview'} onEdit={() => setTab('questions')}
      title={form.title.trim() || t(initial ? 'admin.assessmentBuilder.editTitle' : 'admin.assessmentBuilder.createTitle')}
      onDraft={status !== 'draft' ? () => void requestSave('draft') : undefined}
      status={<>
        <Badge variant={status === 'published' ? 'published' : status === 'draft' ? 'draft' : 'neutral'}>{t(`admin.assessmentBuilder.status.${status}`)}</Badge>
        {unpublished && <Badge variant="draft">{label('unpublished')}</Badge>}
      </>}
      actions={<>
        {!initial && <Button variant="primary" type="submit" form="assessment-editor-create">{t('admin.assessmentBuilder.create')}</Button>}
        {initial && <><TestMaterialButtons name={form.title} hidden={tab === 'preview'} busy={busy} questions={questions} onChange={setQuestions} />
          <Button variant="primary" type="button" disabled={busy || copying || (status === 'published' && !dirty && !unpublished)}
            onClick={() => void requestSave('publish')}>{t('admin.assessmentBuilder.publish')}</Button>
          {/* PR 619: rare actions live in one menu. */}
          <Menu label={label('more')} align="end">
            <button type="button" role="menuitem" disabled={dirty || busy || copying} onClick={() => void copy()}>{t('admin.checklists.copy')}</button>
            {status !== 'archived' && <button type="button" role="menuitem" disabled={busy || copying}
              onClick={() => void requestSave('archive')}>{t('admin.checklists.action.archive')}</button>}
          </Menu>
        </>}
      </>} />
    {initial && <EditorPresence assessmentId={initial.assessment.id} />}
    <nav className="admin-builder-tabbar__actions" aria-label={t('admin.assessmentBuilder.editTitle')}>
      {tabs.filter((item) => (initial || item === 'main' || item === 'settings' || item === 'screens') && !(survey && item === 'feedback')).map((item) =>
        <Button key={item} type="button" aria-pressed={tab === item} variant={tab === item ? 'primary' : 'secondary'}
          onClick={() => setTab(item)}>{label(item)}</Button>)}
    </nav>
    <fieldset disabled={busy || copying || pending !== null} className={`admin-theme-settings__fieldset admin-form ${tab === 'questions' ? 'assessment-editor-wide' : 'assessment-editor-panel'}`}>
      {!initial && <div hidden={tab !== 'main'}><CreationPlacement onChange={() => setPlacementDirty(true)} form={form} policy={policy} presentation={presentation} material={material} onCreated={(id) => {
          const params = new URLSearchParams({ tab: 'questions' });
          if (listLink.includes('?')) params.set('list', listLink.split('?')[1]);
          navigate(`${listPath}/${id}/edit?${params}`, { replace: true });
        }} onError={setFeedback} /></div>}
      {tab === 'main' && <div className="assessment-cards">
        <section className="assessment-card">
          <h3>{label('cardGeneral')}</h3>
        {/* PR 540: a test is graded; a survey only collects answers (no points, no verdict, no certificate). */}
        <FormField id="assessment-editor-mode" label={t('admin.assessmentBuilder.survey.mode')} hint={t(`admin.assessmentBuilder.survey.${form.mode}Hint`)}>
          <select id="assessment-editor-mode" value={form.mode} disabled={modeLocked} onChange={(event) => changeMode(event.target.value === 'survey' ? 'survey' : 'graded')}>
            <option value="graded">{t('admin.assessmentBuilder.survey.graded')}</option>
            <option value="survey">{t('admin.assessmentBuilder.survey.survey')}</option>
          </select>
          {modeLocked && <small>{t('admin.assessmentBuilder.survey.locked')}</small>}
        </FormField>
        <FormField id="assessment-editor-title" label={t('admin.assessmentBuilder.assessmentTitle')} required>
          <input id="assessment-editor-title" value={form.title} maxLength={200} onChange={(event) => change('title', event.target.value)} />
        </FormField>
        <RichTextField id="assessment-editor-description" label={t('admin.assessmentBuilder.description')}
          value={form.description} maxLength={2000} onChange={(value) => change('description', value)} />
        </section>
        <section className="assessment-card">
          <h3>{label('cardParams')}</h3>
        <FormField id="timeLimitMinutes" label={label('timeLimit')} hint={label('timeHint')}>
          <input id="timeLimitMinutes" type="number" min={1} max={Math.max(600, previousLimits?.timeLimitMinutes ?? 0)} value={form.timeLimitMinutes} disabled={presentation?.titleScreen === false}
            onChange={(event) => change('timeLimitMinutes', event.target.value)} />
        </FormField>
        </section>
      </div>}
      {/* PR 584: the title screen, the final screen and the look of the test have their own tab, as in the mockup. */}
      {tab === 'screens' && <AssessmentPresentationFields title={form.title} description={form.description} material={material} onMaterialChange={setMaterial} value={presentation ?? {}} onChange={(value) => {
        if (value.titleScreen === false) change('timeLimitMinutes', '');
        setPresentation(value);
      }} />}
      {/* PR 624: the settings are three groups; the co-authors and the creator are a block of their own at the end. */}
      {tab === 'settings' && <div className="assessment-settings assessment-cards">
        <section className="assessment-card assessment-settings__group">
          <h3>{label('settingsMain')}</h3>
          {([
            ['passingScore', t('admin.assessmentBuilder.passingScore'), 0, 100],
            ['maxAttempts', t('admin.assessmentBuilder.maxAttempts'), 1, Math.max(10, previousLimits?.maxAttempts ?? 0)],
          ] as const).filter(([field]) => !survey || field !== 'passingScore').map(([field, title, min, max]) => <FormField key={field} id={field} label={title}>
            <input id={field} type="number" min={min} max={max} value={form[field]} onChange={(event) => change(field, event.target.value)} />
          </FormField>)}
          {!survey && (presentation?.finalScreen ?? 'results') === 'results' && (['passMessage', 'failMessage'] as const).map((field) => <RichTextField key={field} id={field}
            label={t(`admin.assessmentBuilder.${field}`)} value={form[field]} maxLength={2000} onChange={(value) => change(field, value)} />)}
        </section>
        <section className="assessment-card assessment-settings__group">
          <h3>{label('settingsRun')}</h3>
          {!survey && <AssessmentPolicyFields group="run" policy={policy} onChange={setPolicy} legacyReveal={form.showCorrectAnswers} />}
          {(survey ? ['randomizeOrder'] as const : ['availableAfterCourseCompletion', 'randomizeOrder'] as const).map((field) =>
            <CheckField key={field} hint={label(`${field === 'availableAfterCourseCompletion' ? 'availableAfterCompletion' : field}Hint`)}
              label={t(`admin.assessmentBuilder.${field === 'availableAfterCourseCompletion' ? 'availableAfterCompletion' : field}`)}>
              <input type="checkbox" checked={form[field]} onChange={(event) => change(field, event.target.checked)} />
            </CheckField>)}
        </section>
        {!survey && <section className="assessment-card assessment-settings__group">
          <h3>{label('settingsExtra')}</h3>
          <AssessmentPolicyFields group="extra" policy={policy} onChange={setPolicy} legacyReveal={form.showCorrectAnswers} />
        </section>}
        <TestRemedialSettings document={initial} survey={survey} questions={questions} value={remedial} onChange={setRemedial} />{initial && <section className="assessment-card assessment-settings__group">
          <h3>{label('settingsPeople')}</h3>
          <EditorCoAuthors assessmentId={initial.assessment.id} />
          <EditorCreator assessmentId={initial.assessment.id} />
        </section>}
      </div>}
      {tab === 'questions' && <>
        <AssessmentEditorQuestions openRequest={openQuestion} survey={survey} onOpenScreens={() => setTab('screens')} questions={questions} onChange={setQuestions} onPreview={startPreview} onEditBank={setBankEntryId}
          onOpenBank={initial ? () => setBankOpen((value) => !value) : undefined}
          onDetachBank={dirty || busy ? undefined : (id) => {
            setBankError(false);
            setBusy(true);
            void apiRequest(`/questions/${id}/detach-bank`, { method: 'POST' }).then(() => window.location.reload(), () => {
              setBankError(true);
              setBusy(false);
            });
          }} />
        {bankError && <p role="alert">{t('questionBank.error')}</p>}
        {initial && <AssessmentQuestionBank assessmentId={initial.assessment.id} disabled={dirty} open={bankOpen || Boolean(bankEntryId)} onOpenChange={setBankOpen}
          selectedId={bankEntryId} changed={() => window.location.reload()} />}
      </>}
      {tab === 'preview' && initial && <>
        <AssessmentEditorPreview key={preview.run} assessment={initial.assessment} content={previewContent} startIndex={preview.index}
          problems={previewIssues} device={device} onDevice={setDevice} onStart={startPreview} onGo={goToProblem} onOpenQuestions={() => setTab('questions')} />
      </>}
      {/* PR 544: the feedback form of the test has its own tab and its own save. */}
      {tab === 'feedback' && initial && !survey && <FeedbackFormEditor assessmentId={initial.assessment.id} />}
      {tab === 'usage' && initial && <div className="assessment-card">
        {initial.placements.length || initial.assignments.length ? <Usage document={initial} /> : <div className="assessment-empty-state" role="status">
          <strong>{label('usageEmptyTitle')}</strong>
          <p className="admin-form__hint">{label('usageEmptyHint')}</p>
          <Link className="ds-button ds-button--secondary" to="/admin/courses">{label('usageEmptyAction')}</Link>
        </div>}
      </div>}
    </fieldset>
    {feedback.length > 0 && <ul role="alert" className="admin-form__error">{feedback.map((message, index) => <li key={index}>{message}</li>)}</ul>}
    {conflict && <p>
      <Button type="button" variant="secondary" style={{ minHeight: 44 }} onClick={() => { bypassGuard.current = true; window.location.reload(); }}>{label('loadChanges')}</Button>
    </p>}
    {dirty && <div className="assessment-editor-footer ui-state ui-state--warning admin-inline-banner">
      <span role="status">{label('unsaved')}{savedAt && <small> · {t('admin.assessmentBuilder.editor.savedAt', { time: new Date(savedAt).toLocaleTimeString() })}</small>}</span>
      <span className="assessment-editor-footer__actions">
        {initial && <Button type="button" variant="secondary" disabled={busy || copying}
          onClick={() => { bypassGuard.current = true; window.location.reload(); }}>{label('discardChanges')}</Button>}
        {initial && <Button type="button" disabled={busy || copying} onClick={() => void requestSave('save')}>{t('admin.assessmentBuilder.update')}</Button>}
      </span>
    </div>}
    <ConfirmDialog open={pending !== null} title={label('confirmTitle')}
      message={pending && <div><p>{label(pending.document.hasAttempts ? 'confirmWithAttempts' : 'confirmText')}</p><Usage document={pending.document} /></div>}
      confirmLabel={label('confirm')} cancelLabel={t('admin.assessmentBuilder.cancel')}
      onCancel={() => setPending(null)} onConfirm={() => {
        if (!pending) return;
        setPending(null);
        void save(pending.action, pending.content, true);
      }} />
  </div>;
}

function CreationPlacement({ onChange, form, policy, presentation, material, onCreated, onError }: {
  onChange: () => void;
  form: ReturnType<typeof emptyAssessmentForm>;
  policy: AssessmentPolicy;
  presentation?: AssessmentPresentation;
  material?: string | null;
  onCreated: (id: string) => void;
  onError: (errors: string[]) => void;
}) {
  const { t } = useTranslation();
  const { loadState, selectedCourseId, selectedLessonId, selectCourse, setSelectedLessonId } = useAssessmentBuilder(t);
  const [standalone, setStandalone] = useState(false);
  const [saving, setSaving] = useState(false);
  const courses = loadState.status === 'loaded' ? loadState.courses : [];
  const course = courses.find((item) => item.id === selectedCourseId);
  const independent = standalone || !courses.length || form.mode === 'survey';
  return <form id="assessment-editor-create" className="admin-form" onSubmit={async (event) => {
    event.preventDefault();
    if (saving || loadState.status !== 'loaded') return;
    const values = mapAssessmentForm(form, `assessment-${crypto.randomUUID()}`);
    const parsed = assessmentPolicySchema.safeParse(policy);
    if (!values || !parsed.success || !assessmentPresentationSchema.optional().safeParse(presentation).success || (values.maxAttempts ?? 0) > 10 || (values.timeLimitMinutes ?? 0) > 600) {
      onError([t('assessments.policy.invalidSettings')]);
      return;
    }
    setSaving(true);
    onError([]);
    try {
      const organizationId = independent ? (await getCurrentUser()).organizationId : course?.organizationId;
      const result = await apiRequest<{ id: string }>('/assessments', {
        method: 'POST',
        body: JSON.stringify({
          ...values, presentation, material, ...(Object.keys(parsed.data).length ? { policy: parsed.data } : {}), organizationId, status: 'draft', description: values.description ?? undefined,
          maxAttempts: values.maxAttempts ?? undefined, passMessage: values.passMessage ?? undefined, failMessage: values.failMessage ?? undefined,
          courseId: independent ? undefined : selectedCourseId, lessonId: independent ? undefined : selectedLessonId || undefined,
        }),
      });
      onCreated(result.id);
    } catch (error) {
      onError([t(error instanceof ApiClientError && error.status === 409
        ? 'admin.assessmentBuilder.assessmentExists' : 'admin.assessmentBuilder.saveError')]);
    } finally {
      setSaving(false);
    }
  }}>
    {loadState.status !== 'loaded' ? <PageState variant={loadState.status === 'loading' ? 'loading' : 'error'}
      message={loadState.status === 'loading' ? t('admin.assessmentBuilder.loading') : loadState.message} /> : <>
      <label className="admin-checkbox-field">
        <input type="checkbox" checked={independent} disabled={!courses.length || saving || form.mode === 'survey'} onChange={(event) => {
          setStandalone(event.target.checked);
          onChange();
        }} />{t('assessments.standalone.label')}
      </label>
      {!independent && <>
        <FormField id="assessment-editor-course" label={t('admin.assessmentBuilder.course')}>
          <select id="assessment-editor-course" value={selectedCourseId} onChange={(event) => { selectCourse(event.target.value); onChange(); }}>
            {courses.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </FormField>
        <FormField id="assessment-editor-lesson" label={t('admin.assessmentBuilder.lesson')}>
          <select id="assessment-editor-lesson" value={selectedLessonId} onChange={(event) => { setSelectedLessonId(event.target.value); onChange(); }}>
            <option value="">{t('admin.assessmentBuilder.noLesson')}</option>
            {loadState.lessons.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </FormField>
      </>}
    </>}
  </form>;
}
