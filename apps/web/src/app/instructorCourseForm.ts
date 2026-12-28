import type { LessonSummary } from '../shared/api/types.js';

type Mode = 'create' | 'edit';

export type FormState = {
  title: string;
  slug: string;
  description: string;
  category: string;
  durationMinutes: string;
  status: string;
};

export type InstructorCourseFormData = { organizationId: string; firstName: string; lastName: string | null; lessons: LessonSummary[]; updatedAt: string | null };

export type LessonField = 'title';
export type LessonDialogState = { status: 'idle' } | { status: 'submitting' } | { status: 'error'; message: string };

export type InstructorCourseFormPageProps = {
  mode: Mode;
  courseId?: string;
};
