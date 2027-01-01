import { plainText } from '@lms/shared/rich-text';
import { ConfirmDialog } from '../../../shared/adminPage.js';
import { ConfirmDialog as RichConfirmDialog } from '../../../shared/ConfirmDialog.js';
import type { BuilderModel } from './useBuilderModel.js';

function LeaveDialog({ m }: { m: BuilderModel }) {
  const { t, leaving, saving } = m;
  const { leave } = leaving;
  return <ConfirmDialog
    open={leave !== null}
    title={t('admin.checklists.leave.title', 'Unsaved changes')}
    message={t('admin.checklists.leave.message', 'The checklist settings have unsaved changes. Save them before leaving?')}
    confirmLabel={t('admin.checklists.leave.save', 'Save')}
    secondaryLabel={t('admin.checklists.leave.discard', 'Don’t save')}
    cancelLabel={t('admin.checklists.leave.stay', 'Stay')}
    onCancel={leaving.stay}
    onSecondary={() => { leaving.stay(); if (leave) leaving.go(leave); }}
    onConfirm={() => {
      leaving.stay();
      void saving.saveSettings('header').then((ok) => { if (ok && leave) leave.proceed(); });
    }}
  />;
}

function FieldDeleteDialog({ m }: { m: BuilderModel }) {
  const { t, context } = m;
  return <ConfirmDialog
    open={context.fieldToDelete !== null}
    title={t('admin.checklists.contextFieldDeleteTitle', 'Delete field')}
    message={t('admin.checklists.contextFieldDeleteConfirm', 'Delete the field "{{name}}"? Sessions assigned from now on will no longer ask for it; sessions already started keep it.', { name: plainText(context.fieldToDelete?.label ?? '') })}
    confirmLabel={t('admin.checklists.delete', 'Delete')}
    cancelLabel={t('admin.checklists.cancel', 'Cancel')}
    variant="danger"
    onConfirm={context.removeAsked}
    onCancel={() => context.setFieldToDelete(null)}
  />;
}

function GroupDeleteDialog({ m }: { m: BuilderModel }) {
  const { t, groupActions } = m;
  const { groupToDelete, deletedCount: count, keepItems } = groupActions;
  const name = plainText(groupToDelete?.title ?? '');
  return <RichConfirmDialog
    open={groupToDelete !== null}
    title={t('admin.checklists.groupDeleteTitle', 'Delete group')}
    message={<>
      <p>{count > 0
        ? t('admin.checklists.groupDeleteConfirm', 'Delete the group "{{name}}" and {{count}} criteria?', { name, count })
        : t('admin.checklists.groupDeleteConfirmEmpty', 'Delete the empty group "{{name}}"?', { name })}</p>
      {count > 0 && (
        <label>
          <input checked={keepItems} onChange={(e) => groupActions.setKeepItems(e.target.checked)} type="checkbox" />
          {' '}{t('admin.checklists.groupDeleteKeepItems', 'Delete only the group, keep the criteria without a group')}
        </label>
      )}
    </>}
    confirmLabel={t('admin.checklists.delete', 'Delete')}
    cancelLabel={t('admin.checklists.cancel', 'Cancel')}
    danger
    onConfirm={groupActions.deleteAskedGroup}
    onCancel={groupActions.cancelDeleteGroup}
  />;
}

export function BuilderDialogs({ m }: { m: BuilderModel }) {
  return <>
    <LeaveDialog m={m} />
    <FieldDeleteDialog m={m} />
    <GroupDeleteDialog m={m} />
  </>;
}
