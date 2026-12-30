import { useTranslation } from 'react-i18next';

import type { PortalMaterial } from '../shared/api/types.js';
import { PortalIcon } from '../shared/portalUi.js';
import { Button } from '../shared/ui.js';
import { WindowFrame } from '../shared/windowFrame.js';

type Props = { material: PortalMaterial; failed: boolean; onClose: () => void; onOpen: () => void };

/** Plan 28.12: what a material is, before it is downloaded or opened. */
export function PortalMaterialWindow({ material, failed, onClose, onOpen }: Props) {
  const { t } = useTranslation();
  const isLink = material.kind === 'link';
  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} variant="secondary">{t('common.close', 'Close')}</Button>
        <Button disabled={material.ready === false} onClick={onOpen}>{t(isLink ? 'portal.open' : 'portal.materials.download')}</Button>
      </>}
      onClose={onClose}
      open
      title={material.title}
    >
      <p style={{ marginTop: 0 }}>{material.description || t('portal.materials.about')}</p>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: 14, border: '1px dashed var(--color-border)', borderRadius: 12 }}>
        <PortalIcon name={isLink ? 'link' : 'file'} size={18} />
        <span style={{ overflowWrap: 'anywhere', minWidth: 0 }}>{(isLink ? material.fileUrl : material.fileName) || material.title} · {t(isLink ? 'portal.materials.link' : 'portal.materials.file')}</span>
      </div>
      {material.ready === false ? <p role="status" style={{ color: 'var(--color-text-muted)' }}>{t('portal.materials.notReady')}</p> : null}
      {failed ? <p role="alert" style={{ color: 'var(--color-danger)' }}>{t('portal.materials.openError')}</p> : null}
    </WindowFrame>
  );
}
