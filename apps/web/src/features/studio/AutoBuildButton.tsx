import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { referenceFor } from '../../app/materialProjects/createProjectObject.js';
import { createChecklistItem, createChecklistItemGroup } from '../../shared/api/checklists.js';
import { useSession } from '../../shared/session.js';
import { usePageActions } from '../../shared/shell/pageActions.js';
import { Dialog } from '../../shared/ui.js';
import type { EditorChapter } from '../longread-editor/model.js';
import { checklistFrom, testFrom } from './autoBuild.js';
import { appendChecklist, type ChecklistMaterial, type TestMaterial } from './material.js';

/** «Auto build»: one longread becomes a draft test or a draft checklist, which opens in its editor. */
export function AutoBuildButton({ title, chapters }: { title: string; chapters: readonly EditorChapter[] }) {
  const { t } = useTranslation();
  const titleId = useId();
  const navigate = useNavigate();
  const { currentUser } = useSession();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  usePageActions([{ key: 'auto', label: t('studio.auto.open'), run: () => setOpen(true) }]);
  const quiz = open ? testFrom(chapters, (sentence) => t('studio.auto.gap', { sentence, interpolation: { escapeValue: false } })) : null;
  const sheet = open ? checklistFrom(chapters) : null;

  async function build(make: (organizationId: string) => Promise<void>) {
    setBusy(true);
    setFailed(false);
    try { await make(currentUser!.organizationId); } catch { setFailed(true); } finally { setBusy(false); }
  }
  const toTest = (material: TestMaterial) => build(async (organizationId) => {
    const { refId } = await referenceFor('test', organizationId, `${t('shell.entry.test')}: ${title}`.slice(0, 200));
    navigate(`/admin/assessments/${refId}/edit`, { state: { material } });
  });
  const toSheet = (material: ChecklistMaterial) => build(async (organizationId) => {
    const { refId } = await referenceFor('checklist', organizationId, `${t('shell.entry.checklist')}: ${title}`.slice(0, 200));
    await appendChecklist(refId!, material, { group: createChecklistItemGroup, item: createChecklistItem });
    navigate(`/admin/checklists?checklistId=${refId}`);
  });

  return <>
    <button className="admin-btn admin-btn--secondary" type="button" aria-haspopup="dialog" onClick={() => { setFailed(false); setOpen(true); }}>{t('studio.auto.open')}</button>
    {open && <Dialog className="studio-material" labelledBy={titleId} onClose={() => setOpen(false)} open>
      <h2 id={titleId}>{t('studio.auto.open')}</h2>
      <p>{t('studio.auto.hint')}</p>
      <ul className="studio-templates">
        <li><button type="button" disabled={busy || !quiz} onClick={() => void toTest(quiz!)}><strong>{t('studio.auto.test')}</strong><small>{quiz ? t('studio.material.count', { count: quiz.questions.length }) : t('studio.auto.noTest')}</small></button></li>
        <li><button type="button" disabled={busy || !sheet} onClick={() => void toSheet(sheet!)}><strong>{t('studio.auto.checklist')}</strong><small>{sheet ? t('studio.material.count', { count: sheet.sections.reduce((sum, section) => sum + section.items.length, 0) }) : t('studio.auto.noChecklist')}</small></button></li>
      </ul>
      {failed && <p role="alert">{t('studio.material.failed')}</p>}
      <button className="admin-btn admin-btn--secondary" type="button" onClick={() => setOpen(false)}>{t('longread.close')}</button>
    </Dialog>}
  </>;
}
