import { useEffect, useState } from 'react';

import { listCourses } from '../../shared/api/courses.js';
import { listLessons } from '../../shared/api/lessons.js';
import { getMaterialUsage, type MaterialPlace } from '../../shared/api/materialLibrary.js';
import type { Choice } from './MaterialTabs.js';

/** Where the open material is used and the courses and tasks it can be connected to. */
export function useMaterialPlaces(id: string | null) {
  const [places, setPlaces] = useState<MaterialPlace[]>([]);
  const [courses, setCourses] = useState<Choice[]>([]);
  const [lessons, setLessons] = useState<Choice[]>([]);
  const [courseId, setCourseId] = useState('');
  const [lessonId, setLessonId] = useState('');

  async function loadPlaces() {
    if (!id) return;
    try { setPlaces((await getMaterialUsage(id)).places); } catch { setPlaces([]); }
  }
  useEffect(() => { void loadPlaces(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!id) return;
    let live = true;
    void listCourses({ page: 1, pageSize: 100 }).then((list) => {
      if (!live) return;
      setCourses(list.items.map((course) => ({ id: course.id, title: course.title })));
      setCourseId((current) => current || list.items[0]?.id || '');
    }).catch(() => undefined);
    return () => { live = false; };
  }, [id]);
  useEffect(() => {
    setLessonId('');
    if (!courseId) { setLessons([]); return; }
    let live = true;
    void listLessons(courseId).then((list) => { if (live) setLessons(list.map((lesson) => ({ id: lesson.id, title: lesson.title }))); }).catch(() => undefined);
    return () => { live = false; };
  }, [courseId]);

  return { places, courses, lessons, courseId, setCourseId, lessonId, setLessonId, loadPlaces };
}
