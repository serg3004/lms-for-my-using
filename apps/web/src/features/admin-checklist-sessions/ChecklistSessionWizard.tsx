import type { TFunction } from 'i18next';
import { InlineFeedback, WizardDialog, type WizardStep } from '../../shared/ui.js';
import { useWorkplaceChecksOn, WorkplaceChecksOffNotice } from '../../shared/WorkplaceChecksOff.js';
import { SessionImportReport } from './SessionEmployeeImport.js';
import { ChecklistStep } from './wizard/ChecklistStep.js';
import { ConfirmStep } from './wizard/ConfirmStep.js';
import { ParticipantsStep } from './wizard/ParticipantsStep.js';
import { ScheduleStep } from './wizard/ScheduleStep.js';
import { useSessionWizard, type SessionWizard, type WizardProps } from './wizard/useSessionWizard.js';

const steps = (t: TFunction): WizardStep[] => [
  { key: 'participants', label: t('admin.checklists.sessions.wizard.steps.participants', 'Participants') },
  { key: 'checklist', label: t('admin.checklists.sessions.wizard.steps.checklist', 'Checklist') },
  { key: 'schedule', label: t('admin.checklists.sessions.wizard.steps.schedule', 'Time and place') },
  { key: 'confirm', label: t('admin.checklists.sessions.wizard.steps.confirm', 'Confirm') },
];

const STEPS = [ParticipantsStep, ChecklistStep, ScheduleStep, ConfirmStep];

function nextLabel(w: SessionWizard, t: TFunction) {
  if (w.result) return t('admin.checklists.sessions.wizard.close', 'Close');
  return w.step === 3 ? t('admin.checklists.sessions.wizard.create', 'Create') : t('admin.checklists.sessions.wizard.next', 'Next');
}

/** What was created, skipped and failed. */
function Outcome({ w, t }: { w: SessionWizard; t: TFunction }) {
  return <InlineFeedback tone="success" title={w.importMode ? t('sessionImport.done') : t('admin.checklists.sessions.wizard.doneTitle', 'Sessions created')}>
    {t('admin.checklists.sessions.wizard.doneSummary', '{{created}} created, {{skipped}} skipped, {{failed}} failed.', w.result!)}
    {w.importedRows && <SessionImportReport rows={w.importedRows} t={t} />}
  </InlineFeedback>;
}

export function ChecklistSessionWizard(props: WizardProps) {
  const { open, t } = props;
  const w = useSessionWizard(props);
  const Step = STEPS[w.step]!;
  const switchedOn = useWorkplaceChecksOn();
  return (
    <WizardDialog
      busy={w.busy}
      cancelLabel={t('admin.checklists.sessions.wizard.cancel', 'Cancel')}
      backLabel={t('admin.checklists.sessions.wizard.back', 'Back')}
      currentStep={w.step}
      nextDisabled={w.nextDisabled || (!switchedOn && !w.result)}
      nextLabel={nextLabel(w, t)}
      onBack={w.back}
      onClose={w.close}
      onNext={w.next}
      open={open}
      steps={steps(t)}
      title={w.importMode ? t('sessionImport.title') : t('admin.checklists.sessions.wizard.title', 'New session')}
    >
      <WorkplaceChecksOffNotice />
      {w.result ? <Outcome w={w} t={t} /> : <Step w={w} t={t} />}
    </WizardDialog>
  );
}
