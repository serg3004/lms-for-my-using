import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ObjectCoverDialog } from '../../shared/libraryCards/ObjectCoverDialog.js';
import { useObjectCovers } from '../../shared/libraryCards/useObjectCovers.js';
import type { ObjectCoverType } from '../../shared/api/objectCovers.js';

/** «Cover and icon» of the material that is open, the same window as in its library. */
export function StudioCoverButton({ type, id, name }: { type: ObjectCoverType; id: string; name: string }) {
  const { t } = useTranslation();
  const covers = useObjectCovers(type);
  const [open, setOpen] = useState(false);
  return <>
    <button className="admin-btn admin-btn--secondary" type="button" onClick={() => setOpen(true)}>{t('studio.cover')}</button>
    {open && <ObjectCoverDialog title={name} current={covers.look(id)} onSave={(cover) => covers.save(id, cover)} onClose={() => setOpen(false)} />}
  </>;
}
