import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import type { LibraryFolder } from '../../shared/api/libraryFolders.js';
import { connectMaterial, disconnectMaterial, type LibraryMaterial, type MaterialPlace } from '../../shared/api/materialLibrary.js';
import { SideDrawer } from '../../shared/SideDrawer.js';
import { Button } from '../../shared/ui.js';
import { isWebAddress, saveMaterial } from './addMaterial.js';
import { KindCover } from './materialKinds.js';
import { MaterialInfoTab, MaterialUseTab, type InfoDraft } from './MaterialTabs.js';
import { useMaterialPlaces } from './useMaterialPlaces.js';

function DrawerTitle({ material, t }: { material: LibraryMaterial; t: TFunction }) {
  return (
    <span style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <KindCover className="lr-tile" type={material.type} />
      <span><span style={{ display: 'block' }}>{material.title}</span><span className="lr-badge lr-badge--pri" style={{ fontSize: '0.74rem' }}>{t(`learn.mat.type.${material.type}`)}</span></span>
    </span>
  );
}

function DrawerTabs({ tab, onTab, places, t }: { tab: 'info' | 'use'; onTab: (tab: 'info' | 'use') => void; places: number; t: TFunction }) {
  return (
    <div className="lr-dtabs" role="tablist">
      <button aria-selected={tab === 'info'} onClick={() => onTab('info')} role="tab" type="button">{t('learn.mat.tabInfo')}</button>
      <button aria-selected={tab === 'use'} onClick={() => onTab('use')} role="tab" type="button">{t('learn.mat.tabUse')}<em>{places}</em></button>
    </div>
  );
}

const EMPTY: InfoDraft = { title: '', url: '', description: '', folderId: '' };

/** Stage 28.3: the material opened beside the list (reference `drawer material`): details to edit and where the material is used. */
export function MaterialDrawer({ material, folders, onClose, onChanged, onMore, notify, readOnly = false }: {
  material: LibraryMaterial | null;
  folders: readonly LibraryFolder[];
  onClose: () => void;
  onChanged: () => void;
  /** The «Ещё» menu of the footer (archive, delete…), drawn by the page. */
  onMore: (material: LibraryMaterial) => React.ReactNode;
  notify: (text: string, tone?: 'success' | 'error') => void;
  /** A person who may only read the library: nothing in the panel can be changed. */
  readOnly?: boolean;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'info' | 'use'>('info');
  const [draft, setDraft] = useState<InfoDraft>(EMPTY);
  const patch = (next: Partial<InfoDraft>) => setDraft((current) => ({ ...current, ...next }));
  const where = useMaterialPlaces(material?.id ?? null);
  const { places } = where;

  useEffect(() => {
    if (!material) return;
    setTab('info');
    setDraft({ title: material.title, url: material.fileUrl ?? '', description: material.description ?? '', folderId: material.folderId ?? '' });
  }, [material?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!material) return <SideDrawer open={false} onClose={onClose} title="">{null}</SideDrawer>;
  const link = material.kind === 'link';

  async function save() {
    if (!material) return;
    if (!draft.title.trim()) return notify(t('learn.mat.needTitle'), 'error');
    if (link && !isWebAddress(draft.url)) return notify(t('learn.mat.badUrl'), 'error');
    try { await saveMaterial(material, draft); notify(t('learn.mat.saved')); onChanged(); } catch { notify(t('admin.materialLibrary.saveError'), 'error'); }
  }
  /** Runs a change of the connections, then shows the new places. */
  async function reconnect(change: () => Promise<unknown>, done: string) {
    try { await change(); notify(done); await where.loadPlaces(); onChanged(); } catch { notify(t('admin.materialLibrary.saveError'), 'error'); }
  }
  const attach = () => { if (where.courseId) void reconnect(() => connectMaterial(where.courseId, material.id, where.lessonId || null), t('learn.mat.attached')); };
  const detach = (place: MaterialPlace) => void reconnect(() => disconnectMaterial(place.courseId, material.id), t('learn.mat.detached'));

  return (
    <SideDrawer
      open
      onClose={onClose}
      title={<DrawerTitle material={material} t={t} />}
      header={<DrawerTabs onTab={setTab} places={places.length} t={t} tab={tab} />}
      footer={readOnly ? undefined : <>
        {onMore(material)}
        {tab === 'info' ? <Button type="button" onClick={() => void save()}>{t('learn.mat.save')}</Button> : null}
      </>}
    >
      <fieldset disabled={readOnly} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      {tab === 'info'
        ? <MaterialInfoTab draft={draft} folders={folders} material={material} patch={patch} t={t} />
        : <MaterialUseTab courseId={where.courseId} courses={where.courses} lessonId={where.lessonId} lessons={where.lessons} onAttach={attach} onCourse={where.setCourseId} onDetach={detach} onLesson={where.setLessonId} places={places} t={t} />}
      </fieldset>
    </SideDrawer>
  );
}
