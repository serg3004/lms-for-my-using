import { useLocation, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AdminPageLayout } from '../shared/adminPage.js';
import { InstructorPageLayout } from '../shared/instructorLayout.js';
import { PageState } from '../shared/ui.js';
import { getLesson } from '../shared/api/lessons.js';
import { getLongread, getLongreadDraft, longreadTarget, type LongreadInfo } from '../shared/api/longreads.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { LongreadEditor } from '../features/longread-editor/LongreadEditor.js';

/** What the editor starts with, for a longread opened itself or through a lesson of a course. */
async function loadEditor(id: string, entity: boolean, instructor: boolean) {
  if (entity) {
    const [info, draft] = await Promise.all([getLongread(id), getLongreadDraft(longreadTarget(id))]);
    const first = info.placements[0];
    const courses = instructor ? '/instructor/courses' : '/admin/courses';
    return { title: info.title, draft, info, target: longreadTarget(id), back: first ? `${courses}/${first.courseId}${instructor ? '/edit' : ''}` : courses };
  }
  const [lesson, draft] = await Promise.all([getLesson(id), getLongreadDraft(id)]);
  return { title: lesson.title, draft, info: null as LongreadInfo | null, target: id, back: instructor ? `/instructor/courses/${lesson.courseId}/edit` : `/admin/courses/${lesson.courseId}` };
}

function EditorContent({ id, entity, instructor }: { id: string; entity: boolean; instructor: boolean }) {
  const { t } = useTranslation();
  const { state, reload } = useAsyncData(() => loadEditor(id, entity, instructor), [id, entity], { error: t('longread.loadError'), notFound: t('longread.notFound'), unauthenticated: t('longread.forbidden') });
  if (state.status === 'loaded') {
    const { draft, title, target, info, back } = state.data;
    return <LongreadEditor key={`${id}-${draft.revision}`} initial={draft} title={title} target={target} info={info} base={instructor ? '/instructor' : '/admin'} back={back} reload={() => void reload()} />;
  }
  return <PageState variant={state.status === 'loading' ? 'loading' : 'error'} message={state.status === 'loading' ? t('longread.loading') : state.message} action={state.status !== 'loading' && <button type="button" onClick={() => void reload()}>{t('longread.retry')}</button>} />;
}

export function LongreadEditorPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const instructor = pathname.startsWith('/instructor/');
  /** `/…/longreads/:id` opens the longread itself; `/…/lessons/:id/longread` opens it through a lesson of a course. */
  const entity = pathname.includes('/longreads/');
  const body = <EditorContent id={id} entity={entity} instructor={instructor} />;
  return instructor ? <InstructorPageLayout>{body}</InstructorPageLayout> : <AdminPageLayout brandLabel={t('admin.navLink')} sidebarLabel={t('admin.sidebarLabel')} navItems={entity ? [] : [{ label: t('shell.entry.longread'), href: '/admin/lessons', isCurrent: true }]}>{body}</AdminPageLayout>;
}
