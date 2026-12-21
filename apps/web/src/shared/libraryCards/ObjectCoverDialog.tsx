import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CourseCover, CourseCoverPicker } from '../../features/course-cover/CourseCover.js';
import { Button, Dialog } from '../ui.js';
import type { CoverLook } from './useObjectCovers.js';

/** «Обложка»: the colour and the icon of a card; the picker is the one of the course form. */
export function ObjectCoverDialog({ title, current, onSave, onClose }: {
  title: string; current: CoverLook; onSave: (cover: { color: string | null; icon: string | null }) => Promise<void>; onClose: () => void;
}) {
  const { t } = useTranslation();
  const headingId = useId();
  const [value, setValue] = useState<{ color: string | null; icon: string | null }>({ color: current.color, icon: current.icon });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save(cover: { color: string | null; icon: string | null }) {
    setBusy(true); setFailed(false);
    try { await onSave(cover); onClose(); } catch { setFailed(true); } finally { setBusy(false); }
  }

  return <Dialog labelledBy={headingId} onClose={onClose} open>
    <h2 id={headingId}>{t('libraryCards.cover.title', 'Cover')}</h2>
    <p className="td-meta">{title}</p>
    <div className="lib-card-cover-preview"><CourseCover color={value.color} icon={value.icon} height={110} large /></div>
    <CourseCoverPicker color={value.color} icon={value.icon} onChange={(next) => setValue({ color: next.color, icon: next.coverIcon })} />
    {failed && <p className="admin-form__error" role="alert">{t('libraryCards.cover.error', 'Unable to save the cover. Try again later.')}</p>}
    <div className="admin-table-actions" style={{ justifyContent: 'flex-end' }}>
      <Button disabled={busy} onClick={() => void save({ color: null, icon: null })} type="button" variant="ghost">{t('libraryCards.cover.reset', 'Default cover')}</Button>
      <Button disabled={busy} onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
      <Button disabled={busy} onClick={() => void save(value)} type="button" variant="primary">{t('common.save', 'Save')}</Button>
    </div>
  </Dialog>;
}
