import type { TFunction } from 'i18next';
import { SessionEmployeeImport } from '../SessionEmployeeImport.js';
import { LearnerPicker } from './LearnerPicker.js';
import { ObserverPicker } from './ObserverPicker.js';
import type { SessionWizard } from './useSessionWizard.js';

export function ParticipantsStep({ w, t }: { w: SessionWizard; t: TFunction }) {
  const { file } = w;
  return <div>
    <h3>{t('admin.checklists.sessions.wizard.observerLabel', 'Observer')}</h3>
    <ObserverPicker w={w} t={t} />
    <h3>{t('admin.checklists.sessions.wizard.learnersLabel', 'Employees')}</h3>
    {w.importMode
      ? <SessionEmployeeImport file={file.file} busy={file.busy} error={file.error} rows={file.rows} onFile={file.choose} onPreview={() => void file.previewFile()} t={t} />
      : <LearnerPicker w={w} t={t} />}
  </div>;
}
