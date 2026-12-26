import { type RefObject, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FilterChips, type FilterDefinition } from '../../shared/filterChips.js';
import type { FolderLibraryActions } from '../../shared/folders/FolderLibraryTable.js';
import { KpiFilters } from '../../shared/libraryChrome.js';
import { LineIcon, type LineIconName } from '../../shared/lineIcons.js';
import { SavedViewsRow } from '../../shared/savedViewsRow.js';
import { Button, SearchInput } from '../../shared/ui.js';
import {
  ASSIGNMENT_LOOKS,
  ASSIGNMENT_SOURCES,
  EMPTY_ASSIGNMENT_FILTERS,
  countByLook,
  type AssignmentFilters,
  type AssignmentLook,
  type AssignmentRow,
  type Course,
} from './model.js';

export type AssignmentsViewKind = 'list' | 'calendar' | 'course';

type FiltersProps = { filters: AssignmentFilters; onChange: (filters: AssignmentFilters) => void };

const CHIP_KEYS = ['source', 'from', 'to'] as const;
type ChipKey = (typeof CHIP_KEYS)[number];
const CHIP_FIELD = { source: 'source', from: 'from', to: 'to' } as const;

/** The number tiles of the list, which also filter it by status. */
export function AssignmentTiles({ rows, filters, onChange }: FiltersProps & { rows: AssignmentRow[] }) {
  const { t } = useTranslation();
  const counts = countByLook(rows);
  const looks = ASSIGNMENT_LOOKS.filter((look) => look !== 'cancelled');
  const items = [
    { key: '' as AssignmentLook | '', value: rows.length, label: t('admin.assignmentsView.look.all', 'All') },
    ...looks.map((look) => ({ key: look as AssignmentLook | '', value: counts[look], label: t(`admin.assignmentsView.look.${look}`, look), bad: look === 'overdue' && counts[look] > 0 })),
  ];
  return <KpiFilters items={items} label={t('admin.assignmentsView.statusTiles', 'Assignments by status')} onChange={(look) => onChange({ ...filters, look })} value={filters.look} />;
}

/** «Сохранённые виды», the button of a new folder and the extra filters (source and due dates). */
export function AssignmentViewsRow({ filters, onChange, folders }: FiltersProps & { folders: RefObject<FolderLibraryActions | null> | undefined }) {
  const { t } = useTranslation();
  const [added, setAdded] = useState<ChipKey[]>([]);
  const active = CHIP_KEYS.filter((key) => filters[CHIP_FIELD[key]] || added.includes(key));
  const definitions: FilterDefinition[] = [
    { key: 'source', label: t('admin.assignmentsView.col.source', 'Source'), options: ASSIGNMENT_SOURCES.map((source) => ({ value: source, label: t(`admin.assignmentsView.source.${source}`, source) })) },
    { key: 'from', label: t('admin.assignmentsView.dueFrom', 'Due from'), type: 'date' },
    { key: 'to', label: t('admin.assignmentsView.dueTo', 'Due to'), type: 'date' },
  ];
  return (
    <div className="as-views">
      <SavedViewsRow<AssignmentFilters> onApply={(state) => { setAdded([]); onChange(state); }} scope="admin.assignments" section={t('admin.assignments.title', 'Assignments')} state={filters} />
      {folders ? <Button onClick={() => folders.current?.createFolder()} size="sm" type="button" variant="text"><LineIcon name="folder" size={16} /> {t('admin.assignmentsView.newFolder', 'New folder')}</Button> : null}
      <FilterChips
        active={active}
        filters={definitions}
        onAdd={(key) => setAdded((current) => [...current, key as ChipKey])}
        onChange={(key, value) => onChange({ ...filters, [CHIP_FIELD[key as ChipKey]]: value })}
        onRemove={(key) => { setAdded((current) => current.filter((item) => item !== key)); onChange({ ...filters, [CHIP_FIELD[key as ChipKey]]: '' }); }}
        values={{ source: filters.source, from: filters.from, to: filters.to }}
      />
    </div>
  );
}

const VIEW_ICONS: Record<AssignmentsViewKind, LineIconName> = { list: 'list', calendar: 'calendar', course: 'layers' };

/** The search, the course, «Сбросить» and the list / calendar / by course switch. */
export function AssignmentToolbar({ filters, onChange, courses, view, onView }: FiltersProps & { courses: Course[]; view: AssignmentsViewKind; onView: (view: AssignmentsViewKind) => void }) {
  const { t } = useTranslation();
  const anyFilter = Object.values(filters).some(Boolean);
  const labels: Record<AssignmentsViewKind, string> = {
    list: t('admin.assignmentsView.view.list', 'List'),
    calendar: t('admin.assignmentsView.view.calendar', 'Calendar'),
    course: t('admin.assignmentsView.view.course', 'By course'),
  };
  return (
    <div className="lib-toolbar">
      <SearchInput label={t('admin.assignmentsView.searchLabel', 'Search assignments')} onChange={(query) => onChange({ ...filters, query })} placeholder={t('admin.assignmentsView.searchPlaceholder', 'Learner or course')} value={filters.query} />
      <select aria-label={t('admin.assignments.col.course', 'Course')} className="lib-select as-course-select" onChange={(event) => onChange({ ...filters, courseId: event.target.value })} value={filters.courseId}>
        <option value="">{t('admin.assignmentsView.allCourses', 'All courses')}</option>
        {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
      </select>
      {anyFilter ? <Button onClick={() => onChange(EMPTY_ASSIGNMENT_FILTERS)} size="sm" type="button" variant="text"><LineIcon name="x" size={16} /> {t('admin.assignmentsView.reset', 'Reset')}</Button> : null}
      <div aria-label={t('admin.assignmentsView.viewLabel', 'View')} className="lib-switch" role="group">
        {(Object.keys(labels) as AssignmentsViewKind[]).map((key) => (
          <button aria-pressed={view === key} key={key} onClick={() => onView(key)} type="button"><LineIcon name={VIEW_ICONS[key]} size={16} /><span>{labels[key]}</span></button>
        ))}
      </div>
    </div>
  );
}
