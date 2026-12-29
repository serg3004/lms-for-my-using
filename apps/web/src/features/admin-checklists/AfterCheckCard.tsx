import { useTranslation } from 'react-i18next';

import { ScheduleCard } from '../checklist-schedule/ScheduleCard.js';
import { TaskSettings } from '../checklist-tasks/TaskSettings.js';
import { SheetLesson } from '../remediation/SheetLesson.js';
import type { TaskForm } from '../checklist-tasks/taskForm.js';
import { ChecklistCheckboxOption } from './ChecklistHelpTip.js';
import { ChecklistSettingsForm } from './ChecklistSettingsForm.js';

type Props = {
  checklistId: string;
  status: string;
  roles: string[] | undefined;
  disabled: boolean;
  signatureRequired: boolean;
  onSignature: (value: boolean) => void;
  tasks: TaskForm;
  onTasks: (value: TaskForm) => void;
};

/** One card for what closes a check and what follows it: the signature, the tasks and lessons for findings, the repeat. */
export function AfterCheckCard({ checklistId, status, roles, disabled, signatureRequired, onSignature, tasks, onTasks }: Props) {
  const { t } = useTranslation();
  return <ChecklistSettingsForm>
    <h3>{t('checklists.afterCheck.title')}</h3>
    <ChecklistCheckboxOption label={t('checklists.sign.setting')} hint={t('checklists.sign.settingHint')} checked={signatureRequired} disabled={disabled} onChange={onSignature} />
    <TaskSettings value={tasks} disabled={disabled} onChange={onTasks} />
    <SheetLesson value={tasks} disabled={disabled} onChange={onTasks} />
    <ScheduleCard checklistId={checklistId} status={status} roles={roles} />
  </ChecklistSettingsForm>;
}
