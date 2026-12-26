import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { downloadXlsxFile } from '../../shared/downloadCsv.js';
import { formatDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { languageOf } from '../user-fields/model.js';
import type { UserFieldView } from '../../shared/api/userFields.js';
import { exportRows, loadAllUsers, rowsToText, windowRows } from './exportUsers.js';
import type { AdminUsersFilters, AdminUserSummary } from './model.js';

/**
 * Stage 28.4: «Экспорт пользователей» (reference `dlg-csv`). The table of the current list is shown as text that can be copied into a
 * spreadsheet; a file with the chosen custom field columns can be downloaded from the same window.
 */
export function ExportWindow({ filters, fields, onClose }: { filters: AdminUsersFilters; fields: UserFieldView[]; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n.language);
  const [users, setUsers] = useState<AdminUserSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    let active = true;
    void loadAllUsers(filters).then((items) => { if (active) setUsers(items); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
    // The list is read once, when the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const roleLabel = (role: string) => t(`admin.roles.options.${role}`, role);
  const statusLabel = (status: string) => t(`admin.users.status.${status}`, status);
  const text = users ? rowsToText(windowRows(users, { headers: (['lastName', 'firstName', 'email', 'role', 'department', 'position', 'status', 'lastLogin'] as const).map((key) => t(`people.export.h.${key}`)), roleLabel, statusLabel, never: t('admin.users.never') }, (iso) => formatDate(iso, undefined, { day: '2-digit', month: '2-digit', year: 'numeric' }))) : '';

  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { area.current?.select(); }
  }
  async function excel() {
    if (!users) return;
    const rows = exportRows(users, fields, language, {
      name: t('admin.users.col.name', 'Name'), email: t('admin.users.col.email', 'Email'), role: t('admin.users.col.role', 'Role'), status: t('admin.users.col.status', 'Status'),
      yes: t('userFields.yes'), no: t('userFields.no'), roleLabel, statusLabel,
    });
    await downloadXlsxFile(`${t('userFields.exportFile')}.xlsx`, rows, t('userFields.exportFile'), { styled: true });
  }
  return (
    <WindowFrame
      footer={<>
        <Button className="export-excel" disabled={!users} onClick={() => void excel()} type="button" variant="ghost"><LineIcon name="download" size={16} /> <span>{t('people.export.excel')}</span></Button>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.close', 'Close')}</Button>
        <Button disabled={!users} onClick={() => void copy()} type="button"><LineIcon name="copy" size={16} /> {copied ? t('people.export.copied') : t('people.export.copy')}</Button>
      </>}
      onClose={onClose}
      open
      title={t('people.export.title')}
      wide
    >
      {failed ? <p className="lr-msg" role="alert">{t('userFields.exportFailed')}</p> : <>
        <p className="lr-msg">{users ? t('people.export.text', { rows: t('people.export.rows', { count: users.length }) }) : t('people.export.loading')}</p>
        <textarea aria-busy={users === null} aria-label={t('people.export.area')} className="ds-input ds-textarea import-t" readOnly ref={area} rows={12} value={text} />
      </>}
    </WindowFrame>
  );
}
