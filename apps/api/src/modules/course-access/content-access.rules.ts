/**
 * Plan 28.19 (V9 025): the decision table of reading course content, as code. The table in words is in
 * `docs/architecture/adr/ADR_CONTENT_ACCESS.md`; `content-access.rules.spec.ts` walks its rows.
 */

/** A place content lies in: a course, and the lesson of it when the content belongs to one. */
export type ContentPlace = {
  courseStatus: 'draft' | 'published' | 'archived';
  courseDeleted: boolean;
  /** «Только выбранным» and the person is not one of them. */
  courseClosed: boolean;
  lessonStatus?: 'draft' | 'published' | 'archived';
  lessonDeleted?: boolean;
};

/** A draft, a deleted and a narrowed away place are closed to a reader. An archived one stays readable. */
export function placeOpenToReader(place: ContentPlace): boolean {
  return !place.courseDeleted && !place.courseClosed && place.courseStatus !== 'draft'
    && !place.lessonDeleted && place.lessonStatus !== 'draft';
}

/**
 * A file is read on the ground of a lesson or a course it is attached to, any open one is enough. A file that is attached
 * nowhere is read on the ground of the library, that is when its folder is open to the person.
 */
export function materialOpenToReader(material: { places: readonly ContentPlace[]; folderOpen: boolean }): boolean {
  return material.places.length > 0 ? material.places.some(placeOpenToReader) : material.folderOpen;
}
