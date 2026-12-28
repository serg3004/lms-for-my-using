import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { plainText } from '@lms/shared/rich-text';

import { updateChecklist } from '../../shared/api/checklists.js';
import { MoreMenu } from '../../shared/ui.js';
import { StudioCoverButton } from './StudioCoverButton.js';
import { StudioFrame } from './StudioFrame.js';

type Props = {
  id: string;
  title: ReactNode;
  name: string;
  published: boolean;
  onBack: () => void;
  onReload: () => Promise<void> | void;
  status: ReactNode;
  preview: { onOpen: () => void; disabled: boolean; describedBy?: string };
  publish: ReactNode;
  menu: ReactNode;
  menuLabel: string;
};

/** The studio head of a checklist. */
export function ChecklistStudioHead({ id, title, name, published, onBack, onReload, status, preview, publish, menu, menuLabel }: Props) {
  const { t } = useTranslation();
  const admin = useLocation().pathname.startsWith('/admin/');
  const [failed, setFailed] = useState(false);
  async function toDraft() {
    setFailed(false);
    try { await updateChecklist(id, { status: 'draft' }); await onReload(); } catch { setFailed(true); }
  }
  return <StudioFrame kind="checklist" switchable={admin} name={plainText(name)}
    back={<button className="admin-btn admin-btn--secondary" type="button" onClick={onBack}>← {t('studio.toList')}</button>}
    headActions={<>
      <StudioCoverButton type="checklist" id={id} name={plainText(name)} />
      {published && <button className="admin-btn admin-btn--secondary" type="button" onClick={() => void toDraft()}>{t('studio.toDraft')}</button>}
      {failed && <span className="admin-form__error" role="alert">{t('studio.toDraftFailed')}</span>}
    </>}
    run={preview}
    results={admin ? `/admin/checklists/sheet-analytics/${id}` : undefined}
    title={<h1>{title}</h1>}
    status={<div className="studio-status">{status}</div>}
    actions={<>{publish}<MoreMenu label={menuLabel}>{menu}</MoreMenu></>} />;
}
