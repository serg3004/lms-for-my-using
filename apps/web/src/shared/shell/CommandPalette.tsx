import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listCourses } from '../api/courses.js';
import { listUsers } from '../api/users.js';
import { Dialog } from '../ui.js';
import { usePageActionList, type PageAction } from './pageActions.js';
import { ShellIcon } from './ShellIcon.js';
import type { AdminSidebarSection } from './menu.js';

type Result = { key: string; group: 'page' | 'pages' | 'actions' | 'courses' | 'people'; label: string; hint?: string; href?: string; run?: () => void };

type Props = {
  open: boolean;
  onClose: () => void;
  sections: readonly AdminSidebarSection[];
  /** Courses and people are searched in the organization only where the person may read them (the administrator's cabinet). */
  searchData: boolean;
  onKeys: () => void;
  onTour: () => void;
};

const GROUPS = ['page', 'actions', 'pages', 'courses', 'people'] as const;
const includes = (text: string, needle: string) => text.toLocaleLowerCase().includes(needle);
/** The actions of the page on screen come first: all of them at once, narrowed by the words typed. */
const pageRows = (own: readonly PageAction[], needle: string): Result[] => (needle ? own.filter((entry) => includes(entry.label, needle)).slice(0, 8) : own.slice(0, 12))
  .map((entry) => ({ key: `h-${entry.key}`, group: 'page', label: entry.label, run: entry.run }));

/** «Search everything» (Ctrl K): pages, quick actions, courses and people of the organization in one window. */
export function CommandPalette({ open, onClose, sections, searchData, onKeys, onTour }: Props) {
  const { t } = useTranslation();
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [courses, setCourses] = useState<Result[]>([]);
  const [people, setPeople] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const needle = query.trim().toLocaleLowerCase(), own = usePageActionList();

  useEffect(() => { if (!open) { setQuery(''); setActive(0); } }, [open]);
  useEffect(() => {
    if (!open || !searchData || needle.length < 2) { setCourses([]); setPeople([]); setBusy(false); return; }
    let alive = true;
    setBusy(true);
    const timer = setTimeout(() => {
      void Promise.all([
        listCourses({ page: 1, pageSize: 100 }).then((page) => page.items.filter((course) => includes(course.title, needle)).slice(0, 5)).catch(() => []),
        listUsers({ page: 1, pageSize: 5, search: query.trim() }).then((page) => page.items).catch(() => []),
      ]).then(([courseRows, userRows]) => {
        if (!alive) return;
        setCourses(courseRows.map((course) => ({ key: `c-${course.id}`, group: 'courses', label: course.title, href: `/admin/courses/${course.id}` })));
        setPeople(userRows.map((user) => ({ key: `u-${user.id}`, group: 'people', label: [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email, hint: user.email, href: `/admin/users?search=${encodeURIComponent(user.email)}` })));
        setBusy(false);
      });
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [open, searchData, needle, query]);

  const results = useMemo<Result[]>(() => {
    const pages = sections.flatMap((section) => section.items.map((item) => ({ key: `p-${item.href}`, group: 'pages' as const, label: item.label, hint: section.label, href: item.href })));
    const actions: Result[] = [
      ...(searchData ? [
        { key: 'a-course', group: 'actions' as const, label: t('shell.search.actionCourse'), href: '/admin/courses' },
        { key: 'a-assign', group: 'actions' as const, label: t('shell.search.actionAssign'), href: '/admin/assignments?new=1' },
        { key: 'a-user', group: 'actions' as const, label: t('shell.search.actionUser'), href: '/admin/users' },
        { key: 'a-import', group: 'actions' as const, label: t('shell.search.actionImport'), href: '/admin/users/import' },
        { key: 'a-report', group: 'actions' as const, label: t('shell.search.actionReport'), href: '/admin/reports' },
      ] : []),
      { key: 'a-keys', group: 'actions' as const, label: t('shell.search.actionKeys'), run: onKeys },
      { key: 'a-tour', group: 'actions' as const, label: t('shell.search.actionTour'), run: onTour },
    ];
    const pick = (list: Result[]) => (needle ? list.filter((entry) => includes(entry.label, needle)) : list).slice(0, needle ? 8 : 6);
    return [...pageRows(own, needle), ...pick(actions), ...pick(pages).slice(0, needle ? 8 : 0), ...courses, ...people];
  }, [own, sections, searchData, needle, courses, people, onKeys, onTour, t]);

  useEffect(() => { setActive(0); }, [needle]);

  function choose(result: Result | undefined) {
    if (!result) return;
    onClose();
    if (result.run) result.run();
    else if (result.href) window.location.assign(result.href);
  }

  return (
    <Dialog className="shell-palette" initialFocusRef={inputRef} labelledBy={titleId} onClose={onClose} open={open}>
      <h2 className="ui-visually-hidden" id={titleId}>{t('shell.search.title')}</h2>
      <div className="shell-palette__field">
        <ShellIcon name="search" />
        <input
          aria-activedescendant={results[active] ? `${titleId}-${results[active].key}` : undefined}
          aria-controls={`${titleId}-list`}
          aria-label={t('shell.search.title')}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') { event.preventDefault(); setActive((value) => Math.min(value + 1, results.length - 1)); }
            if (event.key === 'ArrowUp') { event.preventDefault(); setActive((value) => Math.max(value - 1, 0)); }
            if (event.key === 'Enter') { event.preventDefault(); choose(results[active]); }
          }}
          placeholder={t('shell.search.placeholder')}
          ref={inputRef}
          role="combobox"
          aria-expanded="true"
          type="text"
          value={query}
        />
        <button aria-label={t('shell.search.close')} className="shell-palette__close" onClick={onClose} type="button">Esc</button>
      </div>
      <div aria-live="polite" className="shell-palette__body" id={`${titleId}-list`} role="listbox">
        {results.length === 0 ? <p className="shell-palette__empty">{busy ? t('shell.search.loading') : needle ? t('shell.search.empty') : t('shell.search.hint')}</p> : GROUPS.map((group) => {
          const rows = results.filter((result) => result.group === group);
          if (!rows.length) return null;
          return (
            <section key={group}>
              <h3>{t(`shell.search.${group}`)}</h3>
              {rows.map((result) => (
                <button aria-selected={results[active] === result} className="shell-palette__row" id={`${titleId}-${result.key}`} key={result.key} onClick={() => choose(result)} onMouseMove={() => setActive(results.indexOf(result))} role="option" type="button">
                  <span>{result.label}</span>{result.hint ? <small>{result.hint}</small> : null}
                </button>
              ))}
            </section>
          );
        })}
      </div>
    </Dialog>
  );
}
