import { useCallback, useEffect, useMemo, useState } from 'react';

import { listCourses } from '../../shared/api/courses.js';
import { getLessonBoard, listLessonPage, type LessonBoard, type LessonList } from '../../shared/api/lessons.js';
import type { CourseSummary } from '../../shared/api/types.js';
import type { Task, TaskStatus } from './taskTypes.js';
import { useFirstPageOnChange, useUrlPage, useUrlState } from '../../shared/urlState.js';

export type TaskView = 'list' | 'courses' | 'board';
export const TASK_PAGE_SIZE = 100;

const VIEW_KEY = 'lms.view.tasks';

/** The chosen view of the tasks is remembered in the browser. */
export function useTaskView(): [TaskView, (next: TaskView) => void] {
  const [view, setView] = useState<TaskView>(() => {
    try {
      const stored = localStorage.getItem(VIEW_KEY);
      return stored === 'courses' || stored === 'board' || stored === 'list' ? stored : 'list';
    } catch { return 'list'; }
  });
  return [view, (next) => { setView(next); try { localStorage.setItem(VIEW_KEY, next); } catch { /* the choice is just not remembered */ } }];
}

/** The search, the filters, the page and the loaded tasks (the list, or the board when that view is open). */
export function useTaskList(view: TaskView, folderFilter: string | undefined) {
  const [query, setQuery] = useUrlState('q', '');
  const [courseId, setCourseId] = useUrlState('course', 'all');
  const [status, setStatus] = useUrlState<'all' | TaskStatus>('status', 'all');
  const [type, setType] = useUrlState('type', 'all');
  const [page, setPage] = useUrlPage();
  const [list, setList] = useState<LessonList | null>(null);
  const [board, setBoard] = useState<LessonBoard | null>(null);
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [failed, setFailed] = useState(false);

  const filters = useMemo(() => ({
    ...(query.trim() ? { q: query.trim() } : {}), ...(courseId !== 'all' ? { courseId } : {}), ...(status !== 'all' ? { status } : {}), ...(folderFilter ? { folderId: folderFilter } : {}),
  }), [query, courseId, status, folderFilter]);

  const load = useCallback(async () => {
    const withType = type !== 'all' ? { ...filters, type } : filters;
    try {
      const [loaded, boardData] = await Promise.all([listLessonPage({ ...withType, page, pageSize: TASK_PAGE_SIZE }), view === 'board' ? getLessonBoard(withType) : Promise.resolve(null)]);
      setList(loaded);
      setBoard(boardData);
      setFailed(false);
    } catch { setFailed(true); }
  }, [filters, type, page, view]);
  useEffect(() => { void load(); }, [load]);
  useFirstPageOnChange(JSON.stringify([filters, type]), setPage);
  useEffect(() => { void listCourses({ page: 1, pageSize: 100 }).then((result) => setCourses(result.items)).catch(() => undefined); }, []);

  const items = useMemo(() => (list?.items ?? []) as Task[], [list]);
  const searching = query.trim() !== '' || courseId !== 'all' || status !== 'all' || type !== 'all';
  return { query, setQuery, courseId, setCourseId, status, setStatus, type, setType, page, setPage, list, board, courses, failed, setFailed, load, items, searching };
}
