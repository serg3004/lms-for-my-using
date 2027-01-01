import { useEffect, useState } from 'react';
import type { TFunction } from 'i18next';
import type { ChecklistInstanceSummary, ChecklistItemResultSummary, ChecklistItemSummary } from '../../shared/api/types.js';
import { checklistResultToAnswer, localizeChecklistScaleError } from '../../features/checklist-conduct/checklistCompletion.js';
import { isNoteRequired, pendingAnswer } from '../../features/checklist-conduct/checklistItemNote.js';
import { answerItem, clearAnswer, skipItem } from '../../shared/offline/checklistOffline.js';
import { runMutation } from './conductModel.js';

type Answer = { checked?: boolean; scaleLevel?: number };

type Args = {
  instanceId: string;
  item: ChecklistItemSummary;
  result: ChecklistItemResultSummary | undefined;
  comment: string;
  hasVoice: boolean;
  scoringMode: string;
  onSaved: (instance: ChecklistInstanceSummary) => void;
  onBusyChange: (busy: boolean) => void;
  onConflict: () => void;
  t: TFunction;
};

/** Saving one criterion: its answer, the explanation, clearing and skipping. */
export function useCriterionAnswer({ instanceId, item, result, comment, hasVoice, scoringMode, onSaved, onBusyChange, onConflict, t }: Args) {
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);
  const [held, setHeld] = useState<Answer | null>(null);
  const hasScale = item.answerKind !== 'number' && (Boolean(item.scale) || scoringMode === 'scale');
  const noteRequired = isNoteRequired(item, held ? pendingAnswer(held) : checklistResultToAnswer(result), hasScale);
  // Combines this card's own save state with the photo upload's (tracked separately, since it
  // doesn't go through run()) so the parent stepper can block navigation during either -- see
  // CriterionStepper's cardBusy comment for why that matters.
  const busy = saving || uploading;
  useEffect(() => {
    onBusyChange(busy);
  }, [busy, onBusyChange]);
  async function run(fn: () => Promise<ChecklistInstanceSummary>) {
    await runMutation(
      async () => { onSaved(await fn()); },
      { setBusy: setSaving, setError: (message) => setError(localizeChecklistScaleError(message, t)), onConflict, fallbackMessage: t('checklistSessions.conduct.saveError', 'Unable to save.') },
    );
  }
  return {
    busy, saving, setUploading, error, setError, cleared, held, noteRequired,
    clear() {
      setHeld(null);
      setCleared(true);
      void run(() => clearAnswer(instanceId, item.id));
    },
    /** An answer that needs an explanation waits until the explanation is filled. */
    choose(input: Answer) {
      setCleared(false);
      if (isNoteRequired(item, pendingAnswer(input), hasScale) && !comment.trim() && !hasVoice) {
        setHeld(input);
        return;
      }
      setHeld(null);
      void run(() => answerItem(instanceId, item.id, comment !== (result?.comment ?? '') ? { ...input, comment } : input));
    },
    saveNote() {
      setHeld(null);
      void run(() => answerItem(instanceId, item.id, held ? { ...held, comment } : { comment }));
    },
    skip: () => void run(() => skipItem(instanceId, item.id, {})),
  };
}
