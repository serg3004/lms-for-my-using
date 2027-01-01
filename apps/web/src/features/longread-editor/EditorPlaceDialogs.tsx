import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { detachLongread, getLongread, type LongreadInfo } from '../../shared/api/longreads.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import { Dialog } from '../../shared/ui.js';
import { AttachToCourseDialog } from '../longread-library/AttachToCourseDialog.js';
import { LongreadAssignDialog } from '../longread-library/LongreadAssignDialog.js';
import { LongreadCollaborators } from '../longread-library/LongreadCollaborators.js';
import { ResetProgress } from '../longread-progress/ResetProgress.js';
import { action } from './editorButtons.js';
import type { EditorModel } from './useEditorModel.js';

const wide = { width: 'min(640px, calc(100vw - 32px))' };

/** The courses this longread stands in, with «take out» and «use in course». */
function UsedInDialog({ m, info }: { m: EditorModel; info: LongreadInfo }) {
  const { t } = useTranslation();
  const { base } = m;
  return <Dialog open={m.usedOpen} onClose={() => m.setUsedOpen(false)} labelledBy="lr-used-title" style={wide}>
    {m.usedOpen && <>
      <h2 id="lr-used-title">{t('longreadPanel.usedIn')}</h2>
      {info.placements.length
        ? <ul>{info.placements.map((place) => <li key={place.id}><Link to={`${base}/courses/${place.courseId}${base === '/instructor' ? '/edit' : ''}`}>{place.courseTitle}</Link>{place.status === 'draft' ? ` · ${t('longread.usedInDraftBadge')}` : ''} <button className="admin-btn admin-btn--secondary" type="button" onClick={() => { m.setPlaceError(false); m.setDetaching(place); }}>{t('admin.longreadList.detach', 'Take out of the course')}</button></li>)}</ul>
        : <p>{t('longread.usedInNone')}</p>}
      {info.otherCourses > 0 && <p>{t('longread.usedInOthers', { count: info.otherCourses })}</p>}
      <p>{t('longread.usedInWarning')}</p>
      {m.placeError && <p className="admin-form__error" role="alert">{t('admin.longreadList.detachError', 'Unable to take the longread out of the course.')}</p>}
      <div className="ds-dialog__actions">
        {action(t('admin.longreadList.attach', 'Use in course'), () => m.setAttaching(true))}
        {action(t('longreadPanel.close'), () => m.setUsedOpen(false))}
      </div>
    </>}
  </Dialog>;
}

function CourseDialogs({ m, info }: { m: EditorModel; info: LongreadInfo }) {
  const { t } = useTranslation();
  const { detaching } = m;
  const longread = { id: info.id, title: info.title };
  const attached = () => { m.setAttaching(false); void getLongread(info.id).then(m.setInfo).catch(() => m.setPlaceError(true)); };
  const detach = () => {
    const place = detaching; m.setDetaching(null);
    if (place) void detachLongread(info.id, place.id).then(m.setInfo).catch(() => m.setPlaceError(true));
  };
  return <>
    <LongreadAssignDialog longread={m.assigning ? longread : null} onClose={() => m.setAssigning(false)} canManageAccess={m.isAdmin} />
    <AttachToCourseDialog longread={m.attaching ? longread : null} usedCourseIds={info.placements.map((place) => place.courseId)} onClose={() => m.setAttaching(false)} onAttached={attached} />
    <ConfirmDialog open={detaching !== null} title={t('admin.longreadList.detachTitle', 'Take the longread out of the course?')} message={t('admin.longreadList.detachMessage', { course: detaching?.courseTitle ?? '' })} confirmLabel={t('admin.longreadList.detach', 'Take out of the course')} cancelLabel={t('longread.cancel')} danger onCancel={() => m.setDetaching(null)} onConfirm={detach} />
  </>;
}

export function EditorPlaceDialogs({ m }: { m: EditorModel }) {
  const { t } = useTranslation();
  const { info, initial, base } = m;
  if (!info) return initial.longreadId ? <p><Link to={`${base}/longreads/${initial.longreadId}`}>{t('longread.openLongread')}</Link></p> : null;
  return <>
    <UsedInDialog m={m} info={info} />
    {base === '/admin' && <Dialog open={m.resetOpen} onClose={() => m.setResetOpen(false)} labelledBy="lr-reset-title" style={wide}>{m.resetOpen && <><ResetProgress info={info} />{action(t('longreadPanel.close'), () => m.setResetOpen(false))}</>}</Dialog>}
    {m.collaborating && <LongreadCollaborators id={info.id} onClose={() => m.setCollaborating(false)} />}
    <CourseDialogs m={m} info={info} />
  </>;
}
