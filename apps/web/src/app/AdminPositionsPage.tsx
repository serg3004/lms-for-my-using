import { type FormEvent, useState } from 'react';
import { offerUndo } from '../shared/shell/undo.js';
import { RichTextField } from '../shared/RichTextField.js';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { ApiClientError } from '../shared/apiClient.js';
import {
  archivePosition,
  createPosition,
  listPositions,
  restorePosition,
  updatePosition,
  type Position,
  type PositionStatus,
} from '../shared/api/positions.js';
import { useSession } from '../shared/session.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { AdminPageLayout, AdminSectionCard, FormField, OrgStructurePageHeader, type AdminNavItem } from '../shared/adminPage.js';
import { clearFieldError, hasValidationErrors, type FormValidationErrors } from '../shared/formValidation.js';
import { FilterField, FormActions, ModalDialog, renderLoadGate } from '../shared/listPage.js';
import { Badge, Button, DataTable, EmptyState, Pagination, Toolbar, type Column } from '../shared/ui.js';
import { useUrlPage, useUrlState } from '../shared/urlState.js';

const PAGE_SIZE = 20;

type PositionForm = { code: string; title: string; description: string };
type FormErrors = FormValidationErrors<'code' | 'title'>;
type SaveState = { status: 'idle' | 'saving' | 'error'; message?: string };

const EMPTY_FORM: PositionForm = { code: '', title: '', description: '' };

function toEditForm(position: Position): PositionForm {
  return { code: position.code, title: position.title, description: position.description ?? '' };
}

function validate(form: PositionForm, t: TFunction): FormErrors {
  const errors: FormErrors = {};
  if (!form.code.trim()) errors.code = t('admin.positions.codeRequired', 'Code is required.');
  if (!form.title.trim()) errors.title = t('admin.positions.titleRequired', 'Title is required.');
  return errors;
}

function saveErrorMessage(error: unknown, t: TFunction): string {
  return error instanceof ApiClientError && error.status === 409
    ? t('admin.positions.codeExists', 'A position with this code already exists.')
    : t('admin.positions.saveError', 'Unable to save the position.');
}

/** The fields, errors and save state of one window (create or edit). */
function useWindowForm() {
  const [form, setForm] = useState<PositionForm>(EMPTY_FORM);
  const [errors, setErrors] = useState<FormErrors>({});
  const [state, setState] = useState<SaveState>({ status: 'idle' });
  const reset = (next: PositionForm) => { setForm(next); setErrors({}); setState({ status: 'idle' }); };
  const change = (field: 'code' | 'title', value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => clearFieldError(prev, field));
  };
  return { form, errors, state, setErrors, setState, reset, change, setDescription: (description: string) => setForm((prev) => ({ ...prev, description })) };
}

type WindowForm = ReturnType<typeof useWindowForm>;

function PositionFormFields({ idPrefix, fields }: { idPrefix: string; fields: WindowForm }) {
  const { t } = useTranslation();
  const { form, errors, change } = fields;
  return (
    <>
      <FormField id={`${idPrefix}-code`} label={t('admin.positions.fieldCode', 'Code')} required error={errors.code}>
        <input id={`${idPrefix}-code`} value={form.code} maxLength={60} aria-invalid={Boolean(errors.code)} onChange={(e) => change('code', e.target.value)} />
      </FormField>
      <FormField id={`${idPrefix}-title`} label={t('admin.positions.fieldTitle', 'Title')} required error={errors.title}>
        <input id={`${idPrefix}-title`} value={form.title} maxLength={160} aria-invalid={Boolean(errors.title)} onChange={(e) => change('title', e.target.value)} />
      </FormField>
      <RichTextField id={`${idPrefix}-description`} label={t('admin.positions.fieldDescription', 'Description')} value={form.description} maxLength={1000} onChange={fields.setDescription} />
      {fields.state.status === 'error' ? <p className="admin-form__error" role="alert">{fields.state.message}</p> : null}
    </>
  );
}

function PositionDialog({ open, title, idPrefix, fields, submitLabel, onSubmit, onClose }: {
  open: boolean;
  title: string;
  idPrefix: string;
  fields: WindowForm;
  submitLabel: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ModalDialog open={open} onClose={onClose} title={title} closeLabel={t('admin.positions.close', 'Close')}>
      <form className="admin-form" onSubmit={onSubmit}>
        <PositionFormFields idPrefix={idPrefix} fields={fields} />
        <FormActions
          cancelLabel={t('admin.positions.cancel', 'Cancel')}
          submitLabel={submitLabel}
          savingLabel={t('admin.positions.saving', 'Saving...')}
          saving={fields.state.status === 'saving'}
          onCancel={onClose}
        />
      </form>
    </ModalDialog>
  );
}

export function AdminPositionsPage() {
  const { t } = useTranslation();
  const { currentUser } = useSession();

  const [page, setPage] = useUrlPage();
  const [search, setSearch] = useUrlState('q', '');
  const [status, setStatus] = useUrlState<PositionStatus | ''>('status', '');

  const [showCreate, setShowCreate] = useState(false);
  const createWindow = useWindowForm();
  const [editPosition, setEditPosition] = useState<Position | null>(null);
  const editWindow = useWindowForm();

  const { state: loadState, reload: load } = useAsyncData(
    () => listPositions({ page, pageSize: PAGE_SIZE, search: search.trim() || undefined, status: status || undefined }),
    [page, search, status],
    {
      unauthenticated: t('admin.positions.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.positions.loadError', 'Unable to load positions.'),
    },
  );

  function openCreateDialog() {
    createWindow.reset(EMPTY_FORM);
    setShowCreate(true);
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loadState.status !== 'loaded' || !currentUser) return;

    const errors = validate(createWindow.form, t);
    if (hasValidationErrors(errors)) { createWindow.setErrors(errors); return; }
    createWindow.setErrors({});
    createWindow.setState({ status: 'saving' });

    try {
      const { code, title, description } = createWindow.form;
      await createPosition({ organizationId: currentUser.organizationId, code: code.trim(), title: title.trim(), description: description.trim() || undefined });
      setShowCreate(false);
      await load();
    } catch (error) {
      createWindow.setState({ status: 'error', message: saveErrorMessage(error, t) });
    }
  }

  function openEditDialog(position: Position) {
    editWindow.reset(toEditForm(position));
    setEditPosition(position);
  }

  async function handleUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editPosition) return;

    const errors = validate(editWindow.form, t);
    if (hasValidationErrors(errors)) { editWindow.setErrors(errors); return; }
    editWindow.setErrors({});
    editWindow.setState({ status: 'saving' });

    try {
      const { code, title, description } = editWindow.form;
      await updatePosition(editPosition.id, { code: code.trim(), title: title.trim(), description: description.trim() || null });
      setEditPosition(null);
      await load();
    } catch (error) {
      editWindow.setState({ status: 'error', message: saveErrorMessage(error, t) });
    }
  }

  async function handleArchive(position: Position) {
    await archivePosition(position.id);
    offerUndo(t('shell.undo.archived'), async () => { await restorePosition(position.id); await load(); });
    await load();
  }

  async function handleRestore(position: Position) {
    await restorePosition(position.id);
    await load();
  }

  if (loadState.status !== 'loaded') {
    return renderLoadGate(loadState, t, { title: t('admin.positions.title', 'Positions'), loadingMessage: t('admin.positions.loading', 'Loading positions...') });
  }

  const { items, total } = loadState.data;
  const navItems: AdminNavItem[] = [{ label: t('admin.positions.title', 'Positions'), href: '/admin/positions', isCurrent: true }];
  const smallButton = 'admin-btn admin-btn--sm admin-btn--secondary';

  const columns: Column<Position>[] = [
    { key: 'title', label: t('admin.positions.colTitle', 'Title'), priority: 'primary', render: (p) => <strong>{p.title}</strong> },
    { key: 'code', label: t('admin.positions.colCode', 'Code'), priority: 'secondary', render: (p) => <code className="admin-code">{p.code}</code> },
    {
      key: 'status',
      priority: 'primary',
      label: t('admin.positions.colStatus', 'Status'),
      render: (p) => p.status === 'archived'
        ? <Badge variant="neutral">{t('admin.positions.statusArchived', 'Archived')}</Badge>
        : <Badge variant="accent">{t('admin.positions.statusActive', 'Active')}</Badge>,
    },
    {
      key: 'actions',
      priority: 'secondary',
      label: '',
      render: (p) => (
        <span className="admin-table-actions">
          <button className={smallButton} type="button" onClick={() => openEditDialog(p)}>{t('admin.positions.edit', 'Edit')}</button>
          {p.status === 'active' ? (
            <button className={smallButton} type="button" onClick={() => void handleArchive(p)}>{t('admin.positions.archive', 'Archive')}</button>
          ) : (
            <button className={smallButton} type="button" onClick={() => void handleRestore(p)}>{t('admin.positions.restore', 'Restore')}</button>
          )}
        </span>
      ),
    },
  ];

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={navItems}>
      <OrgStructurePageHeader current="positions" />

      <AdminSectionCard
        title={t('admin.positions.cardTitle', 'Position catalog')}
        subtitle={t('admin.positions.cardSubtitle', 'One source of positions for every department')}
        action={<Button variant="primary" type="button" onClick={openCreateDialog}>+ {t('admin.positions.add', 'Add position')}</Button>}
        toolbar={
          <Toolbar
            left={
              <>
                <FilterField label={t('admin.positions.searchLabel', 'Search')}>
                  <input
                    type="search"
                    value={search}
                    placeholder={t('admin.positions.searchPlaceholder', 'Search by code or title…')}
                    onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  />
                </FilterField>
                <FilterField label={t('admin.positions.statusLabel', 'Status')}>
                  <select value={status} onChange={(e) => { setStatus(e.target.value as PositionStatus | ''); setPage(1); }}>
                    <option value="">{t('admin.positions.statusAll', 'All statuses')}</option>
                    <option value="active">{t('admin.positions.statusActive', 'Active')}</option>
                    <option value="archived">{t('admin.positions.statusArchived', 'Archived')}</option>
                  </select>
                </FilterField>
              </>
            }
          />
        }
      >
        {items.length === 0 ? (
          <EmptyState message={t('admin.positions.empty', 'No positions found.')} />
        ) : (
          <DataTable<Position>
            label={t('admin.positions.title', 'Positions')}
            columns={columns}
            rows={items}
            keyExtractor={(p) => p.id}
            responsiveDetails={{ label: t('courses.details'), expandLabel: (p) => `${t('courses.details')}: ${p.title}`, collapseLabel: (p) => `${t('courses.details')}: ${p.title}` }}
            emptyMessage={t('admin.positions.empty', 'No positions found.')}
          />
        )}
      </AdminSectionCard>

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPage={setPage} />

      <PositionDialog open={showCreate} title={t('admin.positions.createDialogTitle', 'Add position')} idPrefix="position-create" fields={createWindow}
        submitLabel={t('admin.positions.create', 'Create')} onSubmit={handleCreate} onClose={() => setShowCreate(false)} />
      <PositionDialog open={editPosition !== null} title={t('admin.positions.editDialogTitle', 'Edit position')} idPrefix="position-edit" fields={editWindow}
        submitLabel={t('admin.positions.save', 'Save')} onSubmit={handleUpdate} onClose={() => setEditPosition(null)} />
    </AdminPageLayout>
  );
}
