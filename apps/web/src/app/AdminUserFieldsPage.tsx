import { useCallback, useEffect, useMemo, useState } from 'react';
import { offerUndo } from '../shared/shell/undo.js';
import { useTranslation } from 'react-i18next';

import { AdminPageHeader, AdminPageLayout, ConfirmDialog, type AdminNavItem } from '../shared/adminPage.js';
import { ApiClientError } from '../shared/apiClient.js';
import {
  applyUserFieldTemplate, archiveUserField, createUserField, deleteUserField, listUserFields, reorderUserFields, restoreUserField, updateUserField,
  type UserFieldDefinition, type UserFieldInput,
} from '../shared/api/userFields.js';
import { useToast } from '../shared/learning.js';
import { LineIcon } from '../shared/lineIcons.js';
import { Button, PageState } from '../shared/ui.js';
import { editorFrom, type EditorState } from '../features/user-fields/editorModel.js';
import { FieldExtras } from '../features/user-fields/FieldExtras.js';
import { FieldsTable } from '../features/user-fields/FieldsTable.js';
import { fieldLabel, languageOf } from '../features/user-fields/model.js';
import { NewFieldWindow } from '../features/user-fields/NewFieldWindow.js';
import { UserFieldDialog } from '../features/user-fields/UserFieldDialog.js';

type Pending = { kind: 'archive' | 'delete'; field: UserFieldDefinition } | null;

/** The fields with the archived ones when asked, and the changes of the list itself. */
function useFields(showArchived: boolean) {
  const { t } = useTranslation();
  const toast = useToast();
  const [fields, setFields] = useState<UserFieldDefinition[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      setFields((await listUserFields(showArchived)).items);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, [showArchived]);
  useEffect(() => { void load(); }, [load]);
  const failure = (error: unknown) => (error instanceof ApiClientError && error.message ? error.message : t('userFields.actionFailed'));

  /** Runs a change, says how it went (`null` is silent on success) and reads the list again. */
  async function run(action: () => Promise<unknown>, success: string | null) {
    try {
      await action();
      if (success) toast.show(success);
    } catch (error) {
      toast.show(failure(error), 'error');
    }
    await load();
  }

  return { fields, loadFailed, load, run, failure, toast };
}

/** PR 500 and 28.8: the fields of the organization: the list, the new field, all its settings, order and the archive. */
export function AdminUserFieldsPage() {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n.language);
  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin dashboard'), href: '/admin' },
    { label: t('admin.users.title', 'Users'), href: '/admin/users' },
    { label: t('userFields.title'), href: '/admin/user-fields', isCurrent: true },
  ];
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const { fields, loadFailed, load, run, failure, toast } = useFields(showArchived);

  const takenKeys = useMemo(() => new Set((fields ?? []).map((field) => field.key)), [fields]);
  const active = (fields ?? []).filter((field) => !field.archived);

  async function save(input: UserFieldInput, mode: 'create' | 'edit') {
    setSaving(true);
    setDialogError(null);
    try {
      if (mode === 'create') await createUserField(input);
      else { const { key, type, ...rest } = input; await updateUserField(key!, rest); void type; }
      setEditor(null);
      setCreating(false);
      toast.show(t('userFields.saved'));
      await load();
    } catch (error) {
      setDialogError(error instanceof ApiClientError && error.status === 409 ? t('userFields.conflict') : failure(error));
    } finally {
      setSaving(false);
    }
  }

  async function restoreTemplate() {
    try {
      const added = (await applyUserFieldTemplate()).created.length;
      toast.show(added > 0 ? t('userFields.templateAdded', { count: added }) : t('userFields.templateNothing'));
    } catch (error) {
      toast.show(failure(error), 'error');
    }
    await load();
  }

  async function move(field: UserFieldDefinition, delta: -1 | 1) {
    const keys = active.map((item) => item.key);
    const at = keys.indexOf(field.key);
    const to = at + delta;
    if (at < 0 || to < 0 || to >= keys.length) return;
    [keys[at], keys[to]] = [keys[to]!, keys[at]!];
    await run(() => reorderUserFields(keys), t('userFields.reordered'));
  }

  async function confirm() {
    const current = pending;
    setPending(null);
    if (!current) return;
    if (current.kind === 'archive') await run(async () => { await archiveUserField(current.field.key); offerUndo(t('shell.undo.archived'), async () => { await restoreUserField(current.field.key); await load(); }); }, t('userFields.archivedDone'));
    else await run(() => deleteUserField(current.field.key), t('userFields.deletedDone'));
  }

  return <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={navItems}>
    <AdminPageHeader
      eyebrow={t('org.pos.eyebrow')}
      primary={<Button onClick={() => { setDialogError(null); setCreating(true); }} type="button"><LineIcon name="plus" size={18} />{t('org.fields.add')}</Button>}
      subtitle={t('org.fields.lead')}
      title={t('userFields.title')}
    />
    {fields === null && !loadFailed ? <PageState message={t('userFields.loading')} variant="loading" /> : null}
    {loadFailed ? <PageState title={t('userFields.title')} message={t('userFields.loadError')} variant="error" /> : null}
    {fields !== null ? <div className="og-pos">
      {active.length === 0 ? <p className="og-empty">{t('userFields.empty')}</p> : (
        <FieldsTable
          fields={active}
          language={language}
          onFilter={(field) => { void run(() => updateUserField(field.key, { inFilters: field.inFilters === false }), null); }}
          onOpen={(field) => { setDialogError(null); setEditor(editorFrom(field)); }}
          onRemove={(field) => setPending({ kind: 'archive', field })}
          onRequired={(field) => { void run(() => updateUserField(field.key, { required: !field.required }), null); }}
        />
      )}
      <FieldExtras
        fields={fields}
        language={language}
        onDelete={(field) => setPending({ kind: 'delete', field })}
        onMove={(field, delta) => { void move(field, delta); }}
        onRestore={(field) => { void run(() => restoreUserField(field.key), t('userFields.restoredDone')); }}
        onShowArchived={setShowArchived}
        onTemplate={() => { void restoreTemplate(); }}
        showArchived={showArchived}
      />
    </div> : null}
    {creating ? <NewFieldWindow error={dialogError} language={language} onClose={() => setCreating(false)} onSave={(input) => { void save(input, 'create'); }} saving={saving} takenKeys={takenKeys} /> : null}
    <UserFieldDialog initial={editor} takenKeys={takenKeys} saving={saving} error={dialogError} onSave={(input, mode) => void save(input, mode)} onClose={() => setEditor(null)} />
    <ConfirmDialog open={pending !== null} variant="danger" title={pending?.kind === 'delete' ? t('userFields.deleteTitle') : t('org.fields.removeTitle')}
      message={pending ? t(pending.kind === 'delete' ? 'userFields.deleteWarning' : 'userFields.archiveWarning', { name: fieldLabel(pending.field, language), count: pending.field.valueCount ?? 0 }) : ''}
      confirmLabel={t('userFields.delete')} cancelLabel={t('admin.users.cancel', 'Cancel')} onCancel={() => setPending(null)} onConfirm={() => void confirm()} />
    {toast.node}
  </AdminPageLayout>;
}
