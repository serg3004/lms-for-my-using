export type CourseStatus = 'draft' | 'published' | 'archived';
export type CourseSort = 'newest' | 'name' | 'completion' | 'students';

export type AdminCourseSummary = {
  id: string;
  organizationId: string;
  title: string;
  slug: string;
  description: string | null;
  status: CourseStatus;
  createdAt: string;
  updatedAt: string;
  folderId?: string | null;
  color?: string | null;
  coverIcon?: string | null;
  coverUpdatedAt?: string | null;
  _count: { lessons: number };
  /** Stage 28.3: how many people the course is assigned to and how far they got (the card's footer). */
  stats?: { assigned: number; completionPercent: number };
};
