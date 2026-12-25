import { createLesson } from '../../shared/api/lessons.js';
import { lessonSlug } from '../../shared/lessonSlug.js';
import type { Task } from '../../features/task-library/taskTypes.js';

/** A draft copy of a task in the same course; when the address is taken, a short random ending is added. */
export async function copyTask(task: Task, titleSuffix: string) {
  const copy = { organizationId: task.organizationId, title: `${task.title}${titleSuffix}`.slice(0, 160), type: task.type, status: 'draft', order: task.order, ...(task.description ? { description: task.description } : {}), ...(task.durationMinutes ? { durationMinutes: task.durationMinutes } : {}), ...(task.folderId ? { folderId: task.folderId } : {}) };
  const slug = lessonSlug(`${task.slug}-copy`);
  try { await createLesson(task.courseId, { ...copy, slug }); } catch { await createLesson(task.courseId, { ...copy, slug: `${slug}-${Math.random().toString(36).slice(2, 6)}` }); }
}
