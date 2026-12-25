import type { TFunction } from 'i18next';

import { createCourse } from '../../shared/api/courses.js';
import { ApiClientError } from '../../shared/apiClient.js';
import { plainToHtml, slugifyTitle } from './helpers.js';

/** What is wrong with the title (the one required field), written for the person; null when it is fine. */
export function titleProblem(title: string, t: TFunction): string | null {
  if (!title) return t('admin.courses.titleRequired', 'Course title is required');
  return slugifyTitle(title) ? null : t('admin.courses.invalidTitle', 'Enter a title using letters or numbers.');
}

/** Creates the course as a draft; the description is written as the paragraphs the editor of the course uses. */
export function createCourseFromForm(form: { organizationId: string; title: string; description: string; color: string | null; folderId: string | null }) {
  return createCourse({
    organizationId: form.organizationId, title: form.title, slug: slugifyTitle(form.title), description: plainToHtml(form.description) || undefined, status: 'draft',
    ...(form.color ? { color: form.color } : {}),
    ...(form.folderId ? { folderId: form.folderId } : {}),
  });
}

export function createErrorText(error: unknown, t: TFunction) {
  if (error instanceof ApiClientError && error.status === 409) return t('admin.courses.courseExists', 'A course with this title already exists.');
  return error instanceof ApiClientError ? error.message : t('admin.courses.saveError', 'Failed to create course. Try again.');
}
