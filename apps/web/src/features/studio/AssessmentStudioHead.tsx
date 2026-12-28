import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { StudioCoverButton } from './StudioCoverButton.js';
import { StudioFrame } from './StudioFrame.js';

type Props = {
  /** Null while the test is being created. */
  id: string | null;
  listLink: string;
  title: string;
  status: ReactNode;
  /** Shown only for a test that is not a draft. */
  onDraft?: () => void;
  busy: boolean;
  onPreview: () => void;
  /** While the «Прохождение» tab is open, and the way back from it. */
  previewing: boolean;
  onEdit: () => void;
  actions: ReactNode;
};

/** The studio head of a test. */
export function AssessmentStudioHead({ id, listLink, title, status, onDraft, busy, onPreview, previewing, onEdit, actions }: Props) {
  const { t } = useTranslation();
  return <StudioFrame kind="test" switchable name={title}
    back={<Link className="admin-btn admin-btn--secondary" to={listLink}>← {t('studio.toList')}</Link>}
    headActions={id && <>
      <StudioCoverButton type="assessment" id={id} name={title} />
      {onDraft && <button className="admin-btn admin-btn--secondary" type="button" disabled={busy} onClick={onDraft}>{t('studio.toDraft')}</button>}
    </>}
    run={id ? { onOpen: onPreview, active: previewing, onEdit } : undefined}
    results={id ? `/admin/assessments/analytics/${id}` : undefined}
    title={<h1>{title}</h1>}
    status={<div className="studio-status">{status}</div>}
    actions={actions} />;
}
