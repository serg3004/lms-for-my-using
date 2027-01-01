import { useTranslation } from 'react-i18next';
import type { Position } from '../../shared/api/positions.js';
import { FormField } from '../../shared/adminPage.js';
import type { useTransfer } from './useTransfer.js';

type Props = { transfer: ReturnType<typeof useTransfer>; departmentId: string; positions: Position[] };

function TargetFields({ transfer, departmentId, positions }: Props) {
  const { t } = useTranslation();
  const candidates = transfer.search.results.filter((candidate) => candidate.id !== departmentId);
  return <>
    <FormField id="department-transfer-search" label={t('admin.departments.searchPlaceholder', 'Search by name or code…')}>
      <input id="department-transfer-search" onChange={(e) => transfer.setSearchTerm(e.target.value)} type="search" value={transfer.search.term} />
    </FormField>
    {/* Distinct class from the page's own "Add additional membership" toolbar below --
        both used to share admin-membership-add, and since a <dialog> stays in the DOM
        even while closed, an unscoped selector for either one would match both. */}
    <div className="admin-transfer-target">
      <select
        aria-label={t('admin.departmentUsers.selectTarget', 'Select target department…')}
        onChange={(e) => transfer.setTargetId(e.target.value || null)}
        value={transfer.targetId ?? ''}
      >
        <option value="">{t('admin.departmentUsers.selectTarget', 'Select target department…')}</option>
        {candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
      </select>
    </div>
    <FormField id="department-transfer-position" label={t('admin.departmentUsers.selectPosition', 'Select a position (optional)…')}>
      <select id="department-transfer-position" onChange={(e) => transfer.setPositionId(e.target.value)} value={transfer.positionId}>
        <option value="">{t('admin.departmentUsers.selectPosition', 'Select a position (optional)…')}</option>
        {positions.map((position) => <option key={position.id} value={position.id}>{position.title}</option>)}
      </select>
    </FormField>
  </>;
}

export function TransferDialog(props: Props) {
  const { t } = useTranslation();
  const { transfer } = props;
  const close = () => transfer.dialogRef.current?.close();
  return <dialog ref={transfer.dialogRef} className="admin-dialog" onClose={() => transfer.setUserIds(null)}>
    <header className="admin-dialog__header">
      <h2>{t('admin.departmentUsers.transferDialogTitle', 'Transfer {{count}} user(s)', { count: transfer.userIds?.length ?? 0 })}</h2>
      <button aria-label={t('admin.departments.close', 'Close')} className="admin-dialog__close" onClick={close} type="button">×</button>
    </header>
    <div className="admin-form">
      <TargetFields {...props} />
      {transfer.state.status === 'error' ? <p className="admin-form__error" role="alert">{transfer.state.message}</p> : null}
      <div className="admin-form__actions">
        <button className="admin-btn admin-btn--secondary" onClick={close} type="button">{t('admin.departments.cancel', 'Cancel')}</button>
        <button className="admin-btn admin-btn--primary" disabled={!transfer.targetId || transfer.state.status === 'saving'} onClick={() => void transfer.confirm()} type="button">
          {transfer.state.status === 'saving' ? t('admin.departments.saving', 'Saving...') : t('admin.departmentUsers.transfer', 'Transfer')}
        </button>
      </div>
    </div>
  </dialog>;
}
