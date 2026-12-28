import type { TFunction } from 'i18next';

import type { LibraryMaterial } from '../../shared/api/materialLibrary.js';
import type { useMaterialActions } from './useMaterialActions.js';

/** The items of the «⋯» menu of a material. Without `onMove` the person may only look: nothing that changes it is offered. */
export function MaterialMenuItems({ material, actions, onOpen, onMove, canDelete = true, t }: {
  material: LibraryMaterial;
  actions: ReturnType<typeof useMaterialActions>;
  onOpen?: () => void;
  onMove?: () => void;
  canDelete?: boolean;
  t: TFunction;
}) {
  return (
    <>
      {onOpen ? <button onClick={onOpen} role="menuitem" type="button">{t('learn.mat.open')}</button> : null}
      <button onClick={() => actions.copy(material)} role="menuitem" type="button">{material.kind === 'link' ? t('learn.mat.copyLink') : t('learn.mat.copyName')}</button>
      {onMove ? <>
        <button onClick={onMove} role="menuitem" type="button">{t('learn.mat.move')}</button>
        {material.status === 'archived'
          ? <button onClick={() => void actions.archiveMany([material], 'active')} role="menuitem" type="button">{t('learn.mat.fromArchive')}</button>
          : <button onClick={() => void actions.archiveMany([material], 'archived')} role="menuitem" type="button">{t('learn.mat.toArchive')}</button>}
        {canDelete ? <button className="ds-menu__danger" disabled={actions.busy} onClick={() => void actions.askDelete([material])} role="menuitem" type="button">{t('learn.mat.delete')}</button> : null}
      </> : null}
    </>
  );
}
