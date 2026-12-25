import { createCourse } from '../../shared/api/courses.js';
import { createLesson, listLessons } from '../../shared/api/lessons.js';
import { slugifyTitle } from './helpers.js';
import type { AdminCourseSummary } from './types.js';

/** A draft copy of a course with its lessons; the new course keeps the colour, the icon and the folder of the original. */
export async function copyCourse(course: AdminCourseSummary, organizationId: string, titleSuffix: string) {
  const slug = `${slugifyTitle(course.title) || 'course'}-copy-${Math.random().toString(36).slice(2, 6)}`;
  const copy = await createCourse({
    organizationId, title: `${course.title}${titleSuffix}`.slice(0, 200), slug,
    ...(course.description ? { description: course.description } : {}), status: 'draft', color: course.color ?? null, coverIcon: course.coverIcon ?? null,
    ...(course.folderId ? { folderId: course.folderId } : {}),
  });
  for (const lesson of await listLessons(course.id)) {
    await createLesson(copy.id, {
      organizationId, title: lesson.title, slug: lesson.slug, type: lesson.type, status: 'draft', order: lesson.order,
      ...(lesson.description ? { description: lesson.description } : {}), ...(lesson.durationMinutes ? { durationMinutes: lesson.durationMinutes } : {}),
    });
  }
}
