/** What a course list leaves out for the person asking: drafts for a reader, courses narrowed away from them. */
export type CourseVisibility = { hideDrafts?: boolean; hiddenIds?: string[] };

/**
 * The part of a list query that depends on the person and the open folder. Narrowed courses are left out here, not after
 * the page is cut: the total must not count what the person cannot open.
 */
export function listedCourses(visibility: CourseVisibility, folderId?: string | null) {
  return {
    ...(visibility.hideDrafts ? { status: { not: 'draft' as const } } : {}),
    ...(visibility.hiddenIds?.length ? { id: { notIn: visibility.hiddenIds } } : {}),
    ...(folderId !== undefined ? { folderId } : {}),
  };
}
