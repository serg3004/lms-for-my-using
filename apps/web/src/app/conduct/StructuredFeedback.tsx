import { useEffect, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import type { Appearance } from '@lms/shared/checklist-appearance';
import { isEmptyBlockStyle, resolveBlockStyle } from '@lms/shared/checklist-appearance';
import { isCustomFeedback, readFeedbackAnswers } from '@lms/shared/checklist-feedback';
import { FeedbackFields, type FeedbackDraft, type FeedbackVoice } from '../../features/checklist-conduct/ChecklistConductFields.js';
import { localizeChecklistScaleError } from '../../features/checklist-conduct/checklistCompletion.js';
import { submitChecklistSessionFeedback } from '../../shared/api/checklistSessions.js';
import type { ChecklistSession, ChecklistSessionSummary } from '../../shared/api/types.js';
import { AppearanceBlock } from '../../shared/AppearanceBlock.js';
import { RichText } from '../../shared/RichText.js';
import { Button } from '../../shared/ui.js';
import { COLORS } from './colors.js';
import { runMutation } from './conductModel.js';

type Props = {
  appearance?: Appearance | null;
  dictation?: boolean;
  voice?: FeedbackVoice;
  session: ChecklistSessionSummary;
  busy: boolean;
  draft: FeedbackDraft;
  onDraftChange: (draft: FeedbackDraft) => void;
  onBusyChange: (busy: boolean) => void;
  // The feedback endpoint returns the bare ChecklistSession row (no joined checklist/learner/
  // observer/result) -- merging those projected fields back in is the caller's job.
  onSaved: (session: ChecklistSession) => void;
  onConflict: () => void;
  t: TFunction;
};

function isChanged(session: ChecklistSessionSummary, draft: FeedbackDraft) {
  if (isCustomFeedback(session.feedback?.layout)) return JSON.stringify(draft.answers ?? {}) !== JSON.stringify(readFeedbackAnswers(session));
  return draft.strengths !== (session.strengths ?? '') || draft.developmentAreas !== (session.developmentAreas ?? '') || draft.nextSteps !== (session.nextSteps ?? '');
}

/** Saving the feedback; a form built by the author also saves itself a moment after a change. */
function useFeedbackSave({ session, draft, busy, onBusyChange, onSaved, onConflict, t }: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { onBusyChange(saving); }, [saving, onBusyChange]);
  const custom = isCustomFeedback(session.feedback?.layout);
  const dirty = isChanged(session, draft);
  const automaticAttempt = useRef('');
  const saveRef = useRef<() => Promise<void>>(() => Promise.resolve());
  useEffect(() => {
    const signature = JSON.stringify([session.version, draft.answers]);
    if (!custom || !dirty || busy || saving || signature === automaticAttempt.current) return;
    const timer = window.setTimeout(() => { automaticAttempt.current = signature; void saveRef.current(); }, 800);
    return () => clearTimeout(timer);
  }, [custom, dirty, busy, saving, session.version, draft.answers]);
  async function save() {
    const { strengths, developmentAreas, nextSteps } = draft;
    await runMutation(
      async () => {
        const updated = await submitChecklistSessionFeedback(session.id, custom ? { answers: draft.answers ?? {}, version: session.version } : { strengths, developmentAreas, nextSteps, version: session.version });
        onSaved(updated);
      },
      { setBusy: setSaving, setError: (message) => setError(localizeChecklistScaleError(message, t)), onConflict, fallbackMessage: t('checklistSessions.conduct.saveError', 'Unable to save.') },
    );
  }
  saveRef.current = save;
  return { saving, error, dirty, save };
}

export function StructuredFeedback(props: Props) {
  const { appearance, session, busy, draft, onDraftChange, dictation = false, voice, t } = props;
  const { saving, error, dirty, save } = useFeedbackSave(props);
  return (
    <AppearanceBlock appearance={appearance} kind="feedback" style={{ marginTop: 20 }}>
    <div style={isEmptyBlockStyle(resolveBlockStyle(appearance, 'feedback')) ? { marginTop: 20 } : undefined}>
      <h3 style={{ fontSize: 14, color: COLORS.text, margin: '0 0 10px' }}><RichText value={session.feedback?.layout.title || t('checklistSessions.conduct.feedbackTitle', 'Structured feedback')} /></h3>
      {error && (
        <p role="alert" style={{ color: 'var(--color-danger)', fontSize: 12.5 }}>
          {error}
        </p>
      )}
      <div style={{ display: 'grid', gap: 10 }}>
        <FeedbackFields config={session.feedback} draft={draft} disabled={busy || saving} dictation={dictation} voice={voice} onDraftChange={onDraftChange} t={t} />
        <Button type="button" size="sm" disabled={busy || saving || !dirty} onClick={() => void save()} style={{ minHeight: 44 }}>
          {t('checklistSessions.conduct.saveFeedback', 'Save feedback')}
        </Button>
      </div>
    </div>
    </AppearanceBlock>
  );
}
