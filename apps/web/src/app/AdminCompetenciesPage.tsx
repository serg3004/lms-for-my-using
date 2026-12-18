import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageLayout, AdminSectionCard, OrgStructurePageHeader, type AdminNavItem } from '../shared/adminPage.js';
import {
  assignCompetencyGaps,
  deleteCompetency,
  getCompetencies,
  getCompetencyGaps,
  saveCompetency,
  setCompetencyLevel,
  type Competency,
} from '../shared/api/org-structure-admin.js';
import { listCourses } from '../shared/api/courses.js';
import { listPositions } from '../shared/api/positions.js';
import { Button, EmptyState, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

const MAX_LEVEL = 3;

/** Stage 27.8: the next required level when a matrix cell is pressed: 0 -> 1 -> 2 -> 3 -> 0. */
export function nextCompetencyLevel(level: number): number {
  return level >= MAX_LEVEL ? 0 : level + 1;
}

export function AdminCompetenciesPage() {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<{ id?: string; name: string; courseIds: string[] } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { state, reload } = useAsyncData(
    async () => {
      const [overview, gaps, positions, courses] = await Promise.all([
        getCompetencies(),
        getCompetencyGaps(),
        listPositions({ pageSize: 100, status: 'active' }),
        listCourses({ pageSize: 100 }),
      ]);
      return { ...overview, gaps, positions: positions.items, courses: courses.items.filter((course) => course.status === 'published') };
    },
    [],
    {
      unauthenticated: t('admin.competencies.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.competencies.loadError', 'Unable to load competencies.'),
    },
  );

  const navItems: AdminNavItem[] = [
    { label: t('admin.competencies.title', 'Competencies'), href: '/admin/competencies', isCurrent: true },
  ];
  const levelName = (level: number) => t(`admin.competencies.levels.${level}`, String(level));

  function open(competency?: Competency) {
    setEditing(competency ? { id: competency.id, name: competency.name, courseIds: [...competency.courseIds] } : { name: '', courseIds: [] });
    setMessage(null);
    dialogRef.current?.showModal();
  }

  async function run(action: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await reload();
      if (done) setMessage(done);
    } catch {
      setMessage(t('admin.competencies.saveError', 'The change was not saved. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (state.status === 'loading') return <main className="admin-state"><PageState title={t('admin.competencies.title', 'Competencies')} message={t('admin.competencies.loading', 'Loading…')} variant="loading" /></main>;
  if (state.status !== 'loaded') return <main className="admin-state"><PageState title={t('admin.competencies.title', 'Competencies')} message={state.message} variant="error" /></main>;

  const { competencies, requirements, gaps, positions, courses } = state.data;
  const levelOf = (positionId: string, competencyId: string) => requirements.find((row) => row.positionId === positionId && row.competencyId === competencyId)?.level ?? 0;
  const courseTitle = (id: string) => courses.find((course) => course.id === id)?.title ?? id;

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={navItems}>
      <OrgStructurePageHeader current="competencies" />

      <AdminSectionCard
        title={t('admin.competencies.listTitle', 'Competencies')}
        subtitle={t('admin.competencies.listSubtitle', 'What an employee should be able to do, and which courses give it.')}
        action={<Button variant="primary" type="button" onClick={() => open()}>+ {t('admin.competencies.add', 'New competency')}</Button>}
      >
        {message ? <p className="admin-form__hint" role="status">{message}</p> : null}
        {competencies.length === 0 ? (
          <EmptyState title={t('admin.competencies.empty', 'Add the first competency.')} message={t('admin.competencies.emptyHint', 'A competency groups the courses that give one skill.')} />
        ) : (
          <ul className="admin-competency-list">
            {competencies.map((competency) => (
              <li key={competency.id}>
                <strong>{competency.name}</strong>
                <small>{competency.courseIds.map(courseTitle).join(', ') || t('admin.competencies.noCourses', 'No courses yet')}</small>
                <span className="admin-table-actions">
                  <button className="admin-btn admin-btn--sm admin-btn--secondary" type="button" onClick={() => open(competency)}>{t('admin.groups.edit', 'Edit')}</button>
                  <button className="admin-btn admin-btn--sm admin-btn--secondary" type="button" disabled={busy} onClick={() => void run(() => deleteCompetency(competency.id))}>{t('admin.groups.remove', 'Remove')}</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </AdminSectionCard>

      {competencies.length > 0 && positions.length > 0 ? (
        <AdminSectionCard
          title={t('admin.competencies.matrixTitle', 'Required level by position')}
          subtitle={t('admin.competencies.matrixSubtitle', 'Press a cell to change the level.')}
        >
          <div className="admin-table-wrap">
            <table className="admin-competency-matrix">
              <thead>
                <tr>
                  <th scope="col">{t('admin.competencies.position', 'Position')}</th>
                  {competencies.map((competency) => <th scope="col" key={competency.id}>{competency.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {positions.map((position) => (
                  <tr key={position.id}>
                    <th scope="row">{position.title}</th>
                    {competencies.map((competency) => {
                      const level = levelOf(position.id, competency.id);
                      return (
                        <td key={competency.id}>
                          <button
                            className={`admin-competency-cell admin-competency-cell--l${level}`}
                            type="button"
                            disabled={busy}
                            aria-label={t('admin.competencies.cellLabel', '{{position}}, {{competency}}: {{level}}', { position: position.title, competency: competency.name, level: levelName(level) })}
                            onClick={() => void run(() => setCompetencyLevel(competency.id, position.id, nextCompetencyLevel(level)))}
                          >
                            {levelName(level)}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AdminSectionCard>
      ) : null}

      {competencies.length > 0 ? (
        <AdminSectionCard title={t('admin.competencies.gapsTitle', 'Employee gaps')} subtitle={t('admin.competencies.gapsSubtitle', 'The level reached through courses is below what the position needs.')}>
          {gaps.length === 0 ? (
            <p className="admin-form__hint">{t('admin.competencies.noGaps', 'No gaps: everyone matches their position.')}</p>
          ) : (
            <ul className="admin-competency-list">
              {gaps.slice(0, 50).map((gap) => (
                <li key={gap.userId}>
                  <strong>{gap.name}</strong>
                  <small>
                    {gap.position}: {gap.missing.map((item) => t('admin.competencies.gapItem', '{{name}} — needs {{required}}, now {{current}}', { name: item.name, required: levelName(item.required).toLowerCase(), current: levelName(item.current).toLowerCase() })).join('; ')}
                  </small>
                  <span className="admin-table-actions">
                    <button
                      className="admin-btn admin-btn--sm admin-btn--primary"
                      type="button"
                      disabled={busy}
                      onClick={() => void run(async () => { const result = await assignCompetencyGaps(gap.userId); setMessage(t('admin.competencies.assigned', '{{assigned}} courses assigned.', { assigned: result.assigned })); })}
                    >
                      {t('admin.competencies.assign', 'Assign courses')}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </AdminSectionCard>
      ) : null}

      <dialog ref={dialogRef} className="admin-dialog" onClose={() => setEditing(null)}>
        <header className="admin-dialog__header">
          <h2>{editing?.id ? t('admin.competencies.edit', 'Edit competency') : t('admin.competencies.add', 'New competency')}</h2>
          <button className="admin-dialog__close" type="button" aria-label={t('admin.groups.close', 'Close')} onClick={() => dialogRef.current?.close()}>×</button>
        </header>
        {editing ? (
          <form
            className="admin-form"
            onSubmit={(event) => {
              event.preventDefault();
              const body = { ...editing, name: editing.name.trim() };
              if (!body.name) return;
              dialogRef.current?.close();
              void run(() => saveCompetency(body));
            }}
          >
            <label className="admin-form__field">
              <span>{t('admin.groups.fieldName', 'Name')}</span>
              <input value={editing.name} maxLength={120} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
            </label>
            <fieldset className="admin-competency-courses">
              <legend>{t('admin.competencies.coursesLegend', 'Courses that give it')}</legend>
              {courses.map((course) => (
                <label className="admin-checkbox-field" key={course.id}>
                  <input
                    type="checkbox"
                    checked={editing.courseIds.includes(course.id)}
                    onChange={(event) => setEditing({ ...editing, courseIds: event.target.checked ? [...editing.courseIds, course.id] : editing.courseIds.filter((id) => id !== course.id) })}
                  />
                  <span>{course.title}</span>
                </label>
              ))}
            </fieldset>
            <div className="admin-form__actions">
              <button className="admin-btn admin-btn--secondary" type="button" onClick={() => dialogRef.current?.close()}>{t('admin.groups.cancel', 'Cancel')}</button>
              <button className="admin-btn admin-btn--primary" type="submit">{t('admin.groups.save', 'Save')}</button>
            </div>
          </form>
        ) : null}
      </dialog>
    </AdminPageLayout>
  );
}
