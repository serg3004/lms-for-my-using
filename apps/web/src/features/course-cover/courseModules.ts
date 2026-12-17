/** Stage 27.5: modules of a course are lessons grouped by `sectionTitle`; the order of the groups follows the first lesson of each. */
type ModuleLesson = { id: string; order: number; sectionTitle?: string | null; status: string };

export function groupModules<L extends ModuleLesson>(lessons: readonly L[]): { title: string | null; lessons: L[] }[] {
  const groups: { title: string | null; lessons: L[] }[] = [];
  for (const lesson of [...lessons].sort((a, b) => a.order - b.order)) {
    const title = lesson.sectionTitle?.trim() || null;
    const last = groups[groups.length - 1];
    if (last && last.title === title) last.lessons.push(lesson);
    else groups.push({ title, lessons: [lesson] });
  }
  return groups;
}

export type ReadinessCheck = { key: 'title' | 'description' | 'lessons' | 'published'; ok: boolean };

/** What the reference shows before a course goes live: a title, a description, lessons, and at least one published lesson. */
export function courseReadiness(course: { title: string; description: string | null }, lessons: readonly { status: string }[]): ReadinessCheck[] {
  return [
    { key: 'title', ok: course.title.trim().length > 0 },
    { key: 'description', ok: Boolean(course.description?.trim()) },
    { key: 'lessons', ok: lessons.length > 0 },
    { key: 'published', ok: lessons.some((lesson) => lesson.status === 'published') },
  ];
}
