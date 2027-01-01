import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FeedbackForm, FeedbackQuestion } from '@lms/shared/feedback-form';

import { apiRequest } from '../../shared/apiClient.js';
import { Button } from '../../shared/ui.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import {
  changeKind, checkedFeedback, cloneForm, feedbackKinds, kindOf, moved, newId, newQuestion, starterForm,
  type FeedbackKind, type FeedbackState,
} from './feedbackModel.js';

type Template = { id: string; name: string; description: string; form: FeedbackForm };
const touch = { minHeight: 44 } as const;

/**
 * PR 544: the feedback form of one test. It has its own save: it changes nothing about the questions, the score or the
 * attempts of the test, so it does not wait for the editor's draft.
 */
export function FeedbackFormEditor({ assessmentId }: { assessmentId: string }) {
  const { t } = useTranslation();
  const label = (key: string, options?: Record<string, unknown>) => t(`assessmentFeedback.${key}`, options);
  const root = `/assessments/${assessmentId}/feedback`;
  const [state, setState] = useState<FeedbackState | null>(null);
  const [survey, setSurvey] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateName, setTemplateName] = useState('');
  const [templateDescription, setTemplateDescription] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string; description: string } | null>(null);
  const [deleting, setDeleting] = useState<Template | null>(null);

  const loadTemplates = () => apiRequest<Template[]>('/assessment-feedback-templates').then(
    (list) => setTemplates(Array.isArray(list) ? list : []), () => setTemplates([]));

  useEffect(() => {
    let active = true;
    void apiRequest<FeedbackState & { mode?: string }>(root).then((value) => {
      if (!active || !value || !Array.isArray(value.questions)) return;
      const { mode, ...form } = value;
      setSurvey(mode === 'survey');
      setState(form);
    }, () => { if (active) setLoadError(true); });
    void loadTemplates();
    return () => { active = false; };
  }, [root]);

  if (loadError) return <p role="alert">{label('editor.loadError')}</p>;
  if (!state) return null;
  if (survey) return <p>{label('editor.survey')}</p>;

  const change = (patch: Partial<FeedbackState>) => { setState({ ...state, ...patch }); setMessage(null); };
  const setQuestion = (index: number, question: FeedbackQuestion) => change({ questions: state.questions.map((item, at) => at === index ? question : item) });
  const say = (text: string, error = false) => setMessage({ text, error });

  async function save() {
    const checked = checkedFeedback(state!);
    if (!checked) { say(label('editor.invalid'), true); return; }
    setBusy(true);
    try {
      setState(await apiRequest<FeedbackState>(root, { method: 'PUT', body: JSON.stringify(checked) }));
      say(label('editor.saved'));
    } catch {
      say(label('editor.saveError'), true);
    } finally {
      setBusy(false);
    }
  }

  const formOf = ({ title, thanks, required, questions }: FeedbackState): FeedbackForm => ({ title, thanks, required, questions });
  function apply(form: FeedbackForm) {
    const copy = cloneForm(form);
    change({ ...copy, enabled: state!.enabled });
    say(label('templates.applied'));
  }

  async function template(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      await loadTemplates();
      say(done);
    } catch {
      say(label('templates.error'), true);
    } finally {
      setBusy(false);
    }
  }
  const currentForm = () => {
    const checked = checkedFeedback({ ...state!, enabled: false });
    if (!checked) say(label('editor.invalid'), true);
    return checked ? formOf(checked) : null;
  };

  return <div className="admin-form assessment-cards assessment-cards--two" style={{ minWidth: 0 }}>
    <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, display: 'contents' }}>
      <section className="assessment-card">
        <h3 style={{ margin: 0 }}>{label('editor.title')}</h3>
        <p className="admin-form__hint" style={{ margin: 0 }}>{label('editor.hint')}</p>
        <label className="admin-checkbox-field">
          <input type="checkbox" checked={state.enabled} onChange={(event) => change({ enabled: event.target.checked })} />
          {label('editor.enable')}
        </label>
        <label className="admin-checkbox-field">
          <input type="checkbox" checked={state.required} onChange={(event) => change({ required: event.target.checked })} />
          {label('editor.required')}
        </label>
        <label className="admin-field">{label('editor.formTitle')}
          <input value={state.title} maxLength={200} onChange={(event) => change({ title: event.target.value })} />
        </label>
        <label className="admin-field">{label('editor.thanks')}
          <textarea value={state.thanks} maxLength={1000} rows={2} style={{ width: '100%', boxSizing: 'border-box' }} onChange={(event) => change({ thanks: event.target.value })} />
        </label>
      </section>
      <section className="assessment-card">
        <h3 style={{ margin: 0 }}>{label('editor.questions')}</h3>
        {state.questions.length === 0 && <div className="assessment-empty-state" role="status">
          <p style={{ margin: 0 }}>{label('editor.empty')}</p>
          <Button type="button" variant="secondary" onClick={() => change({ questions: [...state.questions, newQuestion('stars')] })}>{label('editor.add')}</Button>
        </div>}
        {state.questions.map((question, index) => {
          const number = index + 1;
          return <fieldset key={question.id} style={{ display: 'grid', gap: 8, minWidth: 0 }} data-testid="feedback-question">
            <legend>{label('editor.questionNumber', { number })}</legend>
            <label className="admin-field">{label('editor.questionText')}
              <input value={question.text} maxLength={300} onChange={(event) => setQuestion(index, { ...question, text: event.target.value })} />
            </label>
            <label className="admin-field">{label('editor.questionType')}
              <select value={kindOf(question)}
                onChange={(event) => setQuestion(index, changeKind(question, event.target.value as FeedbackKind))}>
                {feedbackKinds.map((kind) => <option key={kind} value={kind}>{label(`editor.type.${kind}`)}</option>)}
              </select>
            </label>
            <label className="admin-checkbox-field">
              <input type="checkbox" checked={question.required} onChange={(event) => setQuestion(index, { ...question, required: event.target.checked })} />
              {label('editor.questionRequired')}
            </label>
            {question.type === 'choice' && <>
              <label className="admin-checkbox-field">
                <input type="checkbox" checked={question.multiple} onChange={(event) => setQuestion(index, { ...question, multiple: event.target.checked })} />
                {label('editor.multiple')}
              </label>
              {question.options.map((option, at) => <div key={option.id} style={{ display: 'flex', gap: 8, alignItems: 'center', minWidth: 0 }}>
                <input value={option.text} maxLength={200} aria-label={label('editor.option', { number: at + 1 })} style={{ flex: 1, minWidth: 0 }}
                  onChange={(event) => setQuestion(index, { ...question, options: question.options.map((item) => item.id === option.id ? { ...item, text: event.target.value } : item) })} />
                <button type="button" className="admin-btn" style={{ ...touch, minWidth: 44 }} aria-label={label('editor.removeOption', { number: at + 1 })}
                  disabled={question.options.length <= 2}
                  onClick={() => setQuestion(index, { ...question, options: question.options.filter((item) => item.id !== option.id) })}>×</button>
              </div>)}
              <button type="button" className="admin-btn" style={{ ...touch, justifySelf: 'start' }} disabled={question.options.length >= 10}
                onClick={() => setQuestion(index, { ...question, options: [...question.options, { id: newId(), text: '' }] })}>{label('editor.addOption')}</button>
            </>}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" className="admin-btn" style={{ ...touch, minWidth: 44 }} aria-label={label('editor.moveUp', { number })} disabled={index === 0}
                onClick={() => change({ questions: moved(state.questions, index, -1) })}>↑</button>
              <button type="button" className="admin-btn" style={{ ...touch, minWidth: 44 }} aria-label={label('editor.moveDown', { number })} disabled={index === state.questions.length - 1}
                onClick={() => change({ questions: moved(state.questions, index, 1) })}>↓</button>
              <button type="button" className="admin-btn" style={touch} aria-label={label('editor.remove', { number })}
                onClick={() => change({ questions: state.questions.filter((item) => item.id !== question.id) })}>×</button>
            </div>
          </fieldset>;
        })}
        <button type="button" className="admin-btn" style={{ ...touch, justifySelf: 'start' }} disabled={state.questions.length >= 20}
          onClick={() => change({ questions: [...state.questions, newQuestion('stars')] })}>{label('editor.add')}</button>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <Button type="button" style={touch} onClick={() => void save()}>{label('editor.save')}</Button>
          {message && <span role={message.error ? 'alert' : 'status'}>{message.text}</span>}
        </div>
      </section>
    </fieldset>

    <section className="assessment-card" aria-labelledby={`${assessmentId}-templates`}>
      <h3 id={`${assessmentId}-templates`} style={{ margin: 0 }}>{label('templates.title')}</h3>
      <p className="admin-form__hint" style={{ margin: 0 }}>{label('templates.hint')}</p>
      <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 12, minWidth: 0 }}>
        <div>
          <button type="button" className="admin-btn" style={touch} onClick={() => apply(starterForm(t))}>{label('templates.starter')}</button>
        </div>
        {templates.length === 0 && <p>{label('templates.none')}</p>}
        {templates.map((item) => <div key={item.id} style={{ display: 'grid', gap: 8, minWidth: 0 }} data-testid="feedback-template">
          {renaming?.id === item.id ? <div style={{ display: 'grid', gap: 8 }}>
            <label className="admin-field">{label('templates.name')}
              <input value={renaming.name} maxLength={120} onChange={(event) => setRenaming({ ...renaming, name: event.target.value })} />
            </label>
            <label className="admin-field">{label('templates.description')}
              <input value={renaming.description} maxLength={500} onChange={(event) => setRenaming({ ...renaming, description: event.target.value })} />
            </label>
            <div>
              <button type="button" className="admin-btn" style={touch} disabled={!renaming.name.trim()}
                onClick={() => void template(async () => {
                  await apiRequest(`/assessment-feedback-templates/${item.id}`, { method: 'PUT', body: JSON.stringify({ name: renaming.name, description: renaming.description, form: item.form }) });
                  setRenaming(null);
                }, label('templates.saved'))}>{label('editor.save')}</button>
            </div>
          </div> : <div>
            <strong>{item.name}</strong>
            {item.description && <p style={{ margin: 0 }}>{item.description}</p>}
          </div>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="admin-btn" style={touch} aria-label={label('templates.applyNamed', { name: item.name })} onClick={() => apply(item.form)}>{label('templates.apply')}</button>
            <button type="button" className="admin-btn" style={touch} aria-label={label('templates.rename', { name: item.name })}
              onClick={() => setRenaming({ id: item.id, name: item.name, description: item.description })}>✎</button>
            <button type="button" className="admin-btn" style={touch} aria-label={label('templates.update', { name: item.name })}
              onClick={() => { const form = currentForm(); if (form) void template(() => apiRequest(`/assessment-feedback-templates/${item.id}`, { method: 'PUT', body: JSON.stringify({ name: item.name, description: item.description, form }) }), label('templates.saved')); }}>⟳</button>
            <button type="button" className="admin-btn" style={touch} aria-label={label('templates.copy', { name: item.name })}
              onClick={() => void template(() => apiRequest(`/assessment-feedback-templates/${item.id}/copy`, { method: 'POST', body: JSON.stringify({ name: label('templates.copyName', { name: item.name }).slice(0, 120) }) }), label('templates.saved'))}>⧉</button>
            <button type="button" className="admin-btn" style={touch} aria-label={label('templates.delete', { name: item.name })} onClick={() => setDeleting(item)}>×</button>
          </div>
        </div>)}
        <label className="admin-field">{label('templates.name')}
          <input value={templateName} maxLength={120} onChange={(event) => setTemplateName(event.target.value)} />
        </label>
        <label className="admin-field">{label('templates.description')}
          <input value={templateDescription} maxLength={500} onChange={(event) => setTemplateDescription(event.target.value)} />
        </label>
        <div>
          <button type="button" className="admin-btn" style={touch} disabled={!templateName.trim()} onClick={() => {
            const form = currentForm();
            if (form) void template(async () => {
              await apiRequest('/assessment-feedback-templates', { method: 'POST', body: JSON.stringify({ name: templateName, description: templateDescription, form }) });
              setTemplateName(''); setTemplateDescription('');
            }, label('templates.saved'));
          }}>{label('templates.saveAs')}</button>
        </div>
      </fieldset>
    </section>
    <ConfirmDialog open={Boolean(deleting)} danger busy={busy} title={deleting ? label('templates.delete', { name: deleting.name }) : ''} message={deleting?.name ?? ''}
      confirmLabel={t('admin.assessmentBuilder.delete')} cancelLabel={t('admin.checklists.cancel')}
      onCancel={() => setDeleting(null)}
      onConfirm={() => { const target = deleting; setDeleting(null); if (target) void template(() => apiRequest(`/assessment-feedback-templates/${target.id}`, { method: 'DELETE' }), label('templates.deleted')); }} />
  </div>;
}
