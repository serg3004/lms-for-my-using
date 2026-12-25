import type { TFunction } from 'i18next';

import { ApiClientError } from '../../shared/apiClient.js';
import { createLesson, updateLesson } from '../../shared/api/lessons.js';
import { lessonSlug } from '../../shared/lessonSlug.js';
import type { Task, TaskStatus, TaskType } from './taskTypes.js';

export type TaskCourse = { id: string; organizationId: string; title: string };

/** What the person has typed into the window of a task. */
export type TaskDraft = {
  type: TaskType;
  title: string;
  course: string;
  slug: string;
  slugEdited: boolean;
  minutes: string;
  order: string;
  status: TaskStatus;
  description: string;
};

export function initialDraft(task: Task | null, courses: readonly TaskCourse[], courseId?: string): TaskDraft {
  return {
    type: (task?.type as TaskType | undefined) ?? 'video',
    title: task?.title ?? '',
    course: task?.courseId ?? courseId ?? courses[0]?.id ?? '',
    slug: task?.slug ?? '',
    slugEdited: false,
    minutes: String(task?.durationMinutes ?? 10),
    order: task ? String(task.order) : '',
    status: (task?.status as TaskStatus | undefined) ?? 'draft',
    description: task?.description ?? '',
  };
}

/** The first thing wrong with the draft, written for the person; null when it can be saved. */
export function draftProblem(draft: TaskDraft, t: TFunction): string | null {
  if (!draft.title.trim()) return t('learn.task.needTitle');
  const order = draft.order.trim() === '' ? null : Number(draft.order);
  if (order !== null && (!Number.isInteger(order) || order < 0)) return t('learn.task.badOrder');
  const minutes = Number(draft.minutes) || 10;
  if (minutes < 1 || minutes > 600) return t('learn.task.badMinutes');
  return null;
}

/** Saves the draft: an edit changes the task, a new one is created in the chosen course. Returns the id of a new task. */
export async function saveDraft(draft: TaskDraft, task: Task | null, courses: readonly TaskCourse[], folderId: string | null): Promise<string | null> {
  const name = draft.title.trim();
  const order = draft.order.trim() === '' ? null : Number(draft.order);
  const minutes = Number(draft.minutes) || 10;
  const description = draft.description.trim();
  if (task) {
    await updateLesson(task.id, { title: name, type: draft.type, status: draft.status, description: description || null, durationMinutes: minutes, ...(order === null ? {} : { order }) });
    return null;
  }
  const owner = courses.find((item) => item.id === draft.course);
  if (!owner) return null;
  const created = await createLesson(owner.id, {
    organizationId: owner.organizationId, title: name, slug: draft.slug.trim() || lessonSlug(name), type: draft.type, status: draft.status,
    ...(description ? { description } : {}), durationMinutes: minutes, order: order ?? 99, ...(folderId ? { folderId } : {}),
  });
  return created.id;
}

export function saveErrorText(failure: unknown, t: TFunction) {
  return failure instanceof ApiClientError && failure.status === 409 ? t('learn.task.slugTaken') : t('admin.lessons.saveError');
}
