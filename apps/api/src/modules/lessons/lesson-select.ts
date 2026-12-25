export const lessonSelect = {
  id: true,
  organizationId: true,
  courseId: true,
  title: true,
  slug: true,
  description: true,
  type: true,
  order: true,
  sectionTitle: true,
  durationMinutes: true,
  folderId: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const lessonWithCourseSelect = {
  ...lessonSelect,
  course: { select: { title: true } },
} as const;
