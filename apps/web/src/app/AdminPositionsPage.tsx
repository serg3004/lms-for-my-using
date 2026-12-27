import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { PositionDialog, type PublishedCourse } from '../features/positions/PositionDialog.js';
import { PositionCards } from '../features/positions/PositionCards.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { listCourses } from '../shared/api/courses.js';
import { applyPositionToPeople, getPositionsOverview, type PositionOverview } from '../shared/api/organizationWorkspace.js';
import { archivePosition, restorePosition } from '../shared/api/positions.js';
import { useToast } from '../shared/learning.js';
import { LineIcon } from '../shared/lineIcons.js';
import { useSession } from '../shared/session.js';
import { offerUndo } from '../shared/shell/undo.js';
import { Button, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

async function loadPositions() {
  const [positions, courses] = await Promise.all([getPositionsOverview(), listCourses({ pageSize: 100 })]);
  const published: PublishedCourse[] = courses.items.filter((course) => course.status === 'published').map((course) => ({ id: course.id, title: course.title }));
  return { positions, courses: published };
}

function Content() {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  const toast = useToast();
  const { state, refresh } = useAsyncData(loadPositions, [], { unauthenticated: t('admin.positions.sessionExpired', 'Your session expired. Sign in again.'), error: t('admin.positions.loadError', 'Unable to load positions.') });
  const [editing, setEditing] = useState<PositionOverview | 'new' | null>(null);
  const data = state.status === 'loaded' ? state.data : null;

  if (!data) {
    return <PageState message={state.status === 'loading' || state.status === 'loaded' ? t('admin.positions.loading', 'Loading positions...') : state.message} title={t('org.pos.title')} variant={state.status === 'loading' ? 'loading' : 'error'} />;
  }

  async function run(change: () => Promise<unknown>) {
    try {
      await change();
      await refresh();
      return true;
    } catch {
      toast.show(t('org.error'), 'error');
      return false;
    }
  }

  async function apply(position: PositionOverview) {
    let assigned = 0;
    if (await run(async () => { assigned = (await applyPositionToPeople(position.id)).assigned; })) {
      toast.show(assigned ? t('org.pos.assigned', { total: assigned }) : t('org.pos.allAssigned'));
    }
  }

  async function archive(position: PositionOverview) {
    setEditing(null);
    if (await run(() => archivePosition(position.id))) offerUndo(t('shell.undo.archived'), async () => { await restorePosition(position.id); await refresh(); });
  }

  return (
    <>
      <AdminPageHeader
        eyebrow={t('org.pos.eyebrow')}
        primary={<Button onClick={() => setEditing('new')} type="button"><LineIcon name="plus" size={18} />{t('org.pos.add')}</Button>}
        subtitle={t('org.pos.lead')}
        title={t('org.pos.title')}
      />
      <PositionCards
        courses={data.courses}
        onApply={(position) => { void apply(position); }}
        onEdit={setEditing}
        onRestore={(position) => { void run(() => restorePosition(position.id)); }}
        positions={data.positions}
      />
      {editing ? (
        <PositionDialog
          courses={data.courses}
          onArchive={(position) => { void archive(position); }}
          onClose={() => { setEditing(null); void refresh(); }}
          onSaved={() => { setEditing(null); toast.show(t('org.pos.saved')); void refresh(); }}
          organizationId={currentUser!.organizationId}
          position={editing === 'new' ? null : editing}
        />
      ) : null}
      {toast.node}
    </>
  );
}

/** Stage 28.8: «Должности»: every position with its people and the courses given with it. */
export function AdminPositionsPage() {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [{ label: t('admin.positions.title', 'Positions'), href: '/admin/positions', isCurrent: true }];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <Content />
    </AdminPageLayout>
  );
}
