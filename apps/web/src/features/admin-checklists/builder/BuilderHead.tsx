import { plainText } from '@lms/shared/rich-text';
import { ChecklistAccessBadge } from '../../../shared/checklistAccess.js';
import { RichText } from '../../../shared/RichText.js';
import type { ChecklistStatus } from '../../../shared/api/types.js';
import { Badge, Button, type BadgeVariant } from '../../../shared/ui.js';
import { ChecklistMaterialButtons } from '../../studio/ChecklistMaterialButtons.js';
import { ChecklistStudioHead } from '../../studio/ChecklistStudioHead.js';
import type { BuilderModel } from './useBuilderModel.js';

const STATUS_BADGE_VARIANT: Record<ChecklistStatus, BadgeVariant> = { draft: 'draft', published: 'published', archived: 'neutral' };

function HeadStatus({ m }: { m: BuilderModel }) {
  const { checklist, draft, t } = m;
  const { savedAt } = m.saving;
  return <>
    <span className="admin-topbar__eyebrow">{t('admin.checklists.builderEyebrow', 'Observation sheet')}</span><Badge variant={STATUS_BADGE_VARIANT[checklist.status]}>{m.statusLabels[checklist.status]}</Badge>
    <ChecklistAccessBadge checklist={{ accessMode: draft.accessMode, pinned: draft.accessMode === 'free' && draft.pinned }} t={t} />
    {savedAt && <span role="status">{t('admin.checklists.savedAt', 'Saved at {{time}}', { time: savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}</span>}
  </>;
}

/** The materials made from the sheet and «Publish». */
function HeadPublish({ m }: { m: BuilderModel }) {
  const { checklist, items, itemGroups, access, t } = m;
  const empty = items.length === 0;
  return <>
    <ChecklistMaterialButtons checklistId={checklist.id} name={plainText(checklist.title)} disabled={!access.canEdit} groups={itemGroups} items={items} onGroup={(group) => m.setItemGroups((prev) => [...prev, group])} onItem={(item) => m.setItems((prev) => [...prev, item])} />
    {checklist.status !== 'published' && (
      <Button variant="primary" type="button" disabled={empty} aria-describedby={empty ? 'checklist-needs-items' : undefined}
        title={empty ? t('admin.checklists.publishNoItems', 'Add at least one item before publishing.') : undefined} onClick={() => void m.saving.publish(access.canEdit)}>
        {t('admin.checklists.publish', 'Publish')}
      </Button>
    )}
  </>;
}

function HeadMenu({ m }: { m: BuilderModel }) {
  const { t, extras, access, items } = m;
  return <>
    <button onClick={() => extras.setScaleManagerOpen(true)} role="menuitem" type="button">{t('admin.checklists.scaleManager.title', 'Evaluation scales')}</button>
    {access.canManageTemplates && (
      <button disabled={extras.templateState === 'saving' || items.length === 0} onClick={() => void extras.saveAsTemplate()} role="menuitem" type="button">{t('admin.checklists.templates.saveAs', 'Save as template')}</button>
    )}
  </>;
}

export function BuilderHead({ m }: { m: BuilderModel }) {
  const { checklist, items, t } = m;
  return <ChecklistStudioHead id={checklist.id} name={checklist.title} title={<RichText value={checklist.title} />} published={checklist.status === 'published'} onBack={m.leaving.requestBack} onReload={m.onReload}
    status={<HeadStatus m={m} />}
    preview={{ onOpen: () => void m.openPreview(), disabled: items.length === 0, describedBy: items.length === 0 ? 'checklist-needs-items' : undefined }}
    publish={<HeadPublish m={m} />}
    menuLabel={t('admin.checklists.sessions.more', 'More actions')} menu={<HeadMenu m={m} />} />;
}
