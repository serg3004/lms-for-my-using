import type { TFunction } from 'i18next';

import type { LibraryFolder } from '../../shared/api/libraryFolders.js';
import type { LibraryMaterial, MaterialPlace } from '../../shared/api/materialLibrary.js';
import { formatShortDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { formatSize, KIND_LOOK } from './materialKinds.js';
import { FileState } from './FileState.js';

export type Choice = { id: string; title: string };

export type InfoDraft = { title: string; url: string; description: string; folderId: string };

/** «Информация»: the fields to edit and the facts about the material. */
export function MaterialInfoTab({ material, draft, patch, folders, t }: {
  material: LibraryMaterial;
  draft: InfoDraft;
  patch: (next: Partial<InfoDraft>) => void;
  folders: readonly LibraryFolder[];
  t: TFunction;
}) {
  const look = KIND_LOOK[material.type];
  const link = material.kind === 'link';
  return (
    <div>
      <div className="lr-preview" style={{ background: `linear-gradient(135deg, ${look.color}, ${look.color}bb)` }}><LineIcon name={look.icon} /></div>
      <div className="lr-field"><label htmlFor="mat-title">{t('learn.mat.name')}</label><input className="lr-input" id="mat-title" onChange={(event) => patch({ title: event.target.value })} value={draft.title} /></div>
      {link ? <div className="lr-field"><label htmlFor="mat-url">{t('learn.mat.linkUrl')}</label><input className="lr-input" id="mat-url" onChange={(event) => patch({ url: event.target.value })} value={draft.url} /></div> : null}
      <div className="lr-field"><label htmlFor="mat-folder">{t('learn.mat.folder')}</label>
        <select className="lr-input" id="mat-folder" onChange={(event) => patch({ folderId: event.target.value })} value={draft.folderId}>
          <option value="">{t('learn.mat.noFolder')}</option>
          {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
        </select>
      </div>
      <div className="lr-field"><label htmlFor="mat-desc">{t('learn.mat.description')}</label><textarea className="lr-input" id="mat-desc" onChange={(event) => patch({ description: event.target.value })} placeholder={t('learn.mat.descPh')} value={draft.description} /></div>
      <dl className="lr-kv">
        <dt>{t('learn.mat.kvType')}</dt><dd>{t(`learn.mat.type.${material.type}`)}</dd>
        <dt>{t('learn.mat.kvSize')}</dt><dd>{formatSize(material.sizeBytes, link, t)}</dd>
        {link ? <><dt>{t('learn.mat.kvAddress')}</dt><dd>{material.fileUrl}</dd></> : <><dt>{t('learn.mat.kvFile')}</dt><dd>{material.fileName ?? '—'}</dd></>}
        {material.scanStatus ? <><dt>{t('learn.mat.kvCheck')}</dt><dd><FileState material={material} /></dd></> : null}
        <dt>{t('learn.mat.kvAdded')}</dt><dd>{formatShortDate(material.createdAt)}</dd>
        <dt>{t('learn.mat.kvStatus')}</dt><dd><span className={`lr-badge${material.status === 'archived' ? '' : ' lr-badge--ok'}`}>{material.status === 'archived' ? t('learn.mat.statusArchived') : t('learn.mat.statusActive')}</span></dd>
      </dl>
    </div>
  );
}

/** «Где используется»: the places of the material and the form that connects it to one more. */
export function MaterialUseTab({ places, courses, lessons, courseId, lessonId, onCourse, onLesson, onAttach, onDetach, t }: {
  places: MaterialPlace[];
  courses: Choice[];
  lessons: Choice[];
  courseId: string;
  lessonId: string;
  onCourse: (id: string) => void;
  onLesson: (id: string) => void;
  onAttach: () => void;
  onDetach: (place: MaterialPlace) => void;
  t: TFunction;
}) {
  return (
    <div>
      <div className="lr-hist">
        {places.length === 0 ? <p className="lr-empty">{t('learn.mat.noUse')}</p> : places.map((place) => (
          <div key={`${place.courseId}:${place.lessonId ?? ''}`}>
            <div><b>{place.courseTitle}</b><small>{place.lessonTitle ?? t('learn.mat.wholeCourse')}</small></div>
            {place.own ? null : <button aria-label={t('learn.mat.detach')} className="lr-iconbtn" onClick={() => onDetach(place)} type="button"><LineIcon name="x" size={16} /></button>}
          </div>
        ))}
      </div>
      <h3 style={{ margin: '18px 0 8px' }}>{t('learn.mat.attachTitle')}</h3>
      <div className="lr-field"><label htmlFor="mat-course">{t('learn.mat.course')}</label>
        <select className="lr-input" id="mat-course" onChange={(event) => onCourse(event.target.value)} value={courseId}>
          {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
        </select>
      </div>
      <div className="lr-field"><label htmlFor="mat-lesson">{t('learn.mat.task')}</label>
        <select className="lr-input" id="mat-lesson" onChange={(event) => onLesson(event.target.value)} value={lessonId}>
          <option value="">{t('learn.mat.wholeCourse')}</option>
          {lessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}
        </select>
      </div>
      <Button type="button" onClick={onAttach}><LineIcon name="link" size={16} />{t('learn.mat.attach')}</Button>
    </div>
  );
}
