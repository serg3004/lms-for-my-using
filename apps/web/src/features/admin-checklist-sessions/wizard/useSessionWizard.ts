import { useState } from 'react';
import type { TFunction } from 'i18next';
import type { SessionImportRow } from '../../../shared/api/checklistSessions.js';
import { apiErrorText } from '../../../shared/apiValidationMessage.js';
import type { ChecklistSessionParticipant } from '../../../shared/api/types.js';
import { canProceedFromChecklistStep, canProceedFromParticipantsStep } from '../domain.js';
import { sessionImportError } from '../SessionEmployeeImport.js';
import { createSessions, type Created } from './createSessions.js';
import { useChecklistChoice } from './useChecklistChoice.js';
import { useLearnerPicker } from './useLearnerPicker.js';
import { useObserverPicker } from './useObserverPicker.js';
import { useScheduleForm } from './useScheduleForm.js';
import { useSessionImport } from './useSessionImport.js';

export type WizardProps = {
  open: boolean;
  importMode?: boolean;
  fixedObserver?: ChecklistSessionParticipant;
  /** PR 334: preselects one participant (the manager dashboard's «Запланировать» quick action). */
  initialLearner?: ChecklistSessionParticipant | null;
  onClose: () => void;
  onCreated: () => void;
  t: TFunction;
};

// ChecklistSessionWizard.spec.tsx sets states by the order of useState calls: keep the order of the hooks below.
function useWizardParts({ open, importMode = false, fixedObserver, initialLearner, t }: WizardProps) {
  const [step, setStep] = useState(0);
  const learners = useLearnerPicker(open, step, initialLearner);
  const observer = useObserverPicker(open, step, fixedObserver);
  const checklist = useChecklistChoice(open, step);
  const schedule = useScheduleForm([...learners.selected.keys()]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<Created | null>(null);
  const [importedRows, setImportedRows] = useState<SessionImportRow[] | null>(null);
  const file = useSessionImport({ importMode, observerId: observer.selected?.id, setSelected: learners.setSelected, t });
  return { step, setStep, importMode, learners, observer, checklist, schedule, file, submitting, setSubmitting, submitError, setSubmitError, result, setResult, importedRows, setImportedRows };
}

type Parts = ReturnType<typeof useWizardParts>;

/** Whether «Next» may leave the current step. */
function canProceed({ step, learners, observer, checklist, schedule }: Parts) {
  if (step === 0) return canProceedFromParticipantsStep([...learners.selected.keys()], observer.selected?.id ?? '');
  if (step === 1) return canProceedFromChecklistStep(checklist.selectedId);
  return schedule.valid;
}

async function submit(parts: Parts, { onCreated, t }: WizardProps) {
  const { importMode, learners, observer, checklist, schedule, file } = parts;
  if (!observer.selected || learners.selected.size === 0 || !schedule.valid) return;
  parts.setSubmitting(true);
  parts.setSubmitError(null);
  try {
    const { counts, rows } = await createSessions({
      checklistId: checklist.selectedId, observerId: observer.selected.id, learnerIds: [...learners.selected.keys()], schedule,
      file: importMode ? file.file : null, operationId: file.operationId,
    });
    parts.setImportedRows(rows);
    parts.setResult(counts);
    onCreated();
  } catch (error) {
    parts.setSubmitError(importMode ? sessionImportError(error, t) : apiErrorText(error, t('admin.checklists.sessions.wizard.submitError', 'Unable to create sessions.')));
  } finally {
    parts.setSubmitting(false);
  }
}

/** The state of the «New session» wizard and what its buttons do. */
export function useSessionWizard(props: WizardProps) {
  const parts = useWizardParts(props);
  const { step, setStep, learners, observer, checklist, schedule, file, submitting, result } = parts;
  function close() {
    if (submitting || file.busy) return;
    setStep(0);
    file.reset(); learners.reset(); observer.reset(); checklist.reset(); schedule.reset();
    parts.setImportedRows(null); parts.setSubmitting(false); parts.setSubmitError(null); parts.setResult(null);
    props.onClose();
  }
  return {
    ...parts,
    busy: submitting || file.busy,
    nextDisabled: result ? false : !canProceed(parts),
    close,
    back: result ? close : () => setStep((s) => Math.max(0, s - 1)),
    next() {
      if (result) close();
      else if (step === 3) void submit(parts, props);
      else if (canProceed(parts)) setStep(step + 1);
    },
    // The observer can't also be one of this batch's employees: picking them drops them from the selection.
    selectObserver(participant: ChecklistSessionParticipant) {
      observer.setSelection(participant);
      learners.drop(participant.id);
    },
  };
}

export type SessionWizard = ReturnType<typeof useSessionWizard>;
