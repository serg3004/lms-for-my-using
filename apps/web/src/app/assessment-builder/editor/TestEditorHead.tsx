import { useTranslation } from 'react-i18next';
import { AssessmentStudioHead } from '../../../features/studio/AssessmentStudioHead.js';
import { TestMaterialButtons } from '../../../features/studio/TestMaterialButtons.js';
import { Badge, Button, Menu } from '../../../shared/ui.js';
import { EditorPresence } from '../EditorPresence.js';
import { tabs, type TestEditorModel } from './useTestEditor.js';

/** The buttons of a saved test: pictures and files, publishing and the rare actions. */
function SavedActions({ m }: { m: TestEditorModel }) {
  const { t } = useTranslation();
  const { busy, copying, status, dirty } = m;
  const working = busy || copying;
  return <><TestMaterialButtons name={m.form.title} hidden={m.tab === 'preview'} busy={busy} questions={m.questions} onChange={m.setQuestions} />
    <Button variant="primary" type="button" disabled={working || (status === 'published' && !dirty && !m.unpublished)}
      onClick={() => void m.requestSave('publish')}>{t('admin.assessmentBuilder.publish')}</Button>
    {/* PR 619: rare actions live in one menu. */}
    <Menu label={m.label('more')} align="end">
      <button type="button" role="menuitem" disabled={dirty || working} onClick={() => void m.copy()}>{t('admin.checklists.copy')}</button>
      {status !== 'archived' && <button type="button" role="menuitem" disabled={working}
        onClick={() => void m.requestSave('archive')}>{t('admin.checklists.action.archive')}</button>}
    </Menu>
  </>;
}

function StatusBadges({ m }: { m: TestEditorModel }) {
  const { t } = useTranslation();
  const { status } = m;
  return <>
    <Badge variant={status === 'published' ? 'published' : status === 'draft' ? 'draft' : 'neutral'}>{t(`admin.assessmentBuilder.status.${status}`)}</Badge>
    {m.unpublished && <Badge variant="draft">{m.label('unpublished')}</Badge>}
  </>;
}

export function TestEditorHead({ m }: { m: TestEditorModel }) {
  const { t } = useTranslation();
  const { initial } = m;
  return <>
    <AssessmentStudioHead id={initial?.assessment.id ?? null} listLink={m.listLink} busy={m.busy || m.copying} onPreview={() => m.startPreview(0)} previewing={m.tab === 'preview'} onEdit={() => m.setTab('questions')}
      title={m.form.title.trim() || t(initial ? 'admin.assessmentBuilder.editTitle' : 'admin.assessmentBuilder.createTitle')}
      onDraft={m.status !== 'draft' ? () => void m.requestSave('draft') : undefined}
      status={<StatusBadges m={m} />}
      actions={<>
        {!initial && <Button variant="primary" type="submit" form="assessment-editor-create">{t('admin.assessmentBuilder.create')}</Button>}
        {initial && <SavedActions m={m} />}
      </>} />
    {initial && <EditorPresence assessmentId={initial.assessment.id} />}
    <nav className="admin-builder-tabbar__actions" aria-label={t('admin.assessmentBuilder.editTitle')}>
      {tabs.filter((item) => (initial || item === 'main' || item === 'settings' || item === 'screens') && !(m.survey && item === 'feedback')).map((item) =>
        <Button key={item} type="button" aria-pressed={m.tab === item} variant={m.tab === item ? 'primary' : 'secondary'}
          onClick={() => m.setTab(item)}>{m.label(item)}</Button>)}
    </nav>
  </>;
}
