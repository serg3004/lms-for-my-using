import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FilterChips, type FilterDefinition } from '../../shared/filterChips.js';
import { SavedViewsBar, useSavedViews } from '../../shared/savedViews.js';
import {
  ASSIGNMENT_LOOKS,
  ASSIGNMENT_SOURCES,
  EMPTY_ASSIGNMENT_FILTERS,
  type AssignmentFilters,
  type AssignmentLook,
  type Course,
} from './model.js';

export type AssignmentsViewKind = 'list' | 'calendar' | 'course';

type Props = {
  filters: AssignmentFilters;
  onChange: (filters: AssignmentFilters) => void;
  courses: Course[];
  counts: Record<AssignmentLook, number>;
  total: number;
  view: AssignmentsViewKind;
  onView: (view: AssignmentsViewKind) => void;
};

const CHIP_KEYS = ['course', 'source', 'from', 'to'] as const;
type ChipKey = (typeof CHIP_KEYS)[number];

/** Stage 27.10: the status tiles, the search, the filter chips, the saved views and the list / calendar / by course switch. */
export function AssignmentsFilterBar({ filters, onChange, courses, counts, total, view, onView }: Props) {
  const { t } = useTranslation();
  const saved = useSavedViews<AssignmentFilters>('admin.assignments');
  const [added, setAdded] = useState<ChipKey[]>([]);
  const filled: Record<ChipKey, string> = { course: filters.courseId, source: filters.source, from: filters.from, to: filters.to };
  const active = CHIP_KEYS.filter((key) => filled[key] || added.includes(key));
  const definitions: FilterDefinition[] = [
    { key: 'course', label: t('admin.assignments.col.course', 'Course'), options: courses.map((course) => ({ value: course.id, label: course.title })) },
    { key: 'source', label: t('admin.assignmentsView.col.source', 'Source'), options: ASSIGNMENT_SOURCES.map((source) => ({ value: source, label: t(`admin.assignmentsView.source.${source}`, source) })) },
    { key: 'from', label: t('admin.assignmentsView.dueFrom', 'Due from'), type: 'date' },
    { key: 'to', label: t('admin.assignmentsView.dueTo', 'Due to'), type: 'date' },
  ];
  const patch: Record<ChipKey, (value: string) => AssignmentFilters> = {
    course: (value) => ({ ...filters, courseId: value }),
    source: (value) => ({ ...filters, source: value }),
    from: (value) => ({ ...filters, from: value }),
    to: (value) => ({ ...filters, to: value }),
  };
  const tiles: { look: AssignmentLook | ''; count: number }[] = [{ look: '', count: total }, ...ASSIGNMENT_LOOKS.filter((look) => look !== 'cancelled').map((look) => ({ look, count: counts[look] }))];
  const anyFilter = Boolean(filters.query || filters.look || filters.courseId || filters.source || filters.from || filters.to || filters.day);
  const views: { key: AssignmentsViewKind; label: string }[] = [
    { key: 'list', label: t('admin.assignmentsView.view.list', 'List') },
    { key: 'calendar', label: t('admin.assignmentsView.view.calendar', 'Calendar') },
    { key: 'course', label: t('admin.assignmentsView.view.course', 'By course') },
  ];

  return (
    <div className="as-bar">
      <div aria-label={t('admin.assignmentsView.statusTiles', 'Assignments by status')} className="as-tiles" role="group">
        {tiles.map((tile) => (
          <button
            aria-pressed={filters.look === tile.look}
            className={`as-tile${filters.look === tile.look ? ' as-tile--on' : ''}${tile.look === 'overdue' && tile.count > 0 ? ' as-tile--bad' : ''}`}
            key={tile.look || 'all'}
            onClick={() => onChange({ ...filters, look: tile.look })}
            type="button"
          >
            <b>{tile.count}</b>
            <span>{tile.look ? t(`admin.assignmentsView.look.${tile.look}`, tile.look) : t('admin.assignmentsView.look.all', 'All')}</span>
          </button>
        ))}
      </div>
      <div className="as-row">
        <label className="as-search">
          <span className="ui-visually-hidden">{t('admin.assignmentsView.searchLabel', 'Search assignments')}</span>
          <input
            onChange={(event) => onChange({ ...filters, query: event.target.value })}
            placeholder={t('admin.assignmentsView.searchPlaceholder', 'Learner or course')}
            type="search"
            value={filters.query}
          />
        </label>
        <div aria-label={t('admin.assignmentsView.viewLabel', 'View')} className="as-seg" role="group">
          {views.map((item) => (
            <button aria-pressed={view === item.key} className={view === item.key ? 'as-seg__on' : undefined} key={item.key} onClick={() => onView(item.key)} type="button">{item.label}</button>
          ))}
        </div>
      </div>
      <FilterChips
        active={active}
        filters={definitions}
        onAdd={(key) => setAdded((current) => [...current, key as ChipKey])}
        onChange={(key, value) => onChange(patch[key as ChipKey](value))}
        onClear={anyFilter ? () => { setAdded([]); onChange(EMPTY_ASSIGNMENT_FILTERS); } : undefined}
        onRemove={(key) => { setAdded((current) => current.filter((item) => item !== key)); onChange(patch[key as ChipKey]('')); }}
        values={filled}
      />
      <SavedViewsBar
        onApply={(state) => { setAdded([]); onChange(state); }}
        onRemove={saved.remove}
        onSave={(name) => saved.save(name, filters)}
        views={saved.views}
      />
    </div>
  );
}
